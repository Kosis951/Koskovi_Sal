import { slotKey, trainerDays, type CampPlan } from "@/lib/camp-plan";
import { sortedDays, type Camp, type CampRegistration } from "@/lib/camps";

// The whole timetable of a camp, as everybody sees it once it is published.

export type TimetableRow = {
  end: string;
  // A lesson of the person who looks at it.
  isMine?: boolean;
  kind: "break" | "group" | "lesson";
  start: string;
  text: string;
  // Empty: for everybody.
  trainer: string;
};

export type CampTimetable = {
  camp: { from: string; id: string; place: string; title: string; to: string };
  days: Array<{ dateKey: string; rows: TimetableRow[] }>;
};

// What the person sees: before the camp starts the names of the others are not
// there (camp-plan-db.ts), so there is nobody to look for; the note says why.
export type SeenTimetable = CampTimetable & { isMasked: boolean; note: string };

// mine: the registrations of the person who looks at it.
export function campTimetable(camp: Camp, people: CampRegistration[], plan: CampPlan, mine: ReadonlySet<number>): CampTimetable {
  const days = sortedDays(camp);
  const byTrainer = camp.trainers.map((trainer) => ({ days: trainerDays(camp, people, plan, trainer.id), id: trainer.id, name: trainer.name }));
  const own = new Set(plan.lessons.filter((lesson) => mine.has(lesson.registrationId)).map(slotKey));

  return {
    camp: { from: days[0]?.date ?? "", id: camp.id, place: camp.place, title: camp.title, to: days.at(-1)?.date ?? "" },
    days: days.flatMap(({ date }) => {
      const there = byTrainer.flatMap(({ days: taught, id, name }) => {
        const day = taught.find((item) => item.dateKey === date);

        return day ? [{ id, name, rows: day.rows }] : [];
      });
      const rows: Array<Omit<TimetableRow, "trainer"> & { trainers: string[] }> = [];

      for (const { id, name, rows: taught } of there) {
        for (const { end = "", kind, start = "", text } of taught) {
          if (kind === "note" || kind === "free") {
            continue;
          }

          // A seminar or a break of more trainers is one.
          const same = kind === "lesson" ? undefined : rows.find((row) => row.kind === kind && row.start === start && row.end === end && row.text === text);

          if (same) {
            same.trainers.push(name);
          } else {
            const isMine = kind === "lesson" && own.has(slotKey({ date, start, trainerId: id }));

            rows.push({ end, ...(isMine ? { isMine } : {}), kind, start, text, trainers: [name] });
          }
        }
      }

      return rows.length > 0
        ? [
            {
              dateKey: date,
              rows: rows
                .sort((left, right) => left.start.localeCompare(right.start))
                .map(({ trainers, ...row }) => ({
                  ...row,
                  trainer: row.kind !== "lesson" && trainers.length === there.length ? "" : trainers.join(", "),
                })),
            },
          ]
        : [];
    }),
  };
}

// Before the camp starts, without the names of the others: a time is there once,
// however many lessons are in it; the trainer only at the person's own lesson.
export function oneLessonPerTime(days: CampTimetable["days"]): CampTimetable["days"] {
  return days.map((day) => {
    const lessons = day.rows.filter((row) => row.kind === "lesson").sort((left, right) => Number(right.isMine ?? false) - Number(left.isMine ?? false));
    const first = (row: TimetableRow) => lessons.find((other) => other.start === row.start && other.end === row.end);

    return {
      ...day,
      rows: day.rows.flatMap((row) =>
        row.kind !== "lesson" || row.isMine ? [row] : first(row) === row ? [{ ...row, text: "Lekce", trainer: "" }] : [],
      ),
    };
  });
}

// Also in the pictures of the days (camp-sheet.ts).
export const fold = (value: string) => value.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase().trim();

// The words of the query to look for in the lessons (folded texts); null:
// nobody like that. A couple is there by the surnames, so "Jan Novák" looks
// for the surname when there is no such full name. (The same in the apps:
// CampTimetable.swift, CampTimetable.kt.)
function findWords(lessons: string[], query: string) {
  const words = fold(query).split(/\s+/).filter(Boolean);

  return (
    (words.length > 0 ? [words, words.slice(-1), words.slice(0, 1)] : []).find((wanted) =>
      lessons.some((text) => wanted.every((word) => text.includes(word))),
    ) ?? null
  );
}

// Only the person's own lessons.
export function ownLessons({ days }: Pick<CampTimetable, "days">) {
  return days.map((day) => ({ ...day, rows: day.rows.filter((row) => row.isMine) })).filter((day) => day.rows.length > 0);
}

const rowText = (row: TimetableRow) => fold(`${row.text} ${row.trainer}`);

// The lessons of a dancer or a trainer.
export function searchTimetable({ days }: Pick<CampTimetable, "days">, query: string) {
  const lessons = days.map((day) => ({ ...day, rows: day.rows.filter((row) => row.kind === "lesson") }));
  const words = findWords(lessons.flatMap((day) => day.rows.map(rowText)), query);

  return words
    ? lessons
        .map((day) => ({ ...day, rows: day.rows.filter((row) => words.every((word) => rowText(row).includes(word))) }))
        .filter((day) => day.rows.length > 0)
    : [];
}
