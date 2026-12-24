"use client";

import { Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BackToInfo } from "@/components/camps/back-to-info";
import { AppHeader, type HeaderSession } from "@/components/ui/app-header";
import { chipClass, eyebrow, pageContainer } from "@/components/ui/styles";
import { logoutAdmin } from "@/lib/admin-auth-client";
import { searchTimetable, type CampTimetable } from "@/lib/camp-timetable";
import { formatCampDay, plural } from "@/lib/camps";

const rowStyle = {
  break: "bg-subtle text-ink-muted italic",
  group: "bg-event text-event-ink font-bold",
  lesson: "",
};

// The whole timetable of a camp; people find themselves by the name.
export function CampTimetablePage({
  initialSession,
  timetable,
  today,
}: {
  initialSession: HeaderSession;
  timetable: CampTimetable;
  today: string;
}) {
  const router = useRouter();
  const [session, setSession] = useState(initialSession);
  const [query, setQuery] = useState("");
  const keys = timetable.days.map((day) => day.dateKey);
  const [choice, setChoice] = useState(() => keys.find((key) => key >= today) ?? "all");
  const isSearching = query.trim() !== "";
  const found = searchTimetable(timetable, query);
  // The search goes through every day.
  const days = isSearching ? found : found.filter((day) => choice === "all" || day.dateKey === choice);
  const count = found.reduce((sum, day) => sum + day.rows.filter((row) => row.kind === "lesson").length, 0);
  const { camp } = timetable;

  // Kept open on a phone: coming back to it shows the changes since.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") {
        router.refresh();
      }
    };

    document.addEventListener("visibilitychange", refresh);

    return () => document.removeEventListener("visibilitychange", refresh);
  }, [router]);

  async function logout() {
    await logoutAdmin();
    setSession(null);
  }

  return (
    <div className="min-h-screen bg-page text-ink">
      <AppHeader activeTab="info" onLogout={logout} session={session} />

      <main className={`${pageContainer} py-5 lg:py-8`}>
        <div className="mx-auto grid max-w-4xl grid-cols-1 gap-5">
          <BackToInfo />
          <div>
            <p className={eyebrow}>Rozpis soustředění</p>
            <h1 className="mt-1 text-2xl font-black sm:text-3xl">{camp.title}</h1>
            <p className="mt-1 text-sm text-ink-muted">
              {[camp.from === camp.to ? formatCampDay(camp.from) : `${formatCampDay(camp.from)} – ${formatCampDay(camp.to)}`, camp.place]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>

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

          {isSearching ? (
            <p aria-live="polite" className="text-sm text-ink-muted">
              {count > 0
                ? `Nalezeno: ${count} ${plural(count, "lekce", "lekce", "lekcí")}`
                : "Nikoho takového v rozpisu není. Zkus jen příjmení."}
            </p>
          ) : keys.length > 1 ? (
            <div className="flex flex-wrap gap-2">
              {[...keys, "all"].map((key) => (
                <button aria-pressed={choice === key} className={chipClass(choice === key)} key={key} onClick={() => setChoice(key)} type="button">
                  {key === "all" ? "Všechny dny" : key === today ? "Dnes" : formatCampDay(key)}
                </button>
              ))}
            </div>
          ) : null}

          {days.map((day) => (
            <section className="rounded-xl border border-line bg-surface p-4" key={day.dateKey}>
              <h2 className="text-lg font-black first-letter:uppercase">{formatCampDay(day.dateKey)}</h2>
              <div className="mt-2 divide-y divide-line">
                {[...new Set(day.rows.map((row) => row.start))].map((start) => (
                  <div className="flex gap-3 py-2" key={start}>
                    <span className="w-12 shrink-0 pt-1.5 text-sm font-bold tabular-nums">{start}</span>
                    <ul className="grid min-w-0 flex-1 gap-1 sm:grid-cols-2 lg:grid-cols-3">
                      {day.rows
                        .filter((row) => row.start === start)
                        .map((row) => (
                          <li
                            className={`rounded-lg px-2.5 py-1.5 text-sm ${rowStyle[row.kind]} ${row.trainer ? "" : "sm:col-span-2 lg:col-span-3"}`}
                            key={`${row.trainer}${row.text}`}
                          >
                            <span className="block font-semibold">{row.text}</span>
                            <span className="block text-xs text-ink-muted">
                              {row.trainer ? `${row.trainer} · ` : ""}do {row.end}
                            </span>
                          </li>
                        ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
