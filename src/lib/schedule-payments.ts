import { nameKey, parseSchedule } from "@/lib/public-schedule";
import type { PublicSchedule } from "@/lib/public-schedule-db";
import { getLessonPrice, getPaid } from "@/lib/schedule-payments-db";

// Who had how many lessons with a visiting trainer and how many are paid, from
// the schedule's text.
export type LessonPayments = {
  id: number;
  people: Array<{ key: string; lessons: number; name: string; paid: number; times: string[] }>;
  // One lesson, in whole crowns.
  price: number | null;
  title: string;
};

const pragueDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" });
const shortDay = (key: string) => `${Number(key.slice(8))}. ${Number(key.slice(5, 7))}.`;

export function lessonPayments(schedule: Pick<PublicSchedule, "body" | "id" | "title">): LessonPayments {
  const paid = getPaid(schedule.id);
  const people = new Map<string, LessonPayments["people"][number]>();

  for (const day of parseSchedule(schedule.body, pragueDate.format(new Date()))) {
    for (const row of day.rows) {
      if (row.kind !== "lesson" || !row.text) {
        continue;
      }

      const key = nameKey(row.text);
      const person = people.get(key) ?? { key, lessons: 0, name: row.text, paid: 0, times: [] };

      person.lessons += 1;
      person.times.push([day.dateKey && shortDay(day.dateKey), row.start].filter(Boolean).join(" "));
      people.set(key, person);
    }
  }

  return {
    id: schedule.id,
    people: [...people.values()]
      // A lesson cancelled after it was paid does not make more paid than there are.
      .map((person) => ({ ...person, paid: Math.min(paid.get(person.key) ?? 0, person.lessons) }))
      .sort((left, right) => left.name.localeCompare(right.name, "cs")),
    price: getLessonPrice(schedule.id),
    title: schedule.title,
  };
}

// A cell of the table: quoted, and never read as a formula.
function cell(value: number | string) {
  const text = String(value);

  return typeof value === "number" ? text : `"${(/^[=+\-@\t]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
}

// For Excel: semicolons, CRLF and a byte order mark (Czech letters).
export function paymentsCsv({ people, price }: LessonPayments) {
  const money = (count: number) => (price === null ? [] : [count * price]);
  const sum = (pick: (person: LessonPayments["people"][number]) => number) => people.reduce((total, person) => total + pick(person), 0);
  const rows: Array<Array<number | string>> = [
    ["Jméno", "Lekcí", "Zaplaceno lekcí", "Zbývá zaplatit lekcí", ...(price === null ? [] : ["Celkem Kč", "Zbývá Kč"]), "Termíny"],
    ...people.map((person) => [
      person.name,
      person.lessons,
      person.paid,
      person.lessons - person.paid,
      ...money(person.lessons),
      ...money(person.lessons - person.paid),
      person.times.join(", "),
    ]),
    [
      "Celkem",
      sum((person) => person.lessons),
      sum((person) => person.paid),
      sum((person) => person.lessons - person.paid),
      ...money(sum((person) => person.lessons)),
      ...money(sum((person) => person.lessons - person.paid)),
      "",
    ],
  ];

  return `\uFEFF${rows.map((row) => row.map(cell).join(";")).join("\r\n")}\r\n`;
}
