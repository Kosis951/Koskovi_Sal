import { createNameLookup, normalizeUsername } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { addDaysToKey } from "@/lib/public-schedule";

// Who comes to a regular training: one answer of an account for one date
// (`bookingId`: "recurring-<key>-<date>").

// How long the answers stay after the training.
const keptDays = 90;

export type Attendance = {
  coming: number;
  // The viewer's own answer.
  mine: boolean | null;
  // Who comes and who does not; only for trainers and managers.
  names?: { coming: string[]; notComing: string[] };
  notComing: number;
};

type Row = { account: string; booking_id: string; coming: number };

export function getAttendance(from: string, to: string, username: string, seesNames: boolean): Record<string, Attendance> {
  const own = normalizeUsername(username);
  const lookup = seesNames ? createNameLookup() : null;
  const result: Record<string, Attendance> = {};

  for (const row of getDb()
    .prepare("SELECT booking_id, account, coming FROM training_attendance WHERE date BETWEEN ? AND ?")
    .all(from, to) as Row[]) {
    const item = (result[row.booking_id] ??= {
      coming: 0,
      mine: null,
      ...(lookup && { names: { coming: [], notComing: [] } }),
      notComing: 0,
    });
    const key = row.coming === 1 ? "coming" : "notComing";

    item[key] += 1;

    if (lookup) {
      item.names![key].push(lookup.fullName(row.account));
    }

    if (row.account === own) {
      item.mine = row.coming === 1;
    }
  }

  for (const item of Object.values(result)) {
    item.names?.coming.sort((a, b) => a.localeCompare(b, "cs"));
    item.names?.notComing.sort((a, b) => a.localeCompare(b, "cs"));
  }

  return result;
}

// null takes the answer back.
export function setAttendance(bookingId: string, date: string, username: string, coming: boolean | null) {
  const account = normalizeUsername(username);

  if (coming === null) {
    getDb().prepare("DELETE FROM training_attendance WHERE booking_id = ? AND account = ?").run(bookingId, account);
    return;
  }

  getDb()
    .prepare("INSERT OR REPLACE INTO training_attendance (booking_id, account, date, coming, updated_at) VALUES (?, ?, ?, ?, ?)")
    .run(bookingId, account, date, coming ? 1 : 0, new Date().toISOString());
}

export function pruneAttendance(today: string) {
  getDb().prepare("DELETE FROM training_attendance WHERE date < ?").run(addDaysToKey(today, -keptDays));
}
