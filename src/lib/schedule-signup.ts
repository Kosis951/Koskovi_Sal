import { createNameLookup, normalizeUsername, readStoredAdminUsersSync } from "@/lib/auth";
import { getChildren } from "@/lib/children-db";
import { getDb } from "@/lib/db";
import { isNamed, myLessonKeys, rowOwners } from "@/lib/my-lessons";
import { getPartnerMap } from "@/lib/partners-db";
import {
  arriveMinutes,
  cancelUntilKey,
  firstDayKey,
  formatDayKey,
  freeName,
  hiddenName,
  hideNames,
  mergeSchedule,
  minutesUntil,
  nameKey,
  parseSchedule,
  placeKey,
  rowKind,
  setLessonText,
  signOffMinutes,
  type ScheduleDay,
} from "@/lib/public-schedule";
import { getPublicScheduleById, saveScheduleBody, type PublicSchedule } from "@/lib/public-schedule-db";
import { sendToUsers } from "@/lib/push";
import { addSignup, deleteSignup, getSignups, isSameAccount, type Signup } from "@/lib/schedule-signups-db";
import { deleteWaiting, getWaitlist, isHeld } from "@/lib/schedule-waitlist-db";

// People sign up for the visiting trainer's free times by themselves: their
// name takes the place of "volno" in the schedule's text, so everything else
// (the hall calendar, reminders, swaps, the page to print) works as with the
// names the managers write.

type Place = { date: string; start: string };
type Answer = { error: string; status: number } | { message: string; name: string; title: string };

export const maxSignupNameLength = 60;

const pragueNow = new Intl.DateTimeFormat("en-CA", {
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
  minute: "2-digit",
  month: "2-digit",
  timeZone: "Europe/Prague",
  year: "numeric",
});

export function now() {
  const parts = Object.fromEntries(pragueNow.formatToParts(new Date()).map((part) => [part.type, part.value]));

  return { time: `${parts.hour}:${parts.minute}`, today: `${parts.year}-${parts.month}-${parts.day}` };
}

const partnerOf = (username: string) => getPartnerMap().get(normalizeUsername(username));
const childrenOf = (username: string) => getChildren().get(normalizeUsername(username)) ?? [];

// Whom the account can sign up with one click: the couple, themselves alone,
// their children. Another name can be written by hand.
export function signupNames(username: string) {
  const names = createNameLookup();
  const own = names.fullName(username);
  const partner = partnerOf(username);

  return [...new Set([...(partner ? [`${own} / ${names.fullName(partner)}`] : []), own, ...childrenOf(username)])];
}

// placeKey of the lessons whose names the account always sees: its own and its
// children's.
export function knownKeys(username: string, days: ScheduleDay[]) {
  const children = childrenOf(username);

  return [
    ...myLessonKeys(username, days),
    ...days.flatMap((day) =>
      day.rows.flatMap((row) =>
        day.dateKey && row.start && children.some((child) => isNamed(row.text, child))
          ? placeKey({ date: day.dateKey, start: row.start })
          : [],
      ),
    ),
  ];
}

// The schedule as the viewer may see it: with hidden names only their own
// lessons have one until the first day. Those who edit it see everything.
export function visibleSchedule(schedule: PublicSchedule, username: string | undefined, canEdit: boolean): PublicSchedule {
  const { today } = now();
  const days = parseSchedule(schedule.body, today);
  const first = firstDayKey(days);

  if (canEdit || !schedule.hideNames || (first !== undefined && today >= first)) {
    return schedule;
  }

  return { ...schedule, body: hideNames(schedule.body, today, new Set(username ? knownKeys(username, days) : [])) };
}

function canSignOff(signup: Signup, days: ScheduleDay[]) {
  const { time, today } = now();
  const until = cancelUntilKey(days);

  return (
    minutesUntil(signup.date, signup.start, today, time) > 0 &&
    (Boolean(until && today <= until) || Date.now() - Date.parse(signup.createdAt) <= signOffMinutes * 60_000)
  );
}

// Whose sign-ups the account can take back: its own and the partner's.
function signupsOf(username: string, scheduleId: number) {
  const partner = partnerOf(username);

  return getSignups(scheduleId).filter(
    (signup) => isSameAccount(signup.account, username) || (partner !== undefined && isSameAccount(signup.account, partner)),
  );
}

// placeKey of the lessons the account can still sign off from by itself.
export function signOffKeys(username: string, schedules: PublicSchedule[]) {
  const { today } = now();

  return schedules
    .filter((schedule) => schedule.published && schedule.signup)
    .flatMap((schedule) => {
      const days = parseSchedule(schedule.body, today);

      return signupsOf(username, schedule.id)
        .filter((signup) => canSignOff(signup, days))
        .map(placeKey);
    });
}

// Checks a name somebody wrote; a string says what is wrong with it.
export function signupNameError(name: string) {
  if (!name || name.length > maxSignupNameLength) {
    return `Napiš jméno, nejvýš ${maxSignupNameLength} znaků.`;
  }

  // It has to stay a name: not a break, a seminar or another time.
  return !/^\p{L}[\p{L}\p{M}\d .,'’&+/()-]*$/u.test(name) || rowKind(name) !== "lesson" || nameKey(name) === hiddenName
    ? "Tohle jméno do rozpisu napsat nejde. Napiš jméno a příjmení."
    : null;
}

const findRow = (days: ScheduleDay[], place: Place) =>
  days.find((day) => day.dateKey === place.date)?.rows.find((row) => row.start === place.start);

// How many lessons there are for the one the name belongs to: a child by the
// name, everybody else by whose lessons they are.
export function lessonsFor(username: string, name: string, days: ScheduleDay[]) {
  const children = new Set(childrenOf(username).map(nameKey));
  const rows = days.flatMap((day) => day.rows.filter((row) => row.kind === "lesson"));

  if (children.has(nameKey(name))) {
    return rows.filter((row) => nameKey(row.text) === nameKey(name)).length;
  }

  const users = readStoredAdminUsersSync();
  const partners = getPartnerMap();

  return rows.filter(
    (row) =>
      !children.has(nameKey(row.text)) && [...rowOwners(row.text, users, partners)].some((owner) => isSameAccount(owner, username)),
  ).length;
}

export const signupLessonsText = (count: number) => (count === 1 ? "1 lekci" : count < 5 ? `${count} lekce` : `${count} lekcí`);

// Takes a free time for `name`. Everything in one step, so two people cannot
// get the same one.
export function signUp(username: string, scheduleId: number, place: Place, wantedName: string): Answer {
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
    const row = findRow(days, place);

    if (!row) {
      return { error: "Tenhle čas už v rozpisu není.", status: 409 };
    }

    if (row.kind !== "free") {
      return { error: "Tenhle čas si mezitím zapsal někdo jiný. Vyber jiný volný.", status: 409 };
    }

    if (minutesUntil(place.date, place.start, today, time) <= 0) {
      return { error: "Tahle lekce už začala.", status: 409 };
    }

    const waiting = getWaitlist(schedule.id);
    const held = waiting.find((item) => isHeld(item, place));

    if (held && !isSameAccount(held.account, username)) {
      return { error: "Tenhle čas teď držíme pro náhradníka. Když ho nepotvrdí, bude zase volný.", status: 409 };
    }

    if (schedule.signupLimit !== null && lessonsFor(username, name, days) >= schedule.signupLimit) {
      return {
        error: `Zapsat se jde nejvýš na ${signupLessonsText(schedule.signupLimit)}. Další ti může přidat organizátor.`,
        status: 409,
      };
    }

    saveScheduleBody(schedule.id, setLessonText(schedule.body, today, place, name));
    addSignup({ account: username, date: place.date, name, scheduleId: schedule.id, start: place.start });
    // The offered time taken: they do not wait any more.
    if (held) {
      deleteWaiting(held.id);
    }

    return {
      message: `Zapsáno: ${name}, ${formatDayKey(place.date)} ${row.start}–${row.end}. Přijď ${arriveMinutes} minut předem.`,
      name,
      title: schedule.title,
    };
  }).immediate();
}

// Gives the time back; it is free for the others again.
export function signOff(username: string, scheduleId: number, place: Place): Answer {
  return getDb().transaction((): Answer => {
    const schedule = getPublicScheduleById(scheduleId);
    const { today } = now();
    const days = schedule?.published ? parseSchedule(schedule.body, today) : [];
    const signup = signupsOf(username, scheduleId).find((item) => placeKey(item) === placeKey(place));

    if (!schedule || !signup || findRow(days, place)?.kind !== "lesson") {
      return { error: "Tuhle lekci zapsanou nemáš.", status: 409 };
    }

    if (!schedule.signup || !canSignOff(signup, days)) {
      return { error: "Odepsat se už nejde. Požádej o zrušení nebo přesun, nebo se ozvi organizátorovi.", status: 409 };
    }

    saveScheduleBody(schedule.id, setLessonText(schedule.body, today, place, freeName));
    deleteSignup(signup.id);

    return { message: `Odepsáno: ${formatDayKey(place.date)} ${place.start}. Čas je zase volný.`, name: signup.name, title: schedule.title };
  }).immediate();
}

// The text an editor has open, with who signed up or off since they opened it
// (`base`: the text as they got it; null from older apps).
export function withSignups(scheduleId: number | undefined, incoming: string, base: string | null) {
  const stored = scheduleId === undefined ? null : getPublicScheduleById(scheduleId);

  if (!stored) {
    return incoming;
  }

  return mergeSchedule(
    { base, incoming, signed: new Set(getSignups(stored.id).map(placeKey)), stored: stored.body },
    now().today,
  );
}

// A manager took somebody who signed up out of the schedule: they have to know.
export async function tellRemoved(schedule: PublicSchedule, removed: Signup[]) {
  const { time, today } = now();

  for (const signup of removed.filter((item) => minutesUntil(item.date, item.start, today, time) > 0)) {
    await sendToUsers([signup.account], {
      body: `${signup.name}, ${formatDayKey(signup.date)} ${signup.start} – organizátor lekci z rozpisu odebral.`,
      tag: `signup-${signup.scheduleId}-${signup.date}-${signup.start}`,
      title: `Tvoje lekce neplatí: ${schedule.title}`,
      url: "/rozpis",
    }).catch(() => 0);
  }
}
