import { lessonsText } from "@/lib/announcements";
import type { LessonInterest } from "@/lib/announcements-db";
import { isNamed } from "@/lib/my-lessons";
import { minutesUntil, parseSchedule, setLessonText } from "@/lib/public-schedule";

type Slot = { date: string; end: string; start: string };

// Who is interested in lessons (an announcement's "Mám zájem") → names in the
// schedule's free times. When there are not enough, everybody gets one lesson
// before anybody gets another (first come, first served). One's lessons are
// spread over the days; those on the same day follow each other if they can.
// Lessons they already have in the text count.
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
    missing: wanted.filter((person) => person.missing > 0).map((person) => ({ lessons: person.missing, name: person.names.join(" / ") })),
    people: wanted.filter((person) => person.given > 0).length,
  };
}

export function interestMessage(result: ReturnType<typeof fillInterest>) {
  return [
    `Doplněno: ${lessonsText(result.added)}. Zkontroluj rozpis a ulož ho.`,
    result.missing.length > 0
      ? `Nevešlo se: ${result.missing.map((item) => `${item.name} (${lessonsText(item.lessons)})`).join(", ")}. Vypiš další volné časy a doplň zájemce znovu.`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}
