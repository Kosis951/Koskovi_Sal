import { lessonsText, timesText } from "@/lib/announcements";
import type { LessonInterest } from "@/lib/announcements-db";
import { isNamed } from "@/lib/my-lessons";
import { minutesUntil, parseSchedule, setLessonText } from "@/lib/public-schedule";

type Slot = { date: string; end: string; start: string };

// Who is interested in lessons (an announcement's "Mám zájem") → names in the
// schedule's free times. When there are not enough, everybody gets one lesson
// before anybody gets another (first come, first served). One's lessons are
// spread over the days; those on the same day follow each other if they can.
// Lessons they already have in the text count. When somebody said when they can
// come, everybody gets only the times that suit them (fillByTimes).
export function fillInterest(body: string, people: LessonInterest["people"], todayKey: string, nowTime: string) {
  const days = parseSchedule(body, todayKey);
  const texts = days.flatMap((day) => day.rows.filter((row) => row.kind === "lesson").map((row) => row.text));
  const free = new Map<string, Slot[]>();

  for (const day of days) {
    for (const row of day.rows) {
      if (day.dateKey && row.kind === "free" && row.start && row.end && minutesUntil(day.dateKey, row.start, todayKey, nowTime) > 0) {
        free.set(day.dateKey, [...(free.get(day.dateKey) ?? []), { date: day.dateKey, end: row.end, start: row.start }]);
      }
    }
  }

  for (const slots of free.values()) {
    slots.sort((left, right) => left.start.localeCompare(right.start));
  }

  const wanted = people.map((person) => ({
    ...person,
    // Lessons by day.
    days: new Map<string, number>(),
    given: 0,
    missing: Math.max(0, person.lessons - texts.filter((text) => person.names.some((name) => isNamed(text, name))).length),
  }));

  if (wanted.some((person) => person.times.length > 0)) {
    return fillByTimes(body, wanted, [...free.values()].flat(), todayKey);
  }

  const left = new Map([...free].map(([date, slots]) => [date, slots.length]));
  let remaining = [...left.values()].reduce((sum, count) => sum + count, 0);

  // How many everybody gets…
  while (remaining > 0 && wanted.some((person) => person.missing > 0)) {
    for (const person of wanted) {
      if (person.missing > 0 && remaining > 0) {
        person.missing -= 1;
        person.given += 1;
        remaining -= 1;
      }
    }
  }

  // …and on which days, who has the most first (so that it can be spread).
  for (const person of [...wanted].sort((a, b) => b.given - a.given)) {
    for (let index = 0; index < person.given; index += 1) {
      const [date] = [...left.keys()]
        .filter((key) => left.get(key)! > 0)
        .sort((a, b) => (person.days.get(a) ?? 0) - (person.days.get(b) ?? 0) || left.get(b)! - left.get(a)! || a.localeCompare(b));

      left.set(date, left.get(date)! - 1);
      person.days.set(date, (person.days.get(date) ?? 0) + 1);
    }
  }

  let next = body;

  for (const [date, slots] of free) {
    const today = wanted.filter((person) => person.days.has(date)).sort((a, b) => b.days.get(date)! - a.days.get(date)!);

    for (const person of today) {
      const count = person.days.get(date)!;
      const isRun = (from: number) =>
        from + count <= slots.length && slots.slice(from + 1, from + count).every((slot, index) => slot.start === slots[from + index].end);
      const run = slots.findIndex((_, index) => isRun(index));

      for (const slot of slots.splice(Math.max(run, 0), count)) {
        next = setLessonText(next, todayKey, slot, person.names.join(" / "));
      }
    }
  }

  return {
    added: wanted.reduce((sum, person) => sum + person.given, 0),
    body: next,
    hasFree: free.size > 0,
    missing: missingOf(wanted),
    people: wanted.filter((person) => person.given > 0).length,
  };
}

type Wanted = { given: number; missing: number; names: string[]; times: string[] };

const missingOf = (wanted: Wanted[]) =>
  wanted
    .filter((person) => person.missing > 0)
    .map((person) => ({ lessons: person.missing, name: person.names.join(" / "), times: person.times }));

const partOf = (slot: Slot) => `${slot.date}:${slot.start < "12:00" ? "am" : "pm"}`;

// Round by round, so everybody gets one lesson before anybody gets another.
// Who finds their times taken may move somebody who can also come at another.
function fillByTimes(body: string, wanted: Wanted[], slots: Slot[], todayKey: string) {
  const owner = new Map<Slot, Wanted>();

  // The days they have the least on first, then next to what they have there.
  const suitable = (person: Wanted) => {
    const own = slots.filter((slot) => owner.get(slot) === person);
    const cost = (slot: Slot) => {
      const sameDay = own.filter((item) => item.date === slot.date);
      const isNext = sameDay.some((item) => item.end === slot.start || item.start === slot.end);

      return sameDay.length * 2 - (isNext ? 1 : 0);
    };

    return slots
      .filter((slot) => owner.get(slot) !== person && (person.times.length === 0 || person.times.includes(partOf(slot))))
      .map((slot) => ({ cost: cost(slot), slot }))
      .sort((a, b) => a.cost - b.cost || a.slot.date.localeCompare(b.slot.date) || a.slot.start.localeCompare(b.slot.start))
      .map((item) => item.slot);
  };

  function give(person: Wanted, tried: Set<Slot>): boolean {
    const options = suitable(person).filter((slot) => !tried.has(slot));
    const open = options.find((slot) => !owner.has(slot));

    if (open) {
      owner.set(open, person);
      return true;
    }

    for (const slot of options) {
      if (tried.has(slot)) {
        continue;
      }

      tried.add(slot);

      if (give(owner.get(slot)!, tried)) {
        owner.set(slot, person);
        return true;
      }
    }

    return false;
  }

  let waiting = wanted.filter((person) => person.missing > 0);

  while (waiting.length > 0) {
    waiting = waiting.filter((person) => {
      if (!give(person, new Set())) {
        return false;
      }

      person.missing -= 1;
      person.given += 1;

      return person.missing > 0;
    });
  }

  let next = body;

  for (const [slot, person] of owner) {
    next = setLessonText(next, todayKey, slot, person.names.join(" / "));
  }

  return {
    added: owner.size,
    body: next,
    hasFree: slots.length > 0,
    missing: missingOf(wanted),
    people: wanted.filter((person) => person.given > 0).length,
  };
}

const missingText = (missing: ReturnType<typeof missingOf>) =>
  missing
    .map((item) => `${item.name} (${[lessonsText(item.lessons), item.times.length > 0 ? `může ${timesText(item.times)}` : ""].filter(Boolean).join(", ")})`)
    .join(", ");

export function interestMessage(result: ReturnType<typeof fillInterest>) {
  if (result.added === 0) {
    return result.missing.length === 0
      ? "Všichni zájemci už v rozpisu svoje lekce mají."
      : result.hasFree
        ? `Volné časy se nikomu nehodí: ${missingText(result.missing)}.`
        : "V rozpisu není žádný volný čas. Nejdřív je vypiš tlačítkem pro volné časy.";
  }

  return [
    `Doplněno: ${lessonsText(result.added)}. Zkontroluj rozpis a ulož ho.`,
    result.missing.length > 0
      ? `Nevešlo se: ${missingText(result.missing)}. Vypiš další volné časy a doplň zájemce znovu.`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}
