import {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import type { ReadonlyRequestCookies } from "next/dist/server/web/spec-extension/adapters/request-cookies";
import { getDb } from "@/lib/db";
import { can, rolePermissions, sanitizePermissions, type Permissions } from "@/lib/permissions";

export const adminSessionCookie = "koskovi_admin_session";
export const adminSessionMaxAgeSeconds = 60 * 60 * 8;
// "Stay signed in": the apps always, the web when ticked. Renewed while used
// (see renewAdminSession), so only a year without opening it signs out.
export const rememberedSessionMaxAgeSeconds = 60 * 60 * 24 * 365;
const renewAfterSeconds = 60 * 60 * 24 * 7;

const devPassword = "koskovi-admin";
const devSecret = "local-development-session-secret";
const mainAdminUsername = "kosis";
const readOnlyUsernames = new Set(["tkkoskovi"]);
const sessionVersion = "v2";
const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: string,
  keyLength: number,
) => Promise<Buffer>;
// Verified against when the username is unknown, so a login attempt takes the
// same time whether or not the account exists.
const dummyPasswordHash = `scrypt$${"0".repeat(32)}$${"0".repeat(128)}`;

// admin: everything incl. user management; manager: hall bookings;
// viewer: read-only (dancers; may request lessons); trainer: may add hall
// bookings and change the ones they added, plus an own lesson calendar (see
// lessons-db.ts).
export type AdminRole = "admin" | "manager" | "trainer" | "viewer";

type AdminCredential = {
  password?: string;
  passwordHash?: string;
  username: string;
};

export type LessonFilter = {
  type: "all" | "dancer" | "trainer";
  value: string;
};

export type StoredAdminUser = {
  createdAt?: string;
  createdBy?: string;
  // Labelled "TK Koškovi" in the administration: a member of the club.
  clubMember?: boolean;
  // Also hides accounts defined in server configuration.
  deleted?: boolean;
  displayName?: string;
  // For registration and, later, e-mails from the hall (lower case).
  email?: string;
  // How the dancer is written in the visiting trainer's schedule.
  scheduleName?: string;
  firstName?: string;
  lastName?: string;
  // The schedule's lessons found by the name: "confirmed" by the dancer, or
  // "declined" (then only scheduleName counts).
  scheduleLink?: "confirmed" | "declined";
  // Usual dance partner, offered when requesting a lesson as a couple.
  partnerName?: string;
  // For WhatsApp messages from the trainer (international digits).
  phone?: string;
  lessonFilter?: LessonFilter;
  passwordHash?: string;
  // Sections set by the main administrator; without them the role's preset.
  permissions?: Permissions;
  role?: AdminRole;
  // Asked at registration to be a trainer: "pending" until the main
  // administrator decides, "declined" after a no.
  trainerRequest?: "pending" | "declined";
  trainerRequestAt?: string;
  updatedAt?: string;
  updatedBy?: string;
  username: string;
};

export type AdminAccess = {
  permissions: Permissions;
  role: AdminRole;
  username: string;
};

// Accounts from the server configuration: their names (and roles) are fixed,
// so nobody may register them, even after they were deleted.
export function isConfiguredUsername(username: string) {
  return [process.env.ADMIN_USERNAME ?? mainAdminUsername, mainAdminUsername, "JB", "sarka", "Pepe", "TKKoskovi"].some(
    (name) => normalizeUsername(name) === normalizeUsername(username),
  );
}

function getAdminCredentials(
  storedUsers: StoredAdminUser[] = readStoredAdminUsersSync(),
): AdminCredential[] {
  const credentials = [
    {
      username: process.env.ADMIN_USERNAME ?? mainAdminUsername,
      password: process.env.ADMIN_PASSWORD_HASH
        ? undefined
        : process.env.ADMIN_PASSWORD ??
          (process.env.NODE_ENV === "development" ? devPassword : undefined),
      passwordHash: process.env.ADMIN_PASSWORD_HASH,
    },
    {
      username: "JB",
      passwordHash: process.env.ADMIN_JB_PASSWORD_HASH,
    },
    {
      username: "sarka",
      passwordHash: process.env.ADMIN_SARKA_PASSWORD_HASH,
    },
    {
      username: "Pepe",
      passwordHash: process.env.ADMIN_PEPE_PASSWORD_HASH,
    },
    {
      username: "TKKoskovi",
      passwordHash: process.env.ADMIN_TKKOSKOVI_PASSWORD_HASH,
    },
  ];

  const mergedCredentials = new Map<string, AdminCredential>();

  for (const credential of credentials) {
    mergedCredentials.set(normalizeUsername(credential.username), credential);
  }

  for (const user of storedUsers) {
    if (user.deleted) {
      mergedCredentials.delete(normalizeUsername(user.username));
    } else if (user.passwordHash) {
      mergedCredentials.set(normalizeUsername(user.username), {
        username: user.username,
        passwordHash: user.passwordHash,
      });
    }
  }

  return [...mergedCredentials.values()];
}

function findCredential(
  username: string,
  storedUsers?: StoredAdminUser[],
) {
  const normalizedUsername = normalizeUsername(username);

  return getAdminCredentials(storedUsers).find(
    (credential) =>
      normalizeUsername(credential.username) === normalizedUsername &&
      Boolean(credential.passwordHash || credential.password),
  );
}

function getSessionSecret() {
  const secret =
    process.env.ADMIN_SESSION_SECRET ??
    (process.env.NODE_ENV === "development" ? devSecret : "");

  if (!secret) {
    throw new Error("V produkci chybi promenna ADMIN_SESSION_SECRET.");
  }

  return secret;
}

export function createAdminSession(username: string, maxAgeSeconds = adminSessionMaxAgeSeconds) {
  const normalizedUsername = normalizeUsername(username);
  const credential = findCredential(normalizedUsername);

  if (!credential) {
    throw new Error("Uživatel neexistuje.");
  }

  const sessionId = randomUUID();
  const expiresAt = String(
    Math.floor(Date.now() / 1000) + maxAgeSeconds,
  );
  const signature = signSession(
    sessionId,
    normalizedUsername,
    expiresAt,
    getCredentialFingerprint(credential),
  );

  return [
    sessionVersion,
    sessionId,
    Buffer.from(normalizedUsername).toString("base64url"),
    expiresAt,
    signature,
  ].join(".");
}

// How long a new session lasts: remembered when asked for ({ remember: true }
// from the web's form) and always for the iPhone and Android apps. Browsers
// all say "Mozilla/…"; the apps' own clients (CFNetwork, okhttp) do not, so
// apps already installed stay signed in without an update.
export function sessionMaxAge(request: Request, remember?: unknown) {
  const userAgent = request.headers.get("user-agent") ?? "";

  return remember === true || !userAgent.startsWith("Mozilla/")
    ? rememberedSessionMaxAgeSeconds
    : adminSessionMaxAgeSeconds;
}

// The session's remaining seconds, or 0 (no valid format).
function sessionSecondsLeft(value?: string) {
  const expiresAt = Number(value?.split(".")[3]);

  return Number.isFinite(expiresAt) ? Math.max(0, expiresAt - Math.floor(Date.now() / 1000)) : 0;
}

// The lifetime to keep for a session issued again (a changed password): a
// remembered one stays remembered.
export function currentSessionMaxAge(value?: string) {
  return sessionSecondsLeft(value) > adminSessionMaxAgeSeconds
    ? rememberedSessionMaxAgeSeconds
    : adminSessionMaxAgeSeconds;
}

// A remembered session issued more than a week ago, valid, gets a fresh year:
// whoever uses the app is never signed out. Null when nothing is to change.
export function renewAdminSession(value?: string) {
  const left = sessionSecondsLeft(value);
  const access = getAdminAccessFromSession(value);

  if (!access || left <= adminSessionMaxAgeSeconds || left > rememberedSessionMaxAgeSeconds - renewAfterSeconds) {
    return null;
  }

  return createAdminSession(access.username, rememberedSessionMaxAgeSeconds);
}

export function getAdminSessionCookieOptions(maxAgeSeconds = adminSessionMaxAgeSeconds) {
  return {
    httpOnly: true,
    maxAge: maxAgeSeconds,
    path: "/",
    sameSite: "lax" as const,
    // Production cookies need HTTPS. SESSION_COOKIE_SECURE=false allows a
    // temporary test over plain http://; never leave it off on a public site.
    secure:
      process.env.NODE_ENV === "production" &&
      process.env.SESSION_COOKIE_SECURE !== "false",
  };
}

export async function verifyAdminPassword(username: string, password: string) {
  const credential = findCredential(username);

  if (!credential) {
    await verifyPasswordHash(password, dummyPasswordHash);
    return false;
  }

  if (credential.passwordHash) {
    return verifyPasswordHash(password, credential.passwordHash);
  }

  return safeCompare(password, credential.password ?? "");
}

export function getAdminAccessFromSession(value?: string): AdminAccess | null {
  if (!value) {
    return null;
  }

  const [version, sessionId, encodedUsername, expiresAt, signature] =
    value.split(".");

  if (
    version !== sessionVersion ||
    !sessionId ||
    !encodedUsername ||
    !expiresAt ||
    !signature
  ) {
    return null;
  }

  if (!/^\d+$/.test(expiresAt) || Number(expiresAt) * 1000 <= Date.now()) {
    return null;
  }

  const username = Buffer.from(encodedUsername, "base64url").toString("utf8");
  const storedUsers = readStoredAdminUsersSync();
  const credential = findCredential(username, storedUsers);

  // The fingerprint ties the session to the current password, so changing a
  // password (or removing the account) logs out every existing session.
  if (
    !credential ||
    !safeCompare(
      signature,
      signSession(
        sessionId,
        username,
        expiresAt,
        getCredentialFingerprint(credential),
      ),
    )
  ) {
    return null;
  }

  return {
    permissions: getPermissions(username, storedUsers),
    role: getAdminRole(username, storedUsers),
    username,
  };
}

// What the account may do: the main administrator everything, others their
// stored sections or their role's preset.
export function getPermissions(
  username: string,
  storedUsers: StoredAdminUser[] = readStoredAdminUsersSync(),
): Permissions {
  const role = getAdminRole(username, storedUsers);

  if (role === "admin") {
    return rolePermissions("admin");
  }

  const key = normalizeUsername(username);
  const stored = storedUsers.find((user) => normalizeUsername(user.username) === key)?.permissions;

  return stored ? sanitizePermissions(stored, rolePermissions(role)) : rolePermissions(role);
}

// Labelled as a member of the club ("TK Koškovi").
export function isClubMember(username: string | undefined) {
  const key = normalizeUsername(username ?? "");

  return (
    key !== "" &&
    readStoredAdminUsersSync().some(
      (user) => !user.deleted && user.clubMember === true && normalizeUsername(user.username) === key,
    )
  );
}

export function getAdminAccess(cookies: ReadonlyRequestCookies) {
  return getAdminAccessFromSession(cookies.get(adminSessionCookie)?.value);
}

// Every event in the hall calendar, the regular trainings and the holidays.
export function canManageBookings(access: AdminAccess | null) {
  return can.manageHall(access);
}

// Adds hall events and changes the ones the account added itself.
export function canAddBookings(access: AdminAccess | null) {
  return can.addHallEvents(access);
}

// The one account defined as the main administrator (it cannot be changed or
// deleted by others).
export function isMainAdmin(access: AdminAccess | null) {
  return access?.role === "admin";
}

export function getAdminRole(
  username: string,
  storedUsers: StoredAdminUser[] = readStoredAdminUsersSync(),
): AdminRole {
  const normalizedUsername = normalizeUsername(username);

  if (normalizedUsername === mainAdminUsername) {
    return "admin";
  }

  const storedUser = storedUsers.find(
    (user) => normalizeUsername(user.username) === normalizedUsername,
  );

  if (
    storedUser?.role === "manager" ||
    storedUser?.role === "viewer" ||
    storedUser?.role === "trainer"
  ) {
    return storedUser.role;
  }

  if (readOnlyUsernames.has(normalizedUsername)) {
    return "viewer";
  }

  // Accounts that were limited to part of the (now removed) camp schedule
  // belong to dancers or trainers, not hall managers.
  if (sanitizeLessonFilter(storedUser?.lessonFilter).type !== "all") {
    return "viewer";
  }

  return "manager";
}

// Names for showing people: the profile name where one is set, otherwise the
// account name as its owner typed it.
export function createNameLookup(storedUsers: StoredAdminUser[] = readStoredAdminUsersSync()) {
  const byKey = new Map(
    storedUsers
      .filter((user) => !user.deleted)
      .map((user) => [normalizeUsername(user.username), user]),
  );

  return {
    name(username: string) {
      const user = byKey.get(normalizeUsername(username));

      return user?.displayName || user?.username || username;
    },
    // First name and surname; the shown name only when they are not filled in.
    fullName(username: string) {
      const user = byKey.get(normalizeUsername(username));

      return [user?.firstName, user?.lastName].filter(Boolean).join(" ") || this.name(username);
    },
  };
}

export function listAdminUsernames() {
  return getAdminCredentials().map((credential) => credential.username);
}

export function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");

  return scryptAsync(password, salt, 64).then(
    (key) => `scrypt$${salt}$${key.toString("hex")}`,
  );
}

function getCredentialFingerprint(credential: AdminCredential) {
  return createHash("sha256")
    .update(credential.passwordHash ?? credential.password ?? "")
    .digest("hex")
    .slice(0, 32);
}

function signSession(
  sessionId: string,
  username: string,
  expiresAt: string,
  credentialFingerprint: string,
) {
  return createHmac("sha256", getSessionSecret())
    .update(
      [sessionVersion, sessionId, username, expiresAt, credentialFingerprint].join(
        ".",
      ),
    )
    .digest("hex");
}

function safeCompare(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);

  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return timingSafeEqual(leftBuffer, rightBuffer);
}

async function verifyPasswordHash(password: string, passwordHash: string) {
  const [scheme, salt, key] = passwordHash.split("$");

  if (scheme !== "scrypt" || !salt || !key) {
    return false;
  }

  const expectedKey = Buffer.from(key, "hex");
  const actualKey = await scryptAsync(password, salt, expectedKey.length);

  if (actualKey.length !== expectedKey.length) {
    return false;
  }

  return timingSafeEqual(actualKey, expectedKey);
}

export function normalizeUsername(username: string) {
  return username.trim().toLocaleLowerCase("cs-CZ");
}

export function sanitizeRole(role: unknown): AdminRole | undefined {
  return role === "manager" || role === "viewer" || role === "trainer" ? role : undefined;
}

export function sanitizeLessonFilter(filter?: Partial<LessonFilter> | null) {
  const type = filter?.type;
  const value = filter?.value?.trim() ?? "";

  if (type !== "dancer" && type !== "trainer") {
    return { type: "all", value: "" } satisfies LessonFilter;
  }

  if (!value) {
    return { type: "all", value: "" } satisfies LessonFilter;
  }

  return { type, value } satisfies LessonFilter;
}

type AdminUserRow = {
  created_at: string | null;
  created_by: string | null;
  club_member: number;
  deleted: number;
  display_name: string | null;
  email: string | null;
  schedule_name: string | null;
  first_name: string | null;
  last_name: string | null;
  schedule_link: string | null;
  partner_name: string | null;
  phone: string | null;
  lesson_filter: string | null;
  password_hash: string | null;
  permissions: string | null;
  role: AdminRole | null;
  trainer_request: string | null;
  trainer_request_at: string | null;
  updated_at: string | null;
  updated_by: string | null;
  username: string;
};

// Synchronous on purpose: session checks run on every request and
// better-sqlite3 reads are fast and blocking-free for this data size.
export function readStoredAdminUsersSync(): StoredAdminUser[] {
  const rows = getDb().prepare("SELECT * FROM admin_users").all() as AdminUserRow[];

  return rows.map((row) => ({
    createdAt: row.created_at ?? undefined,
    createdBy: row.created_by ?? undefined,
    clubMember: row.club_member === 1 || undefined,
    deleted: row.deleted === 1,
    displayName: row.display_name ?? undefined,
    email: row.email ?? undefined,
    scheduleName: row.schedule_name ?? undefined,
    firstName: row.first_name ?? undefined,
    lastName: row.last_name ?? undefined,
    scheduleLink:
      row.schedule_link === "confirmed" || row.schedule_link === "declined" ? row.schedule_link : undefined,
    partnerName: row.partner_name ?? undefined,
    phone: row.phone ?? undefined,
    lessonFilter: row.lesson_filter ? (JSON.parse(row.lesson_filter) as LessonFilter) : undefined,
    passwordHash: row.password_hash ?? undefined,
    permissions: row.permissions ? (JSON.parse(row.permissions) as Permissions) : undefined,
    role: row.role ?? undefined,
    trainerRequest:
      row.trainer_request === "pending" || row.trainer_request === "declined" ? row.trainer_request : undefined,
    trainerRequestAt: row.trainer_request_at ?? undefined,
    updatedAt: row.updated_at ?? undefined,
    updatedBy: row.updated_by ?? undefined,
    username: row.username,
  }));
}
