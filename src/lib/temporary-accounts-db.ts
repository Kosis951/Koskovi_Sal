import { deleteAdminUser } from "@/lib/admin-users-db";
import { logAdminAction } from "@/lib/audit-log";
import { normalizeUsername } from "@/lib/auth";
import { sortedDays } from "@/lib/camps";
import { campTodayKey, getCamp } from "@/lib/camps-db";
import { getDb } from "@/lib/db";

// Accounts people from outside the club chose while registering for a camp:
// they follow its timetable and their lessons there, and go once it is over.
// (Created by registerUser; a manager who marks one as a member of the club or
// changes what it may do makes it an ordinary one.)

// The last day of each temporary account, by its key: the end of the last camp
// it is registered for, as the camp is now; without any, the day from the
// registration.
export function getTemporaryAccounts() {
  const db = getDb();
  const rows = db.prepare("SELECT account, until FROM temporary_accounts").all() as Array<{ account: string; until: string }>;
  const ends = new Map<string, string>();

  if (rows.length > 0) {
    for (const row of db.prepare("SELECT DISTINCT camp_id, username FROM camp_registrations WHERE username IS NOT NULL").all() as Array<{
      camp_id: string;
      username: string;
    }>) {
      const key = normalizeUsername(row.username);
      const camp = getCamp(row.camp_id);
      const end = camp ? (sortedDays(camp).at(-1)?.date ?? "") : "";

      if (end > (ends.get(key) ?? "")) {
        ends.set(key, end);
      }
    }
  }

  return new Map(rows.map((row) => [row.account, ends.get(row.account) ?? row.until]));
}

// The last day of the account; null: it stays.
export function temporaryUntil(username: string | null | undefined) {
  return username ? (getTemporaryAccounts().get(normalizeUsername(username)) ?? null) : null;
}

// Every hour (instrumentation-node.ts): those whose camp ended yesterday or
// earlier, with everything that belongs to them. The registration stays with
// the organizer.
export async function deletePastAccounts() {
  const today = campTodayKey();

  for (const [account, until] of getTemporaryAccounts()) {
    if (until < today) {
      const removed = await deleteAdminUser({ actor: "soustředění", username: account });

      // Also when a manager deleted it meanwhile.
      getDb().prepare("DELETE FROM temporary_accounts WHERE account = ?").run(account);

      if (removed) {
        logAdminAction("soustředění", "account.delete", account, { note: "dočasný účet, soustředění skončilo" });
      }
    }
  }
}
