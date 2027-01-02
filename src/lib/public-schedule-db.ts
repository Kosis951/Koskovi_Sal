import { getDb } from "@/lib/db";
import { parseSchedule, type ScheduleDay } from "@/lib/public-schedule";
import { deletePaymentsOf } from "@/lib/schedule-payments-db";
import { deleteSignupsOf } from "@/lib/schedule-signups-db";
import { deleteWaitlistOf } from "@/lib/schedule-waitlist-db";

// The visiting trainers' schedules (see public-schedule.ts for their text
// format). There can be more of them at once, each with its own trainer.
export type PublicSchedule = {
  body: string;
  // The blocks in the hall calendar cancel regular trainings at that time.
  cancelTrainings: boolean;
  // Until the first day others see only their own lessons, not whose the rest are.
  hideNames: boolean;
  id: number;
  published: boolean;
  // When it was last made public.
  publishedAt?: string;
  // People sign up for the free times by themselves (schedule-signup.ts).
  signup: boolean;
  // The most lessons of one of them; null: any number.
  signupLimit: number | null;
  title: string;
  updatedAt?: string;
  updatedBy?: string;
};

export type PublicScheduleInput = Pick<
  PublicSchedule,
  "body" | "cancelTrainings" | "hideNames" | "published" | "signup" | "signupLimit" | "title"
> & { id?: number };

export const defaultScheduleTitle = "Externí trenér";

type ScheduleRow = {
  body: string;
  cancel_trainings: number;
  hide_names: number;
  id: number;
  published: number;
  published_at: string | null;
  signup: number;
  signup_limit: number | null;
  title: string;
  updated_at: string | null;
  updated_by: string | null;
};

const columns =
  "id, title, body, published, published_at, cancel_trainings, signup, signup_limit, hide_names, updated_at, updated_by";

const pragueDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" });

function todayKey() {
  return pragueDate.format(new Date());
}

function toSchedule(row: ScheduleRow): PublicSchedule {
  return {
    body: row.body,
    cancelTrainings: row.cancel_trainings === 1,
    hideNames: row.hide_names === 1,
    id: row.id,
    published: row.published === 1,
    publishedAt: row.published === 1 ? row.published_at ?? undefined : undefined,
    signup: row.signup === 1,
    signupLimit: row.signup_limit,
    title: row.title,
    updatedAt: row.updated_at ?? undefined,
    updatedBy: row.updated_by ?? undefined,
  };
}

// The days a schedule covers (first, last), "" when it has none.
export function scheduleRange(schedule: PublicSchedule, today = todayKey()) {
  const keys = parseSchedule(schedule.body, today)
    .flatMap((day) => day.dateKey ?? [])
    .sort();

  return { from: keys[0] ?? "", to: keys.at(-1) ?? "" };
}

// All schedules: the ones still to come by their first day, then the past
// ones (latest first), then empty drafts.
export function getPublicSchedules(): PublicSchedule[] {
  const today = todayKey();
  const rows = getDb()
    .prepare(`SELECT ${columns} FROM public_schedule ORDER BY id`)
    .all() as ScheduleRow[];
  const ranked = rows.map((row) => {
    const schedule = toSchedule(row);
    return { range: scheduleRange(schedule, today), schedule };
  });
  const rank = (item: (typeof ranked)[number]) => (!item.range.to ? 2 : item.range.to >= today ? 0 : 1);

  return ranked
    .sort((left, right) => {
      const byRank = rank(left) - rank(right);

      if (byRank !== 0) {
        return byRank;
      }

      return rank(left) === 1
        ? right.range.to.localeCompare(left.range.to)
        : left.range.from.localeCompare(right.range.from) || left.schedule.id - right.schedule.id;
    })
    .map((item) => item.schedule);
}

export function getPublishedSchedules() {
  return getPublicSchedules().filter((schedule) => schedule.published);
}

export function getPublicScheduleById(id: number): PublicSchedule | null {
  const row = getDb()
    .prepare(`SELECT ${columns} FROM public_schedule WHERE id = ?`)
    .get(id) as ScheduleRow | undefined;

  return row ? toSchedule(row) : null;
}

// The schedule shown first (and to apps that know only one): the nearest
// published one, for managers also a draft.
export function getPublicSchedule(includeDrafts = false): PublicSchedule {
  const all = getPublicSchedules();

  return (
    all.find((schedule) => schedule.published) ??
    (includeDrafts ? all[0] : undefined) ?? {
      body: "",
      cancelTrainings: false,
      hideNames: false,
      id: 0,
      published: false,
      signup: false,
      signupLimit: null,
      title: defaultScheduleTitle,
    }
  );
}

// Every published schedule with its days, for finding a dancer's lessons.
export function getPublishedScheduleDays(today = todayKey()): Array<{ days: ScheduleDay[]; schedule: PublicSchedule }> {
  return getPublishedSchedules().map((schedule) => ({ days: parseSchedule(schedule.body, today), schedule }));
}

// The published schedule with a lesson at that day and time.
export function findScheduleWithLesson(date: string, start: string, today = todayKey()) {
  return getPublishedScheduleDays(today).find(({ days }) =>
    days.some(
      (day) => day.dateKey === date && day.rows.some((row) => row.kind === "lesson" && row.start === start),
    ),
  );
}

// Publishing starts the request window; saving changes while published keeps
// it, unpublishing ends it. Without an id a new schedule is made.
export function savePublicSchedule(input: PublicScheduleInput, actor: string): PublicSchedule {
  const updatedAt = new Date().toISOString();
  const title = input.title || defaultScheduleTitle;
  const previous = input.id ? getPublicScheduleById(input.id) : null;
  const publishedAt = input.published ? (previous?.published && previous.publishedAt) || updatedAt : undefined;
  const values = [
    title,
    input.body,
    input.published ? 1 : 0,
    publishedAt ?? null,
    input.cancelTrainings ? 1 : 0,
    input.signup ? 1 : 0,
    input.signupLimit,
    input.hideNames ? 1 : 0,
    updatedAt,
    actor,
  ];
  const db = getDb();
  let id = previous?.id;

  if (id) {
    db.prepare(
      `UPDATE public_schedule SET title = ?, body = ?, published = ?, published_at = ?, cancel_trainings = ?,
         signup = ?, signup_limit = ?, hide_names = ?, updated_at = ?, updated_by = ? WHERE id = ?`,
    ).run(...values, id);
  } else {
    id = Number(
      db
        .prepare(
          `INSERT INTO public_schedule (title, body, published, published_at, cancel_trainings, signup, signup_limit,
             hide_names, updated_at, updated_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(...values).lastInsertRowid,
    );
  }

  return { ...input, id, publishedAt, title, updatedAt, updatedBy: actor };
}

// Somebody signed up or off: only the text changes.
export function saveScheduleBody(id: number, body: string) {
  getDb().prepare("UPDATE public_schedule SET body = ?, updated_at = ? WHERE id = ?").run(body, new Date().toISOString(), id);
}

export function deletePublicSchedule(id: number) {
  deleteSignupsOf(id);
  deletePaymentsOf(id);
  deleteWaitlistOf(id);

  return getDb().prepare("DELETE FROM public_schedule WHERE id = ?").run(id).changes > 0;
}
