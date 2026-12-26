"use client";

import { Search, X } from "lucide-react";
import { useState } from "react";
import { chipClass, eyebrow, noticeTone } from "@/components/ui/styles";
import { ownLessons, searchTimetable, type CampTimetable, type SeenTimetable } from "@/lib/camp-timetable";
import { formatCampDay, plural } from "@/lib/camps";

const rowStyle = {
  break: "bg-subtle text-ink-muted italic",
  group: "bg-event text-event-ink",
  lesson: "",
};

// The timetable of a camp in one column, with the person's own lessons also
// listed above it. Before the camp starts the names of the others are not
// there; then people can look for anybody. Also on the camps' site.
export function CampTimetableContent({ timetable, today }: { timetable: SeenTimetable; today: string }) {
  const [query, setQuery] = useState("");
  const keys = timetable.days.map((day) => day.dateKey);
  const [choice, setChoice] = useState(() => keys.find((key) => key >= today) ?? "all");
  const isSearching = query.trim() !== "";
  // The search goes through every day.
  const found = isSearching ? searchTimetable(timetable, query) : [];
  const count = found.reduce((sum, day) => sum + day.rows.length, 0);
  const own = isSearching ? [] : ownLessons(timetable);
  const days = isSearching ? found : timetable.days.filter((day) => choice === "all" || day.dateKey === choice);
  const { camp } = timetable;

  return (
    <>
      <div>
        <p className={eyebrow}>Rozpis soustředění</p>
        <h1 className="mt-1 text-2xl font-black sm:text-3xl">{camp.title}</h1>
        <p className="mt-1 text-sm text-ink-muted">
          {[camp.from === camp.to ? formatCampDay(camp.from) : `${formatCampDay(camp.from)} – ${formatCampDay(camp.to)}`, camp.place]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>

      {timetable.note ? <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${noticeTone.info}`}>{timetable.note}</p> : null}

      {timetable.isMasked ? null : (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" size={16} />
          <input
            aria-label="Najdi svoje jméno"
            className="field-input"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Najdi svoje jméno nebo trenéra"
            style={{ paddingLeft: "2.25rem", paddingRight: "2.75rem" }}
            type="text"
            value={query}
          />
          {query ? (
            <button
              aria-label="Smazat hledání"
              className="absolute right-1 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-ink-muted transition hover:bg-subtle"
              onClick={() => setQuery("")}
              type="button"
            >
              <X size={16} />
            </button>
          ) : null}
        </div>
      )}

      {isSearching ? (
        <p aria-live="polite" className="text-sm text-ink-muted">
          {count > 0
            ? `Nalezeno: ${count} ${plural(count, "lekce", "lekce", "lekcí")}`
            : "Nikoho takového v rozpisu není. Zkus jen příjmení."}
        </p>
      ) : null}
      {own.length > 0 ? (
        <section className="grid gap-2">
          <h2 className="text-lg font-black">Tvoje lekce</h2>
          <OwnLessons days={own} />
        </section>
      ) : null}
      {!isSearching && keys.length > 1 ? (
        <div className="flex flex-wrap gap-2">
          {[...keys, "all"].map((key) => (
            <button aria-pressed={choice === key} className={chipClass(choice === key)} key={key} onClick={() => setChoice(key)} type="button">
              {key === "all" ? "Všechny dny" : key === today ? "Dnes" : formatCampDay(key)}
            </button>
          ))}
        </div>
      ) : null}

      {days.map((day) => (
        <DayList day={day} key={day.dateKey} />
      ))}
    </>
  );
}

const timeOf = (row: { end: string; start: string }) => `${row.start}–${row.end}`;

// One time under another; more lessons at the same time are there under each other.
function DayList({ day }: { day: CampTimetable["days"][number] }) {
  return (
    <section className="rounded-xl border border-line bg-surface p-4">
      <h2 className="text-lg font-black first-letter:uppercase">{formatCampDay(day.dateKey)}</h2>
      <div className="mt-2 divide-y divide-line">
        {[...new Set(day.rows.map(timeOf))].map((time) => (
          <div className="flex gap-3 py-1.5" key={time}>
            <span className="w-24 shrink-0 py-1.5 text-sm font-bold tabular-nums">{time}</span>
            <ul className="grid min-w-0 flex-1 gap-1">
              {day.rows
                .filter((row) => timeOf(row) === time)
                .map((row) => (
                  <li
                    className={`rounded-lg px-2.5 py-1.5 text-sm ${row.isMine ? "bg-accent text-white" : rowStyle[row.kind]}`}
                    key={`${row.trainer}${row.text}`}
                  >
                    <span className="font-semibold">{row.text}</span>
                    {row.trainer ? <span className={row.isMine ? "" : "text-ink-muted"}> · {row.trainer}</span> : null}
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function OwnLessons({ days }: { days: CampTimetable["days"] }) {
  return (
    <div className="grid gap-4 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2">
      {days.map((day) => (
        <div key={day.dateKey}>
          <h3 className="font-black first-letter:uppercase">{formatCampDay(day.dateKey)}</h3>
          <ul className="mt-1.5 grid gap-1.5">
            {day.rows.map((row) => (
              <li className="flex gap-3 text-sm" key={`${row.start}${row.trainer}${row.text}`}>
                <span className="w-24 shrink-0 font-bold tabular-nums">{timeOf(row)}</span>
                <span className="min-w-0">
                  <span className="font-semibold">{row.text}</span>
                  <span className="text-ink-muted"> · {row.trainer}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
