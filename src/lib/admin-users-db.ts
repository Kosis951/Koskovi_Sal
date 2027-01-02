import {
  getAdminRole,
  getPermissions,
  hashPassword,
  isConfiguredUsername,
  listAdminUsernames,
  normalizeUsername,
  readStoredAdminUsersSync,
  type AdminRole,
  type StoredAdminUser,
} from "@/lib/auth";
import { getDb } from "@/lib/db";
import { campGuestPermissions, presetOf, rolePermissions, type Permissions } from "@/lib/permissions";

let usersQueue = Promise.resolve();

export async function getAdminUsers() {
  const storedUsers = await readStoredUsers();
  const storedByUsername = new Map(
    storedUsers.map((user) => [normalizeUsername(user.username), user]),
  );
  const usernames = new Set([
    ...listAdminUsernames(),
    ...storedUsers.filter((user) => !user.deleted).map((user) => user.username),
  ]);

  return [...usernames]
    .map((username) => {
      const storedUser = storedByUsername.get(normalizeUsername(username));

      const permissions = getPermissions(username, storedUsers);

      return {
        clubMember: storedUser?.clubMember ?? false,
        createdAt: storedUser?.createdAt,
        createdBy: storedUser?.createdBy,
        displayName: storedUser?.displayName,
        email: storedUser?.email,
        firstName: storedUser?.firstName,
        isStored: Boolean(storedUser?.passwordHash),
        lastName: storedUser?.lastName,
        permissions,
        // The role whose preset the sections match (null: custom).
        preset: presetOf(permissions),
        role: getAdminRole(username, storedUsers),
        trainerRequest: storedUser?.trainerRequest,
        trainerRequestAt: storedUser?.trainerRequestAt,
        username: storedUser?.username ?? username,
      };
    })
    .sort((left, right) => left.username.localeCompare(right.username, "cs-CZ"));
}

export async function upsertAdminUserPassword(input: {
  actor: string;
  password: string;
  username: string;
}) {
  return withUsersLock(async () => {
    const now = new Date().toISOString();
    const normalizedUsername = normalizeUsername(input.username);
    const users = await readStoredUsers();
    const existingIndex = users.findIndex(
      (user) => normalizeUsername(user.username) === normalizedUsername,
    );
    const previousUser = existingIndex >= 0 ? users[existingIndex] : null;
    const isRestored = Boolean(previousUser?.deleted);
    const nextUser: StoredAdminUser = {
      // The profile and sections stay (a restored account starts afresh).
      ...(isRestored ? {} : previousUser),
      createdAt: isRestored ? now : previousUser?.createdAt ?? now,
      createdBy: isRestored ? input.actor : previousUser?.createdBy ?? input.actor,
      // Setting a password (re)activates a previously deleted account.
      deleted: false,
      lessonFilter: previousUser?.lessonFilter,
      passwordHash: await hashPassword(input.password),
      role: isRestored ? undefined : previousUser?.role,
      updatedAt: now,
      updatedBy: input.actor,
      username: previousUser?.username ?? input.username.trim(),
    };

    if (existingIndex >= 0) {
      users[existingIndex] = nextUser;
    } else {
      users.push(nextUser);
    }

    await writeStoredUsers(users);

    return {
      isStored: true,
      username: nextUser.username,
    };
  });
}

export type UserProfile = {
  displayName?: string;
  // Undefined when saving keeps the stored ones.
  firstName?: string;
  lastName?: string;
  scheduleLink?: "confirmed" | "declined";
  // Undefined when saving keeps the stored one (older forms do not send it).
  email?: string;
  scheduleName?: string;
  partnerName?: string;
  phone?: string;
};

// The name of the account's accepted partner (partners-db.ts), if any.
function linkedPartnerName(key: string) {
  const row = getDb()
    .prepare("SELECT from_user, to_user FROM partnerships WHERE status = 'accepted'")
    .all()
    .find((item) => {
      const pair = item as { from_user: string; to_user: string };
      return normalizeUsername(pair.from_user) === key || normalizeUsername(pair.to_user) === key;
    }) as { from_user: string; to_user: string } | undefined;

  if (!row) {
    return undefined;
  }

  const other = normalizeUsername(row.from_user) === key ? row.to_user : row.from_user;
  const user = readStoredAdminUsersSync().find((item) => !item.deleted && normalizeUsername(item.username) === normalizeUsername(other));
  const name = [user?.firstName, user?.lastName].filter(Boolean).join(" ");

  return name || user?.displayName || other;
}

export function getUserProfile(username: string): UserProfile {
  const key = normalizeUsername(username);
  const user = readStoredAdminUsersSync().find(
    (item) => !item.deleted && normalizeUsername(item.username) === key,
  );

  return {
    displayName: user?.displayName,
    email: user?.email,
    firstName: user?.firstName,
    lastName: user?.lastName,
    scheduleLink: user?.scheduleLink,
    // The linked partner's name (accounts of their own, no names written in).
    partnerName: linkedPartnerName(key),
    phone: user?.phone,
    scheduleName: user?.scheduleName,
  };
}

// The account's own profile. Works for accounts from the server
// configuration too: they get a stored row without a password, which leaves
// their configured password in force.
export async function updateUserProfile(username: string, profile: UserProfile) {
  return withUsersLock(async () => {
    const now = new Date().toISOString();
    const key = normalizeUsername(username);
    const previousUser = (await readStoredUsers()).find(
      (user) => normalizeUsername(user.username) === key,
    );

    await writeStoredUsers([
      {
        ...previousUser,
        createdAt: previousUser?.createdAt ?? now,
        createdBy: previousUser?.createdBy ?? username,
        displayName: profile.displayName,
        email: profile.email === undefined ? previousUser?.email : profile.email || undefined,
        firstName: profile.firstName === undefined ? previousUser?.firstName : profile.firstName || undefined,
        lastName: profile.lastName === undefined ? previousUser?.lastName : profile.lastName || undefined,
        // A changed name or surname asks again whether the found lessons are theirs.
        scheduleLink:
          (profile.lastName !== undefined && profile.lastName !== previousUser?.lastName) ||
          (profile.firstName !== undefined && profile.firstName !== previousUser?.firstName)
            ? undefined
            : previousUser?.scheduleLink,
        scheduleName:
          profile.scheduleName === undefined ? previousUser?.scheduleName : profile.scheduleName || undefined,
        partnerName: profile.partnerName,
        phone: profile.phone,
        updatedAt: now,
        updatedBy: username,
        username: previousUser?.username ?? username,
      },
    ]);

    // What is stored now (an e-mail left out of the form stays).
    return getUserProfile(username);
  });
}

// Another account already uses the e-mail (compared in lower case).
export function isEmailTaken(email: string, exceptUsername?: string) {
  const key = email.trim().toLowerCase();
  const except = exceptUsername ? normalizeUsername(exceptUsername) : null;

  return readStoredAdminUsersSync().some(
    (user) => !user.deleted && user.email === key && normalizeUsername(user.username) !== except,
  );
}

const invitedByPrefix = "pozvánka: ";
const registeredBy = "registrace";
const registeredAtCamp = "přihláška na soustředění";
const maxInvitedUsers = 300;

// No longer deleted after the camp (temporary-accounts-db.ts); false when it
// was an ordinary account all along.
function makePermanent(username: string) {
  return getDb().prepare("DELETE FROM temporary_accounts WHERE account = ?").run(normalizeUsername(username)).changes > 0;
}

// Self-registration through a trainer's invite link: a new read-only account.
// Never touches an existing name – not even a deleted trainer's or one from the
// server configuration – so a registration cannot take over anybody's account.
// Registration: through a trainer's invite link or straight from the app
// (no invitedBy). The new account is a dancer's and works right away.
export async function registerUser(input: {
  displayName?: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  invitedBy?: string;
  password: string;
  scheduleName?: string;
  // From a camp's registration: the account goes after this day.
  temporaryUntil?: string;
  // Asks to be a trainer; the account is a dancer's until approved.
  trainerRequest?: boolean;
  username: string;
}) {
  return withUsersLock(async () => {
    const normalizedUsername = normalizeUsername(input.username);
    const users = await readStoredUsers();
    const existing = users.find((user) => normalizeUsername(user.username) === normalizedUsername);
    const isTaken =
      (existing !== undefined && (!existing.deleted || isNameReserved(normalizedUsername))) ||
      isConfiguredUsername(normalizedUsername) ||
      listAdminUsernames().some((username) => normalizeUsername(username) === normalizedUsername);

    if (isTaken) {
      return { error: "taken" as const };
    }

    if (input.email && isEmailTaken(input.email)) {
      return { error: "email" as const };
    }

    // Those from the camps' registrations have a limit of their own.
    if (
      users.filter(
        (user) =>
          !user.deleted &&
          (input.temporaryUntil
            ? user.createdBy === registeredAtCamp
            : user.createdBy?.startsWith(invitedByPrefix) || user.createdBy === registeredBy),
      ).length >= maxInvitedUsers
    ) {
      return { error: "full" as const };
    }

    const now = new Date().toISOString();
    const username = input.username.trim();

    // An account deleted earlier, whose row stayed: the new one starts clean.
    if (existing) {
      removeAccountData(normalizedUsername, existing.username);
    }

    await writeStoredUsers([
      {
        createdAt: now,
        createdBy: input.temporaryUntil
          ? registeredAtCamp
          : input.invitedBy
            ? `${invitedByPrefix}${input.invitedBy}`
            : registeredBy,
        deleted: false,
        displayName: input.displayName || undefined,
        email: input.email ? input.email.trim().toLowerCase() : undefined,
        firstName: input.firstName || undefined,
        lastName: input.lastName || undefined,
        scheduleName: input.scheduleName || undefined,
        passwordHash: await hashPassword(input.password),
        permissions: input.temporaryUntil ? campGuestPermissions : undefined,
        role: "viewer",
        trainerRequest: input.trainerRequest ? "pending" : undefined,
        trainerRequestAt: input.trainerRequest ? now : undefined,
        updatedAt: now,
        updatedBy: username,
        username,
      },
    ]);

    if (input.temporaryUntil) {
      getDb()
        .prepare("INSERT OR REPLACE INTO temporary_accounts (account, until) VALUES (?, ?)")
        .run(normalizedUsername, input.temporaryUntil);
    }

    return { username };
  });
}

export async function upsertAdminUserRole(input: {
  actor: string;
  role: AdminRole;
  username: string;
}) {
  return withUsersLock(async () => {
    const now = new Date().toISOString();
    const normalizedUsername = normalizeUsername(input.username);
    const users = await readStoredUsers();
    const existingIndex = users.findIndex(
      (user) => normalizeUsername(user.username) === normalizedUsername,
    );
    const previousUser = existingIndex >= 0 ? users[existingIndex] : null;
    const nextUser: StoredAdminUser = {
      ...previousUser,
      createdAt: previousUser?.createdAt ?? now,
      createdBy: previousUser?.createdBy ?? input.actor,
      // A new role brings its preset sections.
      permissions: undefined,
      role: input.role,
      // Made a trainer: the request is settled.
      trainerRequest: input.role === "trainer" ? undefined : previousUser?.trainerRequest,
      trainerRequestAt: input.role === "trainer" ? undefined : previousUser?.trainerRequestAt,
      updatedAt: now,
      updatedBy: input.actor,
      username: previousUser?.username ?? input.username.trim(),
    };

    if (existingIndex >= 0) {
      users[existingIndex] = nextUser;
    } else {
      users.push(nextUser);
    }

    await writeStoredUsers(users);
    makePermanent(nextUser.username);

    return { role: getAdminRole(nextUser.username, users), username: nextUser.username };
  });
}

// The sections the account may use (Správa → Uživatelé). Saved as the role's
// preset when they match one, so later preset changes reach them.
export async function setUserPermissions(input: {
  actor: string;
  permissions: Permissions;
  role: AdminRole;
  username: string;
}) {
  return withUsersLock(async () => {
    const now = new Date().toISOString();
    const key = normalizeUsername(input.username);
    const users = await readStoredUsers();
    const previousUser = users.find((user) => normalizeUsername(user.username) === key);
    const matchesRole = presetOf(input.permissions) === input.role;

    await writeStoredUsers([
      {
        ...previousUser,
        createdAt: previousUser?.createdAt ?? now,
        createdBy: previousUser?.createdBy ?? input.actor,
        permissions: matchesRole ? undefined : input.permissions,
        role: input.role,
        trainerRequest: input.permissions.lessons === "trainer" ? undefined : previousUser?.trainerRequest,
        trainerRequestAt: input.permissions.lessons === "trainer" ? undefined : previousUser?.trainerRequestAt,
        updatedAt: now,
        updatedBy: input.actor,
        username: previousUser?.username ?? input.username.trim(),
      },
    ]);

    return {
      isKept: makePermanent(input.username),
      permissions: getPermissions(input.username),
      username: previousUser?.username ?? input.username,
    };
  });
}

// The "TK Koškovi" label; accounts from the server configuration get a stored
// row for it (their configured password stays in force).
export async function setClubMember(input: { actor: string; clubMember: boolean; username: string }) {
  return withUsersLock(async () => {
    const now = new Date().toISOString();
    const key = normalizeUsername(input.username);
    const previousUser = (await readStoredUsers()).find((user) => normalizeUsername(user.username) === key);

    if (previousUser ? previousUser.deleted : !isConfiguredUsername(input.username)) {
      return false;
    }

    // A member's account stays after the camp, with what every member sees.
    const isKept = input.clubMember && makePermanent(input.username);

    await writeStoredUsers([
      {
        ...previousUser,
        ...(isKept && { permissions: undefined }),
        clubMember: input.clubMember,
        createdAt: previousUser?.createdAt ?? now,
        createdBy: previousUser?.createdBy ?? input.actor,
        updatedAt: now,
        updatedBy: input.actor,
        username: previousUser?.username ?? input.username.trim(),
      },
    ]);

    return true;
  });
}

// The account's e-mail, set by those who manage accounts ("" clears it).
export async function setUserEmail(input: { actor: string; email: string; username: string }) {
  return withUsersLock(async () => {
    const now = new Date().toISOString();
    const key = normalizeUsername(input.username);
    const previousUser = (await readStoredUsers()).find((user) => normalizeUsername(user.username) === key);

    if (previousUser ? previousUser.deleted : !isConfiguredUsername(input.username)) {
      return false;
    }

    await writeStoredUsers([
      {
        ...previousUser,
        createdAt: previousUser?.createdAt ?? now,
        createdBy: previousUser?.createdBy ?? input.actor,
        email: input.email || undefined,
        updatedAt: now,
        updatedBy: input.actor,
        username: previousUser?.username ?? input.username.trim(),
      },
    ]);

    return true;
  });
}

// The account's first name and surname, set by those who manage accounts (for
// people who left them out; "" clears one). Returns the previous name, or
// null when there is no such account.
export async function setUserName(input: { actor: string; firstName: string; lastName: string; username: string }) {
  return withUsersLock(async () => {
    const now = new Date().toISOString();
    const key = normalizeUsername(input.username);
    const previousUser = (await readStoredUsers()).find((user) => normalizeUsername(user.username) === key);

    if (previousUser ? previousUser.deleted : !isConfiguredUsername(input.username)) {
      return null;
    }

    const isChanged =
      input.firstName !== (previousUser?.firstName ?? "") || input.lastName !== (previousUser?.lastName ?? "");

    await writeStoredUsers([
      {
        ...previousUser,
        createdAt: previousUser?.createdAt ?? now,
        createdBy: previousUser?.createdBy ?? input.actor,
        firstName: input.firstName || undefined,
        lastName: input.lastName || undefined,
        // Like in the profile: a new name asks again whether the found lessons are theirs.
        scheduleLink: isChanged ? undefined : previousUser?.scheduleLink,
        updatedAt: now,
        updatedBy: input.actor,
        username: previousUser?.username ?? input.username.trim(),
      },
    ]);

    return [previousUser?.firstName, previousUser?.lastName].filter(Boolean).join(" ");
  });
}

// The main administrator's answer to a trainer request from the registration:
// yes makes the account a trainer (own lesson calendar, own hall events).
export async function decideTrainerRequest(input: { actor: string; approve: boolean; username: string }) {
  return withUsersLock(async () => {
    const now = new Date().toISOString();
    const key = normalizeUsername(input.username);
    const users = await readStoredUsers();
    const previousUser = users.find((user) => !user.deleted && normalizeUsername(user.username) === key);

    if (!previousUser || previousUser.trainerRequest !== "pending") {
      return null;
    }

    await writeStoredUsers([
      {
        ...previousUser,
        permissions: input.approve ? undefined : previousUser.permissions,
        role: input.approve ? "trainer" : previousUser.role,
        trainerRequest: input.approve ? undefined : "declined",
        trainerRequestAt: input.approve ? undefined : previousUser.trainerRequestAt,
        updatedAt: now,
        updatedBy: input.actor,
      },
    ]);

    if (input.approve) {
      makePermanent(previousUser.username);
    }

    return { username: previousUser.username };
  });
}

// Accounts waiting for the main administrator's yes to be a trainer.
export function getTrainerRequests() {
  return readStoredAdminUsersSync()
    .filter((user) => !user.deleted && user.trainerRequest === "pending")
    .map((user) => ({
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      requestedAt: user.trainerRequestAt,
      username: user.username,
    }));
}

export { rolePermissions };

// The account can no longer log in and its sessions stop working right away.
// Accounts from server configuration stay hidden until a new password is set.
// Deletes an account with everything that belongs to it. Its row goes too, so
// the name is free again; only two kinds keep it (without any personal data):
// accounts from the server configuration, which would otherwise come back, and
// trainers, whose lesson calendar must not go to whoever takes the name next
// (an administrator can restore them by setting a password).
export async function deleteAdminUser(input: { actor: string; username: string }) {
  return withUsersLock(async () => {
    const normalizedUsername = normalizeUsername(input.username);
    const users = await readStoredUsers();
    const existing = users.find(
      (user) => normalizeUsername(user.username) === normalizedUsername,
    );
    const exists =
      (existing && !existing.deleted) ||
      listAdminUsernames().some((username) => normalizeUsername(username) === normalizedUsername);

    if (!exists) {
      return null;
    }

    const name =
      existing?.displayName ||
      [existing?.firstName, existing?.lastName].filter(Boolean).join(" ") ||
      existing?.username ||
      input.username.trim();
    const isNameKept = isNameReserved(normalizedUsername);

    getDb().transaction(() => {
      removeAccountData(normalizedUsername, name);

      if (isNameKept) {
        writeUsers([
          {
            createdAt: existing?.createdAt,
            createdBy: existing?.createdBy,
            deleted: true,
            updatedAt: new Date().toISOString(),
            updatedBy: input.actor,
            username: existing?.username ?? input.username.trim(),
          },
        ]);
      } else {
        getDb().prepare("DELETE FROM admin_users WHERE username_key = ?").run(normalizedUsername);
      }

      // Accounts deleted before this removed the rows as well.
      for (const user of users) {
        const key = normalizeUsername(user.username);

        if (user.deleted && key !== normalizedUsername && !isNameReserved(key)) {
          removeAccountData(key, user.username);
          getDb().prepare("DELETE FROM admin_users WHERE username_key = ?").run(key);
        }
      }
    })();

    return { isNameKept };
  });
}

function isNameReserved(key: string) {
  if (isConfiguredUsername(key)) {
    return true;
  }

  const db = getDb();

  return ["trainer_windows", "trainer_lessons", "trainer_invites"].some((table) =>
    (db.prepare(`SELECT DISTINCT trainer FROM ${table}`).all() as { trainer: string }[]).some(
      (row) => normalizeUsername(row.trainer) === key,
    ),
  );
}

// What other tables keep about an account. `name`: how its confirmed lessons
// to come are written in the trainer's calendar from now on.
function removeAccountData(key: string, name: string) {
  const db = getDb();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" }).format(new Date());
  const isTheirs = (username: string | null) => username !== null && normalizeUsername(username) === key;

  for (const row of db.prepare("SELECT id, from_user, to_user FROM partnerships").all() as {
    from_user: string;
    id: string;
    to_user: string;
  }[]) {
    if (isTheirs(row.from_user) || isTheirs(row.to_user)) {
      db.prepare("DELETE FROM partnerships WHERE id = ?").run(row.id);
    }
  }

  db.prepare("DELETE FROM account_children WHERE account = ?").run(key);
  db.prepare("DELETE FROM temporary_accounts WHERE account = ?").run(key);
  db.prepare("DELETE FROM training_attendance WHERE account = ?").run(key);
  db.prepare("DELETE FROM schedule_waitlist WHERE account = ?").run(key);
  db.prepare("DELETE FROM calendar_event_people WHERE account = ?").run(key);
  db.prepare("DELETE FROM calendar_events WHERE id NOT IN (SELECT event_id FROM calendar_event_people)").run();
  db.prepare("DELETE FROM csts_calendars WHERE username = ?").run(key);

  // The diaries of their couples, and the trainer's access to others'.
  for (const row of db.prepare("SELECT DISTINCT couple FROM diary_entries UNION SELECT DISTINCT couple FROM diary_trainers").all() as {
    couple: string;
  }[]) {
    if (row.couple.split("|").includes(key)) {
      db.prepare("DELETE FROM diary_entries WHERE couple = ?").run(row.couple);
      db.prepare("DELETE FROM diary_trainers WHERE couple = ?").run(row.couple);
    }
  }

  db.prepare("DELETE FROM diary_trainers WHERE trainer = ?").run(key);

  // Their tickets stay for the managers without a name or contact, so a new
  // account with the same login does not get the old chat.
  for (const row of db.prepare("SELECT id, username FROM feedback WHERE username IS NOT NULL").all() as {
    id: string;
    username: string;
  }[]) {
    if (isTheirs(row.username)) {
      db.prepare("UPDATE feedback SET username = NULL, author_name = 'Smazaný účet', contact = NULL WHERE id = ?").run(row.id);
      db.prepare("UPDATE feedback_messages SET author = '', author_name = 'Smazaný účet' WHERE feedback_id = ? AND from_staff = 0").run(row.id);
    }
  }

  // The phones stay subscribed to what they chose, but belong to nobody.
  for (const row of db.prepare("SELECT token, username FROM native_push_devices WHERE username IS NOT NULL").all() as {
    token: string;
    username: string;
  }[]) {
    if (isTheirs(row.username)) {
      db.prepare("UPDATE native_push_devices SET username = NULL, live_token = NULL WHERE token = ?").run(row.token);
    }
  }

  // A lesson to come stays with the trainer, as one written in for somebody
  // without an account; requests and old lessons go.
  for (const row of db
    .prepare("SELECT id, trainer, date, status, requester, guest_name FROM trainer_lessons")
    .all() as {
    date: string;
    guest_name: string | null;
    id: string;
    requester: string;
    status: string;
    trainer: string;
  }[]) {
    if (row.guest_name !== null || !isTheirs(row.requester) || isTheirs(row.trainer)) {
      continue;
    }

    db.prepare(
      "UPDATE lesson_swaps SET status = 'cancelled', decided_at = ? WHERE status = 'pending' AND (lesson_a = ? OR lesson_b = ?)",
    ).run(new Date().toISOString(), row.id, row.id);

    if (row.status === "confirmed" && row.date >= today) {
      db.prepare("UPDATE trainer_lessons SET guest_name = ?, requester = trainer, note = NULL WHERE id = ?").run(
        name,
        row.id,
      );
    } else {
      db.prepare("DELETE FROM trainer_lessons WHERE id = ?").run(row.id);
    }
  }

  // A registration for a camp stays with the organizer, linked to nobody.
  for (const row of db.prepare("SELECT id, username FROM camp_registrations WHERE username IS NOT NULL").all() as {
    id: number;
    username: string;
  }[]) {
    if (isTheirs(row.username)) {
      db.prepare("UPDATE camp_registrations SET username = NULL WHERE id = ?").run(row.id);
    }
  }

  // Events in the hall stay; only hall managers may change them then.
  for (const row of db.prepare("SELECT id, created_by FROM bookings WHERE created_by IS NOT NULL").all() as {
    created_by: string;
    id: string;
  }[]) {
    if (isTheirs(row.created_by)) {
      db.prepare("UPDATE bookings SET created_by = NULL WHERE id = ?").run(row.id);
    }
  }
}

async function readStoredUsers() {
  return readStoredAdminUsersSync();
}

async function writeStoredUsers(users: StoredAdminUser[]) {
  writeUsers(users);
}

function writeUsers(users: StoredAdminUser[]) {
  const db = getDb();
  const upsert = db.prepare(`
    INSERT INTO admin_users (username_key, username, password_hash, role, lesson_filter,
      deleted, created_at, created_by, updated_at, updated_by, display_name, partner_name, phone, email,
      schedule_name, first_name, last_name, schedule_link, permissions, trainer_request, trainer_request_at, club_member)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(username_key) DO UPDATE SET
      username = excluded.username, password_hash = excluded.password_hash,
      role = excluded.role, lesson_filter = excluded.lesson_filter,
      deleted = excluded.deleted, display_name = excluded.display_name,
      partner_name = excluded.partner_name, phone = excluded.phone, email = excluded.email,
      schedule_name = excluded.schedule_name, first_name = excluded.first_name,
      last_name = excluded.last_name, schedule_link = excluded.schedule_link,
      permissions = excluded.permissions, trainer_request = excluded.trainer_request,
      trainer_request_at = excluded.trainer_request_at, club_member = excluded.club_member,
      created_at = excluded.created_at, created_by = excluded.created_by,
      updated_at = excluded.updated_at, updated_by = excluded.updated_by
  `);

  db.transaction(() => {
    for (const user of users) {
      upsert.run(
        normalizeUsername(user.username),
        user.username,
        user.passwordHash ?? null,
        user.role ?? null,
        user.lessonFilter ? JSON.stringify(user.lessonFilter) : null,
        user.deleted ? 1 : 0,
        user.createdAt ?? null,
        user.createdBy ?? null,
        user.updatedAt ?? null,
        user.updatedBy ?? null,
        user.displayName ?? null,
        user.partnerName ?? null,
        user.phone ?? null,
        user.email ?? null,
        user.scheduleName ?? null,
        user.firstName ?? null,
        user.lastName ?? null,
        user.scheduleLink ?? null,
        user.permissions ? JSON.stringify(user.permissions) : null,
        user.trainerRequest ?? null,
        user.trainerRequestAt ?? null,
        user.clubMember ? 1 : 0,
      );
    }
  })();
}

function withUsersLock<T>(operation: () => Promise<T>) {
  const nextOperation = usersQueue.then(operation, operation);
  usersQueue = nextOperation.then(
    () => undefined,
    () => undefined,
  );

  return nextOperation;
}

// The dancer's answer to "Are these lessons yours?" (schedule found by name).
export async function setScheduleLink(username: string, link: "confirmed" | "declined") {
  return withUsersLock(async () => {
    const key = normalizeUsername(username);
    const previousUser = (await readStoredUsers()).find((user) => normalizeUsername(user.username) === key);

    if (!previousUser) {
      return false;
    }

    await writeStoredUsers([{ ...previousUser, scheduleLink: link, updatedAt: new Date().toISOString(), updatedBy: username }]);
    return true;
  });
}
