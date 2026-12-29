import { randomUUID } from "node:crypto";
import { getAdminUsers } from "@/lib/admin-users-db";
import { createNameLookup, normalizeUsername, readStoredAdminUsersSync } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { myLessonKeys, rowOwners } from "@/lib/my-lessons";
import { addDaysToKey, canStillMove, confirmHoursBefore, swapLessonTexts, type ScheduleDay } from "@/lib/public-schedule";
import { getPublishedScheduleDays, savePublicSchedule } from "@/lib/public-schedule-db";
import { settleSignups } from "@/lib/schedule-signups-db";
import { sendToUsers } from "@/lib/push";
import { addScheduleRequest } from "@/lib/schedule-requests-db";
import { getPartnerMap } from "@/lib/partners-db";

// Two couples swap their lessons with the visiting trainer (e.g. Wednesday for
// Thursday), at the latest the day before the earlier one. Everybody with an
// account in either lesson (both of a couple) has to confirm it in the app;
// until then nothing changes. The last confirmation swaps the names in the
// schedule. Somebody without an account: the managers get it as a request.

type SwapRow = {
  a_date: string;
  a_start: string;
  a_text: string;
  b_date: string;
  b_start: string;
  b_text: string;
  confirmed: string;
  created_at: string;
  done_at: string | null;
  id: string;
  needed: string;
  requester: string;
  status: "cancelled" | "declined" | "done" | "pending";
};

export type SwapLesson = { date: string; end: string; start: string; text: string };

export type ScheduleSwap = {
  a: SwapLesson;
  b: SwapLesson;
  // The viewer can still say yes or no.
  canAnswer: boolean;
  createdAt: string;
  id: string;
  isRequester: boolean;
  people: Array<{ isConfirmed: boolean; name: string }>;
  requesterName: string;
  status: SwapRow["status"];
};

const pragueNow = new Intl.DateTimeFormat("en-CA", {
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
  minute: "2-digit",
  month: "2-digit",
  timeZone: "Europe/Prague",
  year: "numeric",
});

function now() {
  const parts = Object.fromEntries(pragueNow.formatToParts(new Date()).map((part) => [part.type, part.value]));

  return { time: `${parts.hour}:${parts.minute}`, today: `${parts.year}-${parts.month}-${parts.day}` };
}

const shortDay = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", weekday: "short", timeZone: "UTC" });
const dayText = (key: string) => shortDay.format(new Date(`${key}T12:00:00Z`));

// A swap of these two lessons can be asked for until four hours before the
// earlier one, and confirmed until two hours before it (never once a lesson
// took place).
function swapStillOpen(a: { date: string; start: string }, b: { date: string; start: string }, hours?: number) {
  const { time, today } = now();
  return canStillMove(a.date, a.start, today, time, hours) && canStillMove(b.date, b.start, today, time, hours);
}

function findLesson(days: ScheduleDay[], date: string, start: string): SwapLesson | null {
  const row = days.find((day) => day.dateKey === date)?.rows.find((item) => item.kind === "lesson" && item.start === start);

  return row?.start && row.end ? { date, end: row.end, start: row.start, text: row.text } : null;
}

function rows() {
  return getDb().prepare("SELECT * FROM schedule_swaps ORDER BY created_at DESC LIMIT 200").all() as SwapRow[];
}

const has = (list: string[], username: string) => list.some((item) => normalizeUsername(item) === normalizeUsername(username));

// The account's swaps (asked or asking), the open ones and those of the last days.
export function getSwapsFor(username: string): ScheduleSwap[] {
  const names = createNameLookup();
  const { today } = now();
  const days = getPublishedScheduleDays(today).flatMap((item) => item.days);

  return rows()
    .filter((row) => {
      const needed = JSON.parse(row.needed) as string[];
      return normalizeUsername(row.requester) === normalizeUsername(username) || has(needed, username);
    })
    .filter((row) => row.status === "pending" || (row.done_at ?? "") >= addDaysToKey(today, -3))
    .map((row) => {
      const needed = JSON.parse(row.needed) as string[];
      const confirmed = JSON.parse(row.confirmed) as string[];
      const a = findLesson(days, row.a_date, row.a_start) ?? { date: row.a_date, end: "", start: row.a_start, text: row.a_text };
      const b = findLesson(days, row.b_date, row.b_start) ?? { date: row.b_date, end: "", start: row.b_start, text: row.b_text };

      return {
        a: { ...a, text: row.a_text },
        b: { ...b, text: row.b_text },
        canAnswer:
          row.status === "pending" &&
          has(needed, username) &&
          !has(confirmed, username) &&
          swapStillOpen({ date: row.a_date, start: row.a_start }, { date: row.b_date, start: row.b_start }, confirmHoursBefore),
        createdAt: row.created_at,
        id: row.id,
        isRequester: normalizeUsername(row.requester) === normalizeUsername(username),
        people: needed.map((person) => ({ isConfirmed: has(confirmed, person), name: names.name(person) })),
        requesterName: names.name(row.requester),
        status: row.status,
      };
    });
}

// Keys ("date|start") of lessons in a pending swap, so they are not offered twice.
function busyKeys() {
  return new Set(
    rows()
      .filter((row) => row.status === "pending")
      .flatMap((row) => [`${row.a_date}|${row.a_start}`, `${row.b_date}|${row.b_start}`]),
  );
}

async function scheduleEditors() {
  return (await getAdminUsers()).filter((user) => user.permissions.schedule === "edit").map((user) => user.username);
}

// Asks for a swap of the account's lesson (a) with another (b).
export async function requestSwap(username: string, a: { date: string; start: string }, b: { date: string; start: string }) {
  const { today } = now();
  const published = getPublishedScheduleDays(today);

  if (published.length === 0) {
    return { error: "Rozpis teď není zveřejněný." };
  }

  // Both lessons have to be with the same trainer (one schedule).
  const days = published.find((item) => findLesson(item.days, a.date, a.start))?.days ?? [];
  const own = findLesson(days, a.date, a.start);
  const other = findLesson(days, b.date, b.start);

  if (!own) {
    return { error: "Tahle lekce už v rozpisu není." };
  }

  if (!other) {
    return {
      error: published.some((item) => findLesson(item.days, b.date, b.start))
        ? "Prohodit jde jen lekce u stejného trenéra."
        : "Tahle lekce už v rozpisu není.",
    };
  }

  if (!myLessonKeys(username, days).includes(`${own.date}|${own.start}`)) {
    return { error: "Prohodit jde jen vlastní lekci." };
  }

  if (myLessonKeys(username, days).includes(`${other.date}|${other.start}`) || (own.date === other.date && own.start === other.start)) {
    return { error: "Vyber lekci jiného páru." };
  }

  if (!swapStillOpen(own, other)) {
    return { error: "O prohození jde požádat nejpozději 4 hodiny před tou dřívější lekcí. Teď už jen po domluvě s organizátorem." };
  }

  if (busyKeys().has(`${own.date}|${own.start}`) || busyKeys().has(`${other.date}|${other.start}`)) {
    return { error: "O jednu z těch lekcí už žádost o prohození čeká." };
  }

  const users = readStoredAdminUsersSync();
  const partners = getPartnerMap();
  const otherOwners = [...rowOwners(other.text, users, partners)];
  const names = createNameLookup(users);

  // Nobody of the other couple is in the app: the managers arrange it.
  if (otherOwners.length === 0) {
    const id = addScheduleRequest({
      date: own.date,
      end: own.end,
      kind: "move",
      lessonName: own.text,
      note: "Žádost o prohození z aplikace, druhý pár nemá účet.",
      preferred: `prohodit s ${other.text} (${dayText(other.date)} ${other.start})`,
      requesterName: names.name(username),
      start: own.start,
    });

    if (!id) {
      return { error: "O tuhle lekci už žádost čeká." };
    }

    await sendToUsers(await scheduleEditors(), {
      body: `${own.text} (${dayText(own.date)} ${own.start}) chce prohodit s ${other.text} (${dayText(other.date)} ${other.start}). Druhý pár nemá účet.`,
      tag: `swap-${id}`,
      title: "Žádost o prohození lekce",
      url: "/admin/rozpis",
    }).catch(() => 0);

    return { message: "Druhý pár nemá v aplikaci účet, žádost dostal organizátor. Do té doby platí původní rozpis." };
  }

  const needed = [...new Set([...rowOwners(own.text, users, partners), ...otherOwners])].filter(
    (person) => normalizeUsername(person) !== normalizeUsername(username),
  );
  const id = randomUUID();

  getDb()
    .prepare(
      `INSERT INTO schedule_swaps (id, a_date, a_start, a_text, b_date, b_start, b_text, requester, needed, confirmed, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', 'pending', ?)`,
    )
    .run(id, own.date, own.start, own.text, other.date, other.start, other.text, username, JSON.stringify(needed), new Date().toISOString());

  await sendToUsers(needed, {
    body: `${names.name(username)} chce prohodit lekci ${dayText(own.date)} ${own.start} za ${dayText(other.date)} ${other.start}. Potvrď v Rozpisu.`,
    tag: `swap-${id}`,
    title: "Prohození lekce u externího trenéra",
    url: "/rozpis",
  }).catch(() => 0);

  return {
    message: "Žádost je odeslaná. Lekce se prohodí, až ji potvrdí všichni z obou párů s účtem. Do té doby platí původní rozpis.",
  };
}

// accept / decline (who has to confirm), cancel (who asked).
export async function answerSwap(id: string, username: string, action: string) {
  const row = rows().find((item) => item.id === id);

  if (!row || row.status !== "pending") {
    return { error: "Žádost už neplatí." };
  }

  const db = getDb();
  const needed = JSON.parse(row.needed) as string[];
  const confirmed = JSON.parse(row.confirmed) as string[];
  const names = createNameLookup();
  const everybody = [row.requester, ...needed];
  const stamp = new Date().toISOString();

  if (action === "cancel" && normalizeUsername(row.requester) === normalizeUsername(username)) {
    db.prepare("UPDATE schedule_swaps SET status = 'cancelled', done_at = ? WHERE id = ?").run(stamp, id);
    return { message: "Žádost je zrušená." };
  }

  if (!has(needed, username)) {
    return { error: "Tohle potvrdit nemůžeš." };
  }

  if (action === "decline") {
    db.prepare("UPDATE schedule_swaps SET status = 'declined', done_at = ? WHERE id = ?").run(stamp, id);
    await sendToUsers(everybody.filter((person) => normalizeUsername(person) !== normalizeUsername(username)), {
      body: `${names.name(username)} prohození lekcí ${dayText(row.a_date)} ${row.a_start} a ${dayText(row.b_date)} ${row.b_start} odmítl/a. Platí původní rozpis.`,
      tag: `swap-${id}`,
      title: "Prohození lekce neproběhne",
      url: "/rozpis",
    }).catch(() => 0);
    return { message: "Prohození je odmítnuté, platí původní rozpis." };
  }

  if (action !== "accept") {
    return { error: "Tohle teď nejde." };
  }

  if (!swapStillOpen({ date: row.a_date, start: row.a_start }, { date: row.b_date, start: row.b_start }, confirmHoursBefore)) {
    return { error: "Prohození šlo potvrdit nejpozději 2 hodiny před tou dřívější lekcí. Teď už jen po domluvě s organizátorem." };
  }

  const next = [...confirmed, username];
  db.prepare("UPDATE schedule_swaps SET confirmed = ? WHERE id = ?").run(JSON.stringify(next), id);

  if (!needed.every((person) => has(next, person))) {
    return { message: "Potvrzeno. Lekce se prohodí, až potvrdí i ostatní." };
  }

  // Everybody said yes: the names change places in the schedule, if both
  // lessons are still as they were and there is time.
  const { today } = now();
  const schedule = getPublishedScheduleDays(today).find((item) => findLesson(item.days, row.a_date, row.a_start))?.schedule;
  const body = schedule && swapStillOpen({ date: row.a_date, start: row.a_start }, { date: row.b_date, start: row.b_start }, confirmHoursBefore)
    ? swapLessonTexts(schedule.body, today, { date: row.a_date, start: row.a_start, text: row.a_text }, { date: row.b_date, start: row.b_start, text: row.b_text })
    : null;

  if (!body || !schedule) {
    db.prepare("UPDATE schedule_swaps SET status = 'declined', done_at = ? WHERE id = ?").run(stamp, id);
    return { error: "Rozpis se mezitím změnil nebo už je pozdě, lekce se neprohodily. Domluvte se s organizátorem." };
  }

  savePublicSchedule({ ...schedule, body }, "prohození lekcí");
  settleSignups(schedule.id, body, today);
  db.prepare("UPDATE schedule_swaps SET status = 'done', done_at = ? WHERE id = ?").run(stamp, id);

  const text = `${row.a_text} má teď ${dayText(row.b_date)} ${row.b_start}, ${row.b_text} ${dayText(row.a_date)} ${row.a_start}.`;

  await sendToUsers([...everybody, ...(await scheduleEditors())], {
    body: text,
    tag: `swap-${id}`,
    title: "Lekce jsou prohozené",
    url: "/rozpis",
  }).catch(() => 0);

  return { message: `Všichni potvrdili, lekce jsou prohozené. ${text}` };
}
