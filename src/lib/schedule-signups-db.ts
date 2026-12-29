import { normalizeUsername } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { nameKey, parseSchedule, placeKey, rowBelongsTo } from "@/lib/public-schedule";

// Who signed up for which of the visiting trainer's free times. The name itself
// is in the schedule's text, like the ones the managers write; here is whose
// account it was, so that the lesson is theirs whatever the name is.
export type Signup = {
  // As the account is written (not normalized).
  account: string;
  createdAt: string;
  date: string;
  id: number;
  name: string;
  scheduleId: number;
  start: string;
};

const select =
  'SELECT id, schedule_id AS scheduleId, date, start, name, account, created_at AS createdAt FROM schedule_signups';

export function getSignups(scheduleId: number) {
  return getDb().prepare(`${select} WHERE schedule_id = ? ORDER BY date, start`).all(scheduleId) as Signup[];
}

export function addSignup(signup: Omit<Signup, "createdAt" | "id">) {
  getDb()
    .prepare("INSERT OR REPLACE INTO schedule_signups (schedule_id, date, start, name, account, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(signup.scheduleId, signup.date, signup.start, signup.name, signup.account, new Date().toISOString());
}

export function deleteSignup(id: number) {
  getDb().prepare("DELETE FROM schedule_signups WHERE id = ?").run(id);
}

export function deleteSignupsOf(scheduleId: number) {
  getDb().prepare("DELETE FROM schedule_signups WHERE schedule_id = ?").run(scheduleId);
}

// A name in the schedule (nameKey) → the accounts (normalized) that signed up
// with it.
export type SignupAccounts = Map<string, Set<string>>;

export function getSignupAccounts(): SignupAccounts {
  const accounts: SignupAccounts = new Map();

  for (const { account, name } of getDb().prepare("SELECT DISTINCT account, name FROM schedule_signups").all() as Array<{
    account: string;
    name: string;
  }>) {
    const key = nameKey(name);

    accounts.set(key, (accounts.get(key) ?? new Set()).add(normalizeUsername(account)));
  }

  return accounts;
}

// After the text changed another way (a manager's edit, a swap): each sign-up
// goes where its name went. The ones whose name is gone are deleted and
// returned.
export function settleSignups(scheduleId: number, body: string, todayKey: string) {
  const places = new Map<string, { date: string; start: string; text: string }>();

  for (const day of parseSchedule(body, todayKey)) {
    for (const row of day.rows) {
      if (day.dateKey && row.kind === "lesson" && row.start) {
        const place = { date: day.dateKey, start: row.start, text: row.text };

        places.set(placeKey(place), place);
      }
    }
  }

  const signups = getSignups(scheduleId);
  const kept: Signup[] = [];
  const moved: Signup[] = [];

  for (const signup of signups) {
    const place = places.get(placeKey(signup));

    if (place && nameKey(place.text) === nameKey(signup.name)) {
      kept.push(signup);
      places.delete(placeKey(signup));
    } else {
      moved.push(signup);
    }
  }

  const removed: Signup[] = [];

  for (const signup of moved) {
    const same = [...places.values()].find((place) => nameKey(place.text) === nameKey(signup.name));
    // Written another way at the same time ("Jan Novák" → "Novák J.").
    const here = places.get(placeKey(signup));
    const words = signup.name.split(/[^\p{L}]+/u).filter((word) => word.length > 2);
    const place = same ?? (here && words.some((word) => rowBelongsTo(here.text, word)) ? here : undefined);

    if (place) {
      places.delete(placeKey(place));
      kept.push({ ...signup, date: place.date, name: place.text, start: place.start });
    } else {
      removed.push(signup);
    }
  }

  if (moved.length > 0) {
    const db = getDb();

    db.transaction(() => {
      deleteSignupsOf(scheduleId);

      const insert = db.prepare(
        "INSERT INTO schedule_signups (id, schedule_id, date, start, name, account, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      );

      for (const signup of kept) {
        insert.run(signup.id, scheduleId, signup.date, signup.start, signup.name, signup.account, signup.createdAt);
      }
    })();
  }

  return removed;
}

export const isSameAccount = (left: string, right: string) => normalizeUsername(left) === normalizeUsername(right);
