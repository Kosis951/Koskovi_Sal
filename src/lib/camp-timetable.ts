import { trainerDays, type CampPlan } from "@/lib/camp-plan";
import { sortedDays, type Camp, type CampRegistration } from "@/lib/camps";

// The whole timetable of a camp, as everybody sees it once it is published.

export type TimetableRow = {
  end: string;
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

export function campTimetable(camp: Camp, people: CampRegistration[], plan: CampPlan): CampTimetable {
  const days = sortedDays(camp);
  const byTrainer = camp.trainers.map((trainer) => ({ days: trainerDays(camp, people, plan, trainer.id), name: trainer.name }));

  return {
    camp: { from: days[0]?.date ?? "", id: camp.id, place: camp.place, title: camp.title, to: days.at(-1)?.date ?? "" },
    days: days.flatMap(({ date }) => {
      const there = byTrainer.flatMap(({ days: own, name }) => {
        const day = own.find((item) => item.dateKey === date);

        return day ? [{ name, rows: day.rows }] : [];
      });
      const rows: Array<Omit<TimetableRow, "trainer"> & { trainers: string[] }> = [];

      for (const { name, rows: own } of there) {
        for (const { end = "", kind, start = "", text } of own) {
          if (kind === "note") {
            continue;
          }

          // A seminar or a break of more trainers is one.
          const same = kind === "lesson" ? undefined : rows.find((row) => row.kind === kind && row.start === start && row.end === end && row.text === text);

          if (same) {
            same.trainers.push(name);
          } else {
            rows.push({ end, kind, start, text, trainers: [name] });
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

const fold = (value: string) => value.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase().trim();

// The lessons of a dancer or a trainer. A couple is there by the surnames, so
// "Jan Novák" looks for the surname when there is no such full name. (The same
// in the apps: CampTimetable.swift, CampTimetable.kt, camps.js.)
export function searchTimetable({ days }: Pick<CampTimetable, "days">, query: string) {
  const words = fold(query).split(/\s+/).filter(Boolean);

  if (words.length === 0) {
    return days;
  }

  for (const wanted of [words, words.slice(-1), words.slice(0, 1)]) {
    const found = days
      .map((day) => ({
        ...day,
        rows: day.rows.filter((row) => {
          const text = fold(`${row.text} ${row.trainer}`);

          return row.kind === "lesson" && wanted.every((word) => text.includes(word));
        }),
      }))
      .filter((day) => day.rows.length > 0);

    if (found.length > 0) {
      return found;
    }
  }

  return [];
}
