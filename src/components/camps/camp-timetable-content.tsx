"use client";

import { Download, Search, X } from "lucide-react";
import { useState } from "react";
import { TimetableSheets } from "@/components/camps/timetable-sheets";
import { buttonSecondary, chipClass, eyebrow, noticeTone } from "@/components/ui/styles";
import type { DaySheet } from "@/lib/camp-sheet";
import { downloadPdf } from "@/lib/camp-sheet-files";
import { ownLessons, searchTimetable, type CampTimetable, type SeenTimetable } from "@/lib/camp-timetable";
import { formatCampDay, plural } from "@/lib/camps";

// The timetable of a camp as it is in the PDF, with the person's own lessons
// listed above it. Before the camp starts the names of the others are not
// there; then people can look for anybody. Also on the camps' site (apiBase:
// the web, tokens: the registrations sent from this browser).
export function CampTimetableContent({
  apiBase = "",
  sheets,
  timetable,
  today,
  tokens = [],
}: {
  apiBase?: string;
  sheets: DaySheet[];
  timetable: SeenTimetable;
  today: string;
  tokens?: string[];
}) {
  const [query, setQuery] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const keys = timetable.days.map((day) => day.dateKey);
  const [choice, setChoice] = useState(() => keys.find((key) => key >= today) ?? "all");
  // The search goes through every day.
  const found = query.trim() ? searchTimetable(timetable, query) : [];
  const count = found.reduce((sum, day) => sum + day.rows.length, 0);
  const own = ownLessons(timetable);
  const { camp } = timetable;
  const shown = sheets.filter((sheet) =>
    count > 0 ? found.some((day) => day.dateKey === sheet.date) : choice === "all" || sheet.date === choice,
  );

  async function savePdf() {
    setIsSaving(true);
    setError("");

    try {
      // With the font inside.
      const response = await fetch(`${apiBase}/api/soustredeni/${camp.id}/program?list=print&prihlasky=${tokens.join(",")}`, {
        cache: "no-store",
        credentials: "include",
      });
      const data = (await response.json().catch(() => ({}))) as { message?: string; sheets?: DaySheet[] };

      if (!response.ok || !data.sheets) {
        throw new Error(data.message);
      }

      await downloadPdf(data.sheets, `${camp.title} rozpis`);
    } catch {
      setError("PDF se nepodařilo vytvořit, zkus to za chvíli.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className={eyebrow}>Rozpis soustředění</p>
          <h1 className="mt-1 text-2xl font-black sm:text-3xl">{camp.title}</h1>
          <p className="mt-1 text-sm text-ink-muted">
            {[camp.from === camp.to ? formatCampDay(camp.from) : `${formatCampDay(camp.from)} – ${formatCampDay(camp.to)}`, camp.place]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <button className={buttonSecondary} disabled={isSaving} onClick={() => void savePdf()} type="button">
          <Download size={16} />
          {isSaving ? "Připravuju…" : "Stáhnout PDF"}
        </button>
      </div>
      {error ? <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${noticeTone.error}`}>{error}</p> : null}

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

      {query.trim() ? (
        <p aria-live="polite" className="text-sm text-ink-muted">
          {count > 0
            ? `Nalezeno: ${count} ${plural(count, "lekce", "lekce", "lekcí")}`
            : "Nikoho takového v rozpisu není. Zkus jen příjmení."}
        </p>
      ) : null}
      {count > 0 ? <LessonList days={found} /> : null}
      {!query.trim() && own.length > 0 ? (
        <section className="grid gap-2">
          <h2 className="text-lg font-black">Tvoje lekce</h2>
          <LessonList days={own} />
        </section>
      ) : null}
      {count === 0 && keys.length > 1 ? (
        <div className="flex flex-wrap gap-2">
          {[...keys, "all"].map((key) => (
            <button aria-pressed={choice === key} className={chipClass(choice === key)} key={key} onClick={() => setChoice(key)} type="button">
              {key === "all" ? "Všechny dny" : key === today ? "Dnes" : formatCampDay(key)}
            </button>
          ))}
        </div>
      ) : null}

      <TimetableSheets query={query} sheets={shown} />
    </>
  );
}

function LessonList({ days }: { days: CampTimetable["days"] }) {
  return (
    <div className="grid gap-4 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-3">
      {days.map((day) => (
        <div key={day.dateKey}>
          <h3 className="font-black first-letter:uppercase">{formatCampDay(day.dateKey)}</h3>
          <ul className="mt-1.5 grid gap-1.5">
            {day.rows.map((row) => (
              <li className="flex gap-3 text-sm" key={`${row.start}${row.trainer}${row.text}`}>
                <span className="w-24 shrink-0 font-bold tabular-nums">
                  {row.start}–{row.end}
                </span>
                <span className="min-w-0">
                  <span className="block font-semibold">{row.text}</span>
                  <span className="block text-xs text-ink-muted">{row.trainer}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
