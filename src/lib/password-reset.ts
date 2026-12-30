import { createHash, randomBytes } from "node:crypto";
import { upsertAdminUserPassword } from "@/lib/admin-users-db";
import { listAdminUsernames, normalizeUsername, readStoredAdminUsersSync } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { sendMail, siteUrl } from "@/lib/mail";

// A new password by a link in an e-mail: the link holds a random token, only
// its hash is kept; it works once, for an hour.

const validMinutes = 60;

export const resetSubject = "Nové heslo do aplikace TK Koškovi";

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

// The account by its login or e-mail (only accounts with an e-mail).
export function findAccountWithEmail(login: string) {
  const key = login.trim().toLowerCase();

  return readStoredAdminUsersSync().find(
    (user) => !user.deleted && user.passwordHash && user.email && (user.email === key || normalizeUsername(user.username) === normalizeUsername(login)),
  );
}

// Why nobody was found by findAccountWithEmail, for the managers only.
export function whyNoResetMail(login: string) {
  const exists = listAdminUsernames().some((username) => normalizeUsername(username) === normalizeUsername(login));

  return exists
    ? "Účet nemá vyplněný e-mail. Doplň ho ve Správě → Uživatelé a pošli mu odkaz na nové heslo."
    : "Žádný účet s tímhle jménem nebo e-mailem není, možná je to překlep.";
}

// Sends the link; false when the account has no e-mail or it was not sent.
export async function sendResetLink(username: string, byManager: boolean) {
  const user = readStoredAdminUsersSync().find((item) => !item.deleted && normalizeUsername(item.username) === normalizeUsername(username));

  if (!user?.email) {
    return false;
  }

  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  const db = getDb();

  // An older link stops working.
  db.prepare("DELETE FROM password_resets WHERE username = ? OR expires_at < ?").run(normalizeUsername(user.username), new Date(now).toISOString());
  db.prepare("INSERT INTO password_resets (token_hash, username, created_at, expires_at) VALUES (?, ?, ?, ?)").run(
    hash(token),
    normalizeUsername(user.username),
    new Date(now).toISOString(),
    new Date(now + validMinutes * 60_000).toISOString(),
  );

  return sendMail({
    action: { label: "Nastavit nové heslo", url: siteUrl(`/nove-heslo?t=${token}`) },
    lines: [
      `Ahoj${user.firstName ? ` ${user.firstName}` : ""},`,
      byManager
        ? "správce klubu ti poslal odkaz na nastavení nového hesla k účtu v aplikaci TK Koškovi."
        : "někdo (nejspíš ty) požádal o nové heslo k účtu v aplikaci TK Koškovi.",
      `Tvůj účet: ${user.username}. Odkaz platí hodinu a jde použít jen jednou.`,
      "Když jsi o nic nežádal/a, e-mail klidně smaž, heslo zůstane stejné.",
    ],
    eyebrow: "Účet",
    subject: resetSubject,
    to: user.email,
  });
}

// The account the link is for; null when it is not valid (any more).
export function resetAccount(token: string) {
  const row = getDb()
    .prepare("SELECT username, expires_at FROM password_resets WHERE token_hash = ?")
    .get(hash(token)) as { expires_at: string; username: string } | undefined;

  return row && row.expires_at > new Date().toISOString() ? row.username : null;
}

export async function resetPassword(token: string, password: string) {
  const username = resetAccount(token);

  if (!username) {
    return null;
  }

  getDb().prepare("DELETE FROM password_resets WHERE username = ?").run(username);
  const user = readStoredAdminUsersSync().find((item) => normalizeUsername(item.username) === username);

  // Signs out its devices too.
  await upsertAdminUserPassword({ actor: "obnova hesla", password, username: user?.username ?? username });

  return user?.username ?? username;
}
