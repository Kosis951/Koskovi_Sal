import { normalizeUsername } from "@/lib/auth";
import { getDb } from "@/lib/db";

// Who waits for a free time of a visiting trainer, the longest waiting first.
// With an offer the time is held for them until `offer.until`.
export type Waiting = {
  // Normalized.
  account: string;
  createdAt: string;
  id: number;
  name: string;
  offer: { date: string; start: string; until: string } | null;
  scheduleId: number;
};

type Row = {
  account: string;
  created_at: string;
  id: number;
  name: string;
  offer_date: string | null;
  offer_start: string | null;
  offer_until: string | null;
  schedule_id: number;
};

const toWaiting = (row: Row): Waiting => ({
  account: row.account,
  createdAt: row.created_at,
  id: row.id,
  name: row.name,
  offer:
    row.offer_date && row.offer_start && row.offer_until
      ? { date: row.offer_date, start: row.offer_start, until: row.offer_until }
      : null,
  scheduleId: row.schedule_id,
});

export function getWaitlist(scheduleId: number) {
  return (getDb().prepare("SELECT * FROM schedule_waitlist WHERE schedule_id = ? ORDER BY id").all(scheduleId) as Row[]).map(toWaiting);
}

export function getWaitedSchedules() {
  return (getDb().prepare("SELECT DISTINCT schedule_id FROM schedule_waitlist").all() as Array<{ schedule_id: number }>).map(
    (row) => row.schedule_id,
  );
}

// Is this time held for them now?
export function isHeld({ offer }: Waiting, place: { date: string; start: string }) {
  return offer !== null && offer.date === place.date && offer.start === place.start && Date.parse(offer.until) > Date.now();
}

export function addWaiting(scheduleId: number, username: string, name: string) {
  getDb()
    .prepare("INSERT INTO schedule_waitlist (schedule_id, account, name, created_at) VALUES (?, ?, ?, ?)")
    .run(scheduleId, normalizeUsername(username), name, new Date().toISOString());
}

export function setOffer(id: number, offer: Waiting["offer"]) {
  getDb()
    .prepare("UPDATE schedule_waitlist SET offer_date = ?, offer_start = ?, offer_until = ? WHERE id = ?")
    .run(offer?.date ?? null, offer?.start ?? null, offer?.until ?? null, id);
}

export function deleteWaiting(id: number) {
  getDb().prepare("DELETE FROM schedule_waitlist WHERE id = ?").run(id);
}

export function deleteWaitlistOf(scheduleId: number) {
  getDb().prepare("DELETE FROM schedule_waitlist WHERE schedule_id = ?").run(scheduleId);
}
