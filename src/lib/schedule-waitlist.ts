import { normalizeUsername, readStoredAdminUsersSync } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { isMailOn, sendMail, siteUrl } from "@/lib/mail";
import { pragueEpoch } from "@/lib/prague-time";
import { addDaysToKey, formatDayKey, minutesUntil, parseSchedule, placeKey, scheduleTrainer } from "@/lib/public-schedule";
import { getPublicScheduleById, type PublicSchedule } from "@/lib/public-schedule-db";
import { sendToUsers } from "@/lib/push";
import { lessonsFor, now, signupLessonsText, signupNameError } from "@/lib/schedule-signup";
import {
  addWaiting,
  deleteWaiting,
  deleteWaitlistOf,
  getWaitedSchedules,
  getWaitlist,
  isHeld,
  setOffer,
  type Waiting,
} from "@/lib/schedule-waitlist-db";

// When all the visiting trainer's times are taken, people can wait: a time
// that gets free is offered to the first of them, who has two hours to take
// it; then it is the next one's turn.

const offerMinutes = 120;
// Nobody has to answer at night.
const quietFrom = "22:00";
const quietUntil = "09:00";
// Later than this before the lesson it is simply free for everybody.
const leastMinutes = 30;

const pragueTime = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", minute: "2-digit", timeZone: "Europe/Prague" });
const pragueDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" });

// Until when an offer made at `from` (ms) holds: never past the lesson.
export function offerUntil(from: number, place: { date: string; start: string }) {
  const end = new Date(from + offerMinutes * 60_000);
  const [date, time] = [pragueDate.format(end), pragueTime.format(end)];
  const answer =
    time >= quietFrom
      ? pragueEpoch(addDaysToKey(date, 1), quietUntil) * 1000
      : time < quietUntil
        ? pragueEpoch(date, quietUntil) * 1000
        : end.getTime();

  return new Date(Math.min(answer, pragueEpoch(place.date, place.start) * 1000)).toISOString();
}

// The free times still ahead.
function freeTimes(schedule: PublicSchedule) {
  const { time, today } = now();

  return parseSchedule(schedule.body, today).flatMap((day) =>
    day.rows.flatMap((row) =>
      day.dateKey && row.kind === "free" && row.start && row.end && minutesUntil(day.dateKey, row.start, today, time) > leastMinutes
        ? [{ date: day.dateKey, end: row.end, start: row.start }]
        : [],
    ),
  );
}

export type WaitlistView = {
  count: number;
  // Times held for somebody else now ("date|start").
  held: string[];
  // What the viewer waits with; `position` from 1.
  mine: { name: string; offer: { date: string; end: string; start: string; until: string } | null; position: number } | null;
};

export function waitlistView(schedule: PublicSchedule, username: string | undefined): WaitlistView {
  const waiting = schedule.published && schedule.signup ? getWaitlist(schedule.id) : [];
  const key = username ? normalizeUsername(username) : null;
  const index = waiting.findIndex((item) => item.account === key);
  const mine = waiting[index];
  const active = waiting.filter((item) => item.offer && isHeld(item, item.offer));
  const time = mine && active.includes(mine) ? freeTimes(schedule).find((slot) => isHeld(mine, slot)) : undefined;

  return {
    count: waiting.length,
    held: active.filter((item) => item !== mine).map((item) => placeKey(item.offer!)),
    mine: mine ? { name: mine.name, offer: time ? { ...time, until: mine.offer!.until } : null, position: index + 1 } : null,
  };
}

type Answer = { error: string; status: number } | { message: string };

export function joinWaitlist(username: string, scheduleId: number, wantedName: string): Answer {
  const name = wantedName.replace(/\s+/g, " ").trim();
  const nameError = signupNameError(name);

  if (nameError) {
    return { error: nameError, status: 400 };
  }

  return getDb().transaction((): Answer => {
    const schedule = getPublicScheduleById(scheduleId);

    if (!schedule?.published || !schedule.signup) {
      return { error: "Zápis na tyhle lekce teď není otevřený.", status: 409 };
    }

    const { time, today } = now();
    const days = parseSchedule(schedule.body, today);
    const waiting = getWaitlist(scheduleId);

    if (waiting.some((item) => item.account === normalizeUsername(username))) {
      return { error: "Mezi náhradníky už jsi.", status: 409 };
    }

    if (freeTimes(schedule).some((slot) => !waiting.some((item) => isHeld(item, slot)))) {
      return { error: "Ještě je volný čas, zapiš se rovnou na něj.", status: 409 };
    }

    if (!days.some((day) => day.dateKey && day.rows.some((row) => row.start && minutesUntil(day.dateKey!, row.start, today, time) > leastMinutes))) {
      return { error: "Tenhle trenér už žádné další lekce nemá.", status: 409 };
    }

    if (schedule.signupLimit !== null && lessonsFor(username, name, days) >= schedule.signupLimit) {
      return { error: `Mít jde nejvýš ${signupLessonsText(schedule.signupLimit)} a tolik už máš.`, status: 409 };
    }

    addWaiting(scheduleId, username, name);

    return { message: `Jsi mezi náhradníky, v pořadí ${waiting.length + 1}. Když se uvolní čas, dáme ti vědět.` };
  }).immediate();
}

// Not waiting any more, or not taking the offered time.
export async function leaveWaitlist(username: string, scheduleId: number): Promise<Answer> {
  const mine = getWaitlist(scheduleId).find((item) => item.account === normalizeUsername(username));

  if (!mine) {
    return { error: "Mezi náhradníky nejsi.", status: 409 };
  }

  deleteWaiting(mine.id);
  await runWaitlist(scheduleId);

  return { message: "Už nejsi mezi náhradníky." };
}

// What changed in one schedule: who lost the offer and who got one.
function settle(scheduleId: number) {
  return getDb().transaction(() => {
    const schedule = getPublicScheduleById(scheduleId);
    const expired: Waiting[] = [];
    const offered: Array<Waiting & { end: string }> = [];

    if (!schedule) {
      deleteWaitlistOf(scheduleId);
      return { expired, offered, schedule };
    }

    // Closed for a while: who waits stays, nothing is offered.
    if (!schedule.published || !schedule.signup) {
      return { expired, offered, schedule };
    }

    const free = freeTimes(schedule);
    const queue: Waiting[] = [];

    for (const item of getWaitlist(scheduleId)) {
      if (!item.offer) {
        queue.push(item);
      } else if (!free.some((slot) => placeKey(slot) === placeKey(item.offer!))) {
        // An organizer gave the time to somebody: they wait on, still first.
        // Less than half an hour before the lesson it just ends.
        setOffer(item.id, null);
        queue.push({ ...item, offer: null });
      } else if (Date.parse(item.offer.until) <= Date.now()) {
        deleteWaiting(item.id);
        expired.push(item);
      }
    }

    const held = getWaitlist(scheduleId).flatMap((item) => (item.offer ? [placeKey(item.offer)] : []));

    for (const slot of free.filter((item) => !held.includes(placeKey(item)))) {
      const next = queue.shift();

      if (!next) {
        break;
      }

      const offer = { date: slot.date, start: slot.start, until: offerUntil(Date.now(), slot) };

      setOffer(next.id, offer);
      offered.push({ ...next, end: slot.end, offer });
    }

    return { expired, offered, schedule };
  }).immediate();
}

const untilText = (iso: string) => {
  const date = new Date(iso);
  const day = pragueDate.format(date);

  return `${day === pragueDate.format(new Date()) ? "dnes" : formatDayKey(day)} ${pragueTime.format(date)}`;
};

// To the phones; who has none with the app gets an e-mail.
async function tell(account: string, title: string, body: string) {
  const delivered = await sendToUsers([account], { body, tag: "schedule-waitlist", title, url: "/rozpis" }).catch(() => 0);
  const email =
    delivered === 0 && isMailOn()
      ? readStoredAdminUsersSync().find((user) => !user.deleted && normalizeUsername(user.username) === account)?.email
      : undefined;

  if (email) {
    await sendMail({
      action: { label: "Otevřít rozpis", url: siteUrl("/rozpis") },
      eyebrow: "Externí trenér",
      lines: ["Ahoj,", body],
      subject: title,
      to: email,
    }).catch(() => false);
  }
}

// After a time gets free, and every minute for the offers that ran out.
export async function runWaitlist(scheduleId: number) {
  const { expired, offered, schedule } = settle(scheduleId);

  if (!schedule) {
    return;
  }

  const trainer = scheduleTrainer(schedule.title).name;

  for (const item of offered) {
    await tell(
      item.account,
      "Uvolnila se ti lekce",
      `${trainer}, ${formatDayKey(item.offer!.date)} ${item.offer!.start}–${item.end}. Potvrď ji do ${untilText(item.offer!.until)}, pak ji nabídneme dalšímu.`,
    );
  }

  for (const item of expired) {
    await tell(
      item.account,
      "Nabídka lekce vypršela",
      `${trainer}, ${formatDayKey(item.offer!.date)} ${item.offer!.start}. Mezi náhradníky už nejsi, v rozpisu se můžeš přidat znovu.`,
    );
  }
}

export async function runWaitlists() {
  for (const scheduleId of getWaitedSchedules()) {
    await runWaitlist(scheduleId);
  }
}
