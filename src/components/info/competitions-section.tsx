import { CalendarClock, ChevronDown, ExternalLink, Medal, Trophy, Users } from "lucide-react";
import type { CompetitionTone, WeekendCompetitions, WeekendEvent } from "@/lib/csts";

const dayFormat = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", timeZone: "Europe/Prague", weekday: "short" });
const timeFormat = new Intl.DateTimeFormat("cs-CZ", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Prague" });

const deadlineFormat = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", timeZone: "Europe/Prague" });

function formatDay(key: string) {
  return dayFormat.format(new Date(`${key}T12:00:00Z`));
}

function formatDates(event: WeekendEvent) {
  return event.dateFrom === event.dateTo ? formatDay(event.dateFrom) : `${formatDay(event.dateFrom)} – ${formatDay(event.dateTo)}`;
}

// 1 pár, 2 páry, 5 párů (soloists count as one)
function couplesText(count: number) {
  return count === 1 ? "1 pár" : count < 5 ? `${count} páry` : `${count} párů`;
}

const toneClass: Record<CompetitionTone, string> = {
  advanced: "border-training-line bg-training text-training-ink",
  excused: "border-line bg-subtle text-ink-soft",
  final: "border-free-line bg-free text-free-ink",
  medal: "border-cleanup-line bg-cleanup text-cleanup-ink",
  out: "border-line-strong bg-subtle text-ink-muted",
  waiting: "border-line-strong bg-surface text-ink-muted",
};

// Info → "Soutěže": the club's couples at this weekend's ČSTS competitions,
// each category with the club's people and, once it has finished, everybody's
// placing (opens on a tap).
export function CompetitionsSection({ data }: { data: WeekendCompetitions }) {
  const upcoming = data.upcoming ?? [];

  if (data.events.length === 0 && upcoming.length === 0) {
    return null;
  }

  return (
    <section className="grid gap-2.5 scroll-mt-20" id="souteze">
      {data.events.length > 0 ? (
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-black">Soutěže tento víkend</h2>
        <span className="text-xs text-ink-soft">
          {formatDay(data.from)} – {formatDay(data.to)}
          {data.updatedAt ? ` · ČSTS ${timeFormat.format(new Date(data.updatedAt))}` : ""}
        </span>
      </div>
      ) : null}

      {data.events.map((event) => (
        <article className="rounded-xl border border-line bg-surface" key={event.id}>
          <header className="flex items-center gap-3 border-b border-line p-3.5">
            <span className="bg-brand-gradient flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white">
              <Trophy size={19} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-ink">{event.title}</span>
              <span className="block text-sm text-ink-muted">
                {[event.city, formatDates(event)]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
            <a
              aria-label={`${event.title} na webu ČSTS`}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-ink-muted transition hover:bg-subtle hover:text-ink"
              href={event.link}
              rel="noreferrer"
              target="_blank"
            >
              <ExternalLink size={16} />
            </a>
          </header>

          <ul className="divide-y divide-line">
            {event.categories.map((category) => (
              <li className="px-3.5 py-3" key={category.id}>
                <details className="group">
                  <summary className="flex cursor-pointer list-none flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <span className="font-semibold text-ink">{category.label}</span>
                    <span className="text-xs text-ink-soft">
                      {category.status === "done"
                        ? `${category.total} ${category.total < 5 ? "soutěžící" : "soutěžících"} · výsledky`
                        : category.status === "running"
                          ? "probíhá"
                          : category.status === "finished"
                            ? "dotančeno"
                          : category.checkInEnd
                            ? `${formatDay(category.date)}, prezence do ${category.checkInEnd}`
                            : formatDay(category.date)}
                    </span>
                  </summary>

                  <div className="mt-2 grid gap-1.5">
                    {category.entries.map((entry) => (
                      <div className="flex items-center justify-between gap-3" key={entry.id}>
                        <span className={`text-sm ${entry.excused ? "text-ink-soft line-through" : "text-ink"}`}>{entry.names}</span>
                        <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${toneClass[entry.tone]}`}>
                          {entry.tone === "medal" ? <Medal size={12} /> : null}
                          {entry.summary}
                        </span>
                      </div>
                    ))}
                  </div>

                  {category.results ? (
                    <div className="mt-3 hidden overflow-hidden rounded-lg border border-line group-open:block">
                      <table className="w-full text-sm">
                        <tbody>
                          {category.results.map((row) => (
                            <tr className={row.ours ? "bg-free text-free-ink" : "odd:bg-subtle/50"} key={row.id}>
                              <td className="w-14 px-2.5 py-1.5 align-top font-semibold tabular-nums">{row.rank}</td>
                              <td className="px-2.5 py-1.5">
                                <span className={`block ${row.ours ? "font-semibold" : ""}`}>{row.names}</span>
                                <span className={`block text-xs ${row.ours ? "" : "text-ink-soft"}`}>{row.club}</span>
                              </td>
                              <td className="px-2.5 py-1.5 text-right align-top text-xs">{row.final ? "finále" : row.lastRound.toLowerCase()}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : null}
                  {category.results ? (
                    <p className="mt-1.5 text-xs text-accent group-open:hidden">Klepni pro celé výsledky</p>
                  ) : null}
                </details>
              </li>
            ))}
          </ul>
        </article>
      ))}
      {upcoming.length > 0 ? (
        <>
          <h2 className="mt-2 text-lg font-black">Další soutěže</h2>
          {upcoming.map((event) => (
            <UpcomingCard event={event} key={event.id} />
          ))}
        </>
      ) : null}

      <p className="text-xs text-ink-soft">
        Výsledky z webu ČSTS, obvykle pár minut po skončení kategorie. Upozornění na ně zapneš v nastavení upozornění.
      </p>
    </section>
  );
}

// A later competition: tap to see who of the club is entered.
function UpcomingCard({ event }: { event: WeekendEvent }) {
  const deadline = event.deadline ? new Date(event.deadline) : null;

  return (
    <details className="group rounded-xl border border-line bg-surface">
      <summary className="flex cursor-pointer list-none items-center gap-3 p-3.5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-subtle text-accent">
          <CalendarClock size={19} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-ink">{event.title}</span>
          <span className="block text-sm text-ink-muted">{[event.city, formatDates(event)].filter(Boolean).join(" · ")}</span>
          <span className="block text-xs font-semibold text-ink-muted">
            {couplesText(event.couples.length)}
            {deadline ? ` · přihlášky do ${deadlineFormat.format(deadline)}` : ""}
          </span>
        </span>
        <ChevronDown className="shrink-0 text-ink-soft transition group-open:rotate-180" size={18} />
      </summary>
      <ul className="divide-y divide-line border-t border-line">
        {event.couples.map((couple) => (
          <li className="flex items-start gap-3 px-3.5 py-2.5" key={couple.id}>
            <Users className="mt-0.5 shrink-0 text-ink-soft" size={16} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-ink">{couple.names || "Bez jména"}</span>
              <span className="block text-xs text-ink-muted">{couple.categories.join(" · ")}</span>
            </span>
          </li>
        ))}
        <li className="px-3.5 py-2.5">
          <a className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent" href={event.link} rel="noreferrer" target="_blank">
            Seznam přihlášených na webu ČSTS <ExternalLink size={14} />
          </a>
        </li>
      </ul>
    </details>
  );
}
