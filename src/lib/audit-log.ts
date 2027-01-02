import { getDb } from "@/lib/db";

// Once the log reaches the limit, the oldest entries are dropped down to the
// target, so trimming does not run on every append.
const maxAuditLogBytes = 20 * 1024 * 1024;
const targetTrimBytes = 15 * 1024 * 1024;
const trimCheckInterval = 100;

let appendsSinceTrimCheck = trimCheckInterval;

export type AuditAction =
  | "booking.clean"
  | "booking.create"
  | "booking.delete"
  | "booking.rename"
  | "booking.undo"
  | "booking.update"
  // What the administrators do outside the hall (only in the log, no undo).
  | "account.create"
  | "account.delete"
  | "account.notify"
  | "account.password"
  | "account.reset"
  | "account.update"
  | "camp.account"
  | "camp.create"
  | "camp.delete"
  | "camp.registration"
  | "camp.registration.delete"
  | "camp.remind"
  | "camp.guest"
  | "camp.trainer"
  | "camp.update"
  | "holiday.create"
  | "holiday.delete"
  | "info.create"
  | "info.delete"
  | "info.notify"
  | "info.update"
  // Only people's own sign-ups in the visiting trainer's schedule.
  | "schedule.paid"
  | "schedule.price"
  | "schedule.signoff"
  | "schedule.signup"
  | "training.create"
  | "training.delete"
  | "training.update";

export type AuditLogEntry = {
  action: AuditAction;
  actor: string;
  bookingId?: string;
  details?: Record<string, unknown>;
  timestamp: string;
};

type AuditLogRow = {
  action: AuditAction;
  actor: string;
  booking_id: string | null;
  details: string | null;
  timestamp: string;
};

export async function appendAuditLog(entry: Omit<AuditLogEntry, "timestamp">) {
  getDb()
    .prepare(
      "INSERT INTO audit_log (timestamp, action, actor, booking_id, details) VALUES (?, ?, ?, ?, ?)",
    )
    .run(
      new Date().toISOString(),
      entry.action,
      entry.actor,
      entry.bookingId ?? null,
      entry.details ? JSON.stringify(entry.details) : null,
    );

  appendsSinceTrimCheck += 1;

  if (appendsSinceTrimCheck >= trimCheckInterval) {
    appendsSinceTrimCheck = 0;
    trimAuditLog();
  }

  if (!entry.action.startsWith("booking.")) {
    return;
  }

  // Every booking change is logged here, so this is where changes to today
  // get announced right away (instead of on the next minute check). Imported
  // lazily to keep push code out of this module's dependencies.
  void import("@/lib/push-notifications")
    .then(({ queuePushCheck }) => queuePushCheck())
    .catch((error) => console.error("[push] kontrolu nešlo naplánovat:", error));
}

// An administrator's action outside the hall: who did what to what (`title`).
// The log must never break the action itself.
export function logAdminAction(
  actor: string,
  action: AuditAction,
  title: string,
  details?: Record<string, unknown>,
) {
  appendAuditLog({ action, actor, details: { ...details, title } }).catch((error) =>
    console.error("[audit] záznam se nepodařilo uložit:", error),
  );
}

// Newest first; optionally only one person's entries, of one kind or of the
// kinds starting with `prefix` (like "booking.").
export async function readAuditLog(
  limit = 100,
  filter: { action?: AuditAction; actor?: string; prefix?: string } = {},
) {
  const rows = getDb()
    .prepare(
      `SELECT timestamp, action, actor, booking_id, details FROM audit_log
       WHERE (? IS NULL OR action = ?) AND (? IS NULL OR actor = ?)
         AND (? IS NULL OR substr(action, 1, length(?)) = ?)
       ORDER BY id DESC LIMIT ?`,
    )
    .all(
      filter.action ?? null,
      filter.action ?? null,
      filter.actor ?? null,
      filter.actor ?? null,
      filter.prefix ?? null,
      filter.prefix ?? null,
      filter.prefix ?? null,
      limit,
    ) as AuditLogRow[];

  return rows.map(toEntry);
}

export function findAuditEntry(timestamp: string) {
  const row = getDb()
    .prepare(
      "SELECT timestamp, action, actor, booking_id, details FROM audit_log WHERE timestamp = ? ORDER BY id DESC LIMIT 1",
    )
    .get(timestamp) as AuditLogRow | undefined;

  return row ? toEntry(row) : undefined;
}

function toEntry(row: AuditLogRow): AuditLogEntry {
  return {
    action: row.action,
    actor: row.actor,
    bookingId: row.booking_id ?? undefined,
    details: row.details ? (JSON.parse(row.details) as Record<string, unknown>) : undefined,
    timestamp: row.timestamp,
  };
}

function trimAuditLog() {
  const db = getDb();
  const sizeOf =
    "COALESCE(length(details), 0) + length(timestamp) + length(action) + length(actor)";
  const { total } = db.prepare(`SELECT COALESCE(SUM(${sizeOf}), 0) AS total FROM audit_log`).get() as {
    total: number;
  };

  if (total <= maxAuditLogBytes) {
    return;
  }

  // Find the newest entries that fit into the target size and drop the rest.
  const cutoff = db
    .prepare(
      `SELECT id FROM (
         SELECT id, SUM(${sizeOf}) OVER (ORDER BY id DESC) AS running
         FROM audit_log
       ) WHERE running > ? ORDER BY id DESC LIMIT 1`,
    )
    .get(targetTrimBytes) as { id: number } | undefined;

  if (cutoff) {
    db.prepare("DELETE FROM audit_log WHERE id <= ?").run(cutoff.id);
  }
}
