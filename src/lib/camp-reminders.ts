import { getPermissions, normalizeUsername, readStoredAdminUsersSync } from "@/lib/auth";
import { getCampGuests, registrationsAtCamp } from "@/lib/camp-guests-db";
import { isInOtherHall, isPresent, planName, type CampPlan } from "@/lib/camp-plan";
import { getCampPlan } from "@/lib/camp-plan-db";
import { campTimetable } from "@/lib/camp-timetable";
import { sortedDays, type Camp, type CampRegistration } from "@/lib/camps";
import { getCamps, getRegistrations } from "@/lib/camps-db";
import { can } from "@/lib/permissions";

// What dancers at a camp are reminded of an hour before (push-notifications.ts):
// their own lessons and what is for everybody (a seminar, movement…), not meals.

export type CampReminder = {
  // "10:00–10:45 · Trainer · Novák / Nováková"
  body: string;
  end: string;
  isBlock: boolean;
  start: string;
  // On the countdown.
  title: string;
  url: string;
};

// The apps know by this beginning that it is no lesson.
const blockPrefix = "Společný blok: ";

type Item = { end: string; start: string; text: string; title: string };

function lessonsOf(camp: Camp, plan: CampPlan, person: CampRegistration, date: string) {
  const items: Array<Item & { trainerId: string }> = [];

  for (const lesson of plan.lessons
    .filter((item) => item.registrationId === person.id && item.date === date)
    .sort((left, right) => left.start.localeCompare(right.start))) {
    const last = items.at(-1);

    // Two with the same trainer right after each other are one.
    if (last?.trainerId === lesson.trainerId && last.end === lesson.start) {
      last.end = lesson.end;
      continue;
    }

    const trainer = camp.trainers.find(({ id }) => id === lesson.trainerId)?.name ?? "Lekce";
    const where = isInOtherHall(plan.settings, lesson) ? " (druhý sál)" : "";

    items.push({ end: lesson.end, start: lesson.start, text: `${trainer}${where} · ${planName(person)}`, title: `${trainer}${where}`, trainerId: lesson.trainerId });
  }

  return items;
}

// The reminders of the day for the account with these registrations (its own,
// the partner's, the children's); one for each time.
export function campReminders(camp: Camp, plan: CampPlan, own: CampRegistration[], blocks: Item[], date: string): CampReminder[] {
  const people = own.map((person) => ({ lessons: lessonsOf(camp, plan, person, date), person }));
  const lessons = people.flatMap((item) => item.lessons);
  // Not for who is away then, or has a lesson in the other hall.
  const shared = blocks.filter((block) =>
    people.some(
      (item) =>
        isPresent(item.person, { date, end: block.end, start: block.start }, plan.settings) &&
        !item.lessons.some((lesson) => lesson.start < block.end && block.start < lesson.end),
    ),
  );

  return [...new Set([...lessons, ...shared].map(({ start }) => start))].sort().map((start) => {
    const now = [...lessons, ...shared].filter((item) => item.start === start);

    return {
      body: now.map((item) => `${item.start}–${item.end} · ${item.text}`).join("\n"),
      end: now.map(({ end }) => end).sort().at(-1)!,
      isBlock: !lessons.some((item) => item.start === start),
      start,
      title: [...new Set(now.map(({ title }) => title))].join(", "),
      url: `/soustredeni/${camp.id}/rozpis`,
    };
  });
}

// For the published timetables of that day: the reminders of an account. Null
// when nothing starts in that time, so people are not looked up for nothing.
export function createCampReminderLookup(date: string, isSoon: (start: string) => boolean) {
  const camps = getCamps().flatMap((camp) => {
    const plan = sortedDays(camp).some((day) => day.date === date) ? getCampPlan(camp) : null;

    if (!plan?.isPublished) {
      return [];
    }

    const registrations = getRegistrations(camp.id).filter((registration) => !registration.cancelledAt);
    const blocks = (campTimetable(camp, registrations, plan, new Set()).days.find((day) => day.dateKey === date)?.rows ?? [])
      .filter((row) => row.kind === "group")
      .map((row) => ({
        end: row.end,
        start: row.start,
        text: [row.text, row.trainer].filter(Boolean).join(" · "),
        title: `${blockPrefix}${row.text}`,
      }));

    return [...blocks, ...plan.lessons.filter((lesson) => lesson.date === date)].some(({ start }) => isSoon(start))
      ? [{ blocks, camp, plan, registrations }]
      : [];
  });

  if (camps.length === 0) {
    return null;
  }

  const users = readStoredAdminUsersSync();
  const looked = camps.map((item) => ({ ...item, ofAccount: registrationsAtCamp(item.registrations, getCampGuests(item.camp.id)).ofAccount }));

  // The same registrations as in the timetable they see (camp-plan-db.ts).
  return (username: string) => {
    const key = normalizeUsername(username);
    const user = users.find((item) => !item.deleted && normalizeUsername(item.username) === key);
    // The organizer registers other people too.
    const isManager = can.manageCamps({ permissions: user?.permissions ?? getPermissions(username, users), role: user?.role });

    return looked.flatMap(({ blocks, camp, ofAccount, plan, registrations }) => {
      const ids = ofAccount(username);
      const own = registrations.filter(
        (item) => ids.includes(item.id) || (!isManager && item.username !== undefined && normalizeUsername(item.username) === key),
      );

      return campReminders(camp, plan, own, blocks, date).filter(({ start }) => isSoon(start));
    });
  };
}
