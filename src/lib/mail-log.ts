import { getAdminUsers } from "@/lib/admin-users-db";
import { getDb } from "@/lib/db";
import { sendToUsers } from "@/lib/push";
import { isRateLimited } from "@/lib/simple-rate-limit";

// What e-mails the web sent and which it did not, and why (Správa → Maily).
// Only the recipient and the subject, never the text: a link for a new
// password must not be readable here. Kept for a month.

const keptDays = 30;

export type MailLogEntry = {
  createdAt: string;
  id: number;
  // Why it was not sent.
  reason?: string;
  // The address; for a request that matched no address, what was typed in.
  recipient: string;
  sent: boolean;
  subject: string;
};

export function getMailLog(): MailLogEntry[] {
  const rows = getDb().prepare("SELECT * FROM mail_log ORDER BY id DESC LIMIT 300").all() as Array<{
    created_at: string;
    id: number;
    reason: string | null;
    recipient: string;
    sent: number;
    subject: string;
  }>;

  return rows.map((row) => ({
    createdAt: row.created_at,
    id: row.id,
    reason: row.reason ?? undefined,
    recipient: row.recipient,
    sent: row.sent === 1,
    subject: row.subject,
  }));
}

// `reason`: why it was not sent; whoever manages the accounts then learns
// about it on their phone. Never breaks what the e-mail belongs to.
export function logMail(input: { reason?: string; recipient: string; subject: string }) {
  try {
    const db = getDb();
    const now = Date.now();

    db.prepare("DELETE FROM mail_log WHERE created_at < ?").run(new Date(now - keptDays * 86_400_000).toISOString());
    db.prepare("INSERT INTO mail_log (created_at, recipient, subject, sent, reason) VALUES (?, ?, ?, ?, ?)").run(
      new Date(now).toISOString(),
      input.recipient,
      input.subject,
      input.reason ? 0 : 1,
      input.reason ?? null,
    );
  } catch (error) {
    console.error("[mail] záznam se nepodařilo uložit:", error);
  }

  if (input.reason) {
    void notifyManagers(input.recipient, input.subject, input.reason).catch(() => undefined);
  }
}

async function notifyManagers(recipient: string, subject: string, reason: string) {
  // Anybody can ask for a new password: the same one once an hour, and not
  // too many in all. The list has every one.
  if (isRateLimited(`mail-alert:${recipient.toLowerCase()}`, 1, 3_600_000) || isRateLimited("mail-alert", 10, 3_600_000)) {
    return;
  }

  const users = await getAdminUsers();

  await sendToUsers(
    users.filter((user) => user.permissions.users === "manage").map((user) => user.username),
    {
      body: `${recipient} – ${subject}. ${reason}`.slice(0, 300),
      tag: `mail-${recipient.toLowerCase()}`.slice(0, 60),
      title: "Mail se neodeslal",
      url: "/admin/maily",
    },
  );
}
