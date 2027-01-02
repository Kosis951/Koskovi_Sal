import { AlarmClock, Bell, CalendarClock, CalendarPlus, ChevronDown, ExternalLink, Gavel, Globe, Medal, Star, Trophy } from "lucide-react";
import { CalendarGoing } from "@/components/info/calendar-going";
import { CstsLink } from "@/components/info/csts-link";
import { FollowCouples } from "@/components/info/follow-couples";
import { SendToTrainer } from "@/components/info/send-to-trainer";
import { UnwatchCouple } from "@/components/info/unwatch-couple";
import { WatchCouple } from "@/components/info/watch-couple";
import { enteredText } from "@/lib/competition-text";
import type { ClosingEvent, CompetitionTone, WeekendCompetitions, WeekendEvent } from "@/lib/csts";
import type { InternationalEvent } from "@/lib/wdsf";

const dayFormat = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", timeZone: "Europe/Prague", weekday: "short" });
const timeFormat = new Intl.DateTimeFormat("cs-CZ", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Prague" });

const deadlineFormat = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", timeZone: "Europe/Prague" });

function formatDay(key: string) {
  return dayFormat.format(new Date(`${key}T12:00:00Z`));
}

function formatDates(event: Pick<WeekendEvent, "dateFrom" | "dateTo">) {
  return event.dateFrom === event.dateTo ? formatDay(event.dateFrom) : `${formatDay(event.dateFrom)} – ${formatDay(event.dateTo)}`;
}

const toneClass: Record<CompetitionTone, string> = {
  advanced: "border-training-line bg-training text-training-ink",
  excused: "border-line bg-subtle text-ink-soft",
  final: "border-free-line bg-free text-free-ink",
  medal: "border-cleanup-line bg-cleanup text-cleanup-ink",
  out: "border-line-strong bg-subtle text-ink-muted",
  waiting: "border-line-strong bg-surface text-ink-muted",
};

// Info → "Soutěže" (/info/souteze): the club's couples at this weekend's ČSTS competitions,
// each category with the club's people and, once it has finished, everybody's
// placing (opens on a tap).
export function CompetitionsSection({ data }: { data: WeekendCompetitions }) {
  const upcoming = data.upcoming ?? [];
  const judging = data.judging ?? [];
  const international = data.international ?? [];
  const favouriteIds = (data.favourites ?? []).map((favourite) => favourite.id);

  return (
    <section className="grid gap-2.5">
      {data.canFollow ? <CstsLink me={data.me ?? null} /> : null}
      <ClosingCard closing={data.closing ?? []} />
      {(data.favourites ?? []).length > 0 ? (
        <div className="grid gap-1.5 rounded-xl border border-line bg-surface p-3.5">
          <p className="flex items-center gap-2 font-semibold text-ink">
            <Star className="text-accent" fill="currentColor" size={16} /> Oblíbené páry
          </p>
          {(data.favourites ?? []).map((favourite) => (
            <div className="flex items-center justify-between gap-2" key={favourite.id}>
              <p className="min-w-0 text-sm">
                <span className="font-semibold text-ink">{favourite.names}</span>
                <span className="text-ink-muted">
                  {favourite.club ? ` · ${favourite.club}` : ""}
                  {favourite.next ? ` · ${favourite.next.title}, ${formatDay(favourite.next.date)}` : " · teď nikam přihlášení"}
                </span>
              </p>
              <UnwatchCouple id={favourite.id} names={favourite.names} />
            </div>
          ))}
        </div>
      ) : null}
      {data.canWatch ? <WatchCouple /> : null}
      {judging.length > 0 ? (
        <>
          <h2 className="mt-1 text-lg font-black">Porotuješ</h2>
          {judging.map((item) => (
            <a
              className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3.5 transition hover:bg-subtle"
              href={item.link}
              key={item.id}
              rel="noreferrer"
              target="_blank"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-subtle text-accent">
                <Gavel size={18} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-ink">{item.title}</span>
                <span className="block text-sm text-ink-muted">{[item.city, formatDay(item.date)].filter(Boolean).join(" · ")}</span>
                <span className="block text-xs font-semibold text-accent">{item.roles.join(", ")}</span>
              </span>
              <ExternalLink className="shrink-0 text-ink-soft" size={16} />
            </a>
          ))}
        </>
      ) : null}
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
              <span className="block font-semibold text-ink">
                {event.title}
                {event.mine ? (
                  <span className="ml-2 rounded-full bg-free px-2 py-0.5 align-middle text-[11px] font-bold text-free-ink">Můj pár</span>
                ) : null}
              </span>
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
          {event.mine &&
          data.me?.trainers &&
          event.categories.some(
            (category) =>
              category.status === "done" && category.entries.some((entry) => data.me?.competitorIds.includes(entry.id)),
          ) ? (
            <div className="border-t border-line px-3.5 py-3">
              <SendToTrainer eventId={event.id} trainers={data.me.trainers} />
            </div>
          ) : null}
          {event.couples.length > 0 ? (
            <details className="group border-t border-line">
              <summary className="flex cursor-pointer list-none items-center gap-2 px-3.5 py-2.5 text-sm font-semibold text-ink-muted">
                <Bell className={event.following.length > 0 ? "text-accent" : ""} size={15} />
                <span className="flex-1">
                  {event.following.length > 0
                    ? `Upozornění na výsledky: ${event.following.length} z ${event.couples.length}`
                    : `Upozornění na výsledky: ${enteredText(event.couples)}`}
                </span>
                <ChevronDown className="text-ink-soft transition group-open:rotate-180" size={16} />
              </summary>
              <ul className="divide-y divide-line border-t border-line">
                <FollowCouples canFollow={data.canFollow} event={event} favourites={favouriteIds} />
              </ul>
            </details>
          ) : null}
          {data.canFollow ? (
            <div className="border-t border-line px-3.5 py-2.5">
              <CalendarGoing event={event} key={`${event.going?.mine}-${event.going?.people.length}`} />
            </div>
          ) : null}
        </article>
      ))}
      {upcoming.length > 0 ? (
        <>
          <h2 className="mt-2 text-lg font-black">Další soutěže</h2>
          {upcoming.map((event) => (
            <UpcomingCard canFollow={data.canFollow} event={event} favourites={favouriteIds} key={event.id} />
          ))}
        </>
      ) : null}

      {international.length > 0 ? (
        <>
          <h2 className="mt-2 text-lg font-black">Zahraniční soutěže (WDSF)</h2>
          {international.map((event) => (
            <InternationalCard event={event} key={event.id} />
          ))}
        </>
      ) : null}

      {data.events.length === 0 && upcoming.length === 0 && international.length === 0 ? (
        <p className="rounded-xl border border-line bg-surface px-5 py-8 text-center text-sm text-ink-muted">
          Na příštích 6 týdnů není nikdo z klubu přihlášený na žádnou soutěž.
        </p>
      ) : null}

      {data.calendarUrl ? (
        <a
          className="inline-flex items-center gap-2 justify-self-start text-sm font-semibold text-accent"
          href={data.calendarUrl.replace(/^https:\/\//, "webcal://")}
        >
          <CalendarPlus size={16} /> Moje soutěže do kalendáře (odběr)
        </a>
      ) : null}

      <p className="text-xs text-ink-soft">
        Hvězdička u páru ho přidá do oblíbených: upozornění na jeho výsledky a konec přihlášek ze všech soutěží.
        Výsledky z webu ČSTS, obvykle pár minut po skončení kategorie. Upozornění na výsledky vybraných párů zapneš
        zvonečkem u páru (přijdou do aplikace v telefonu), na všechny páry z klubu v nastavení upozornění. Zahraniční
        soutěže a výsledky z webu WDSF (worlddancesport.org), páry najdeme podle jmen ze startovek ČSTS.
      </p>
    </section>
  );
}

// Where the entries close within a week, for a couple linked by its IDT.
function ClosingCard({ closing }: { closing: ClosingEvent[] }) {
  if (closing.length === 0) {
    return null;
  }

  return (
    <div className="rounded-xl border border-cleanup-line bg-surface">
      <p className="flex items-center gap-2 px-3.5 pt-3.5 font-semibold text-ink">
        <AlarmClock className="text-accent" size={17} /> Blíží se konec přihlášek
      </p>
      <ul className="divide-y divide-line">
        {closing.map((event) => {
          const deadline = new Date(event.deadline);

          return (
            <li key={event.id}>
              <a
                className="flex items-center gap-3 rounded-xl px-3.5 py-3 transition hover:bg-subtle"
                href={event.link}
                rel="noreferrer"
                target="_blank"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-ink">{event.title}</span>
                  <span className="block text-sm text-ink-muted">{[event.city, formatDates(event)].filter(Boolean).join(" · ")}</span>
                  {event.categories.length > 0 ? (
                    <span className="block text-xs text-ink-muted">
                      {event.entered ? "Přihlášeno" : "Tvoje kategorie"}: {event.categories.join(", ")}
                    </span>
                  ) : null}
                  <span
                    className={`mt-1.5 inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                      event.entered ? toneClass.final : toneClass.medal
                    }`}
                  >
                    {event.entered
                      ? "máš přihlášku"
                      : `přihlášky do ${dayFormat.format(deadline)} ${timeFormat.format(deadline)}`}
                  </span>
                </span>
                <ExternalLink className="shrink-0 text-ink-soft" size={16} />
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// A later competition: tap to see who of the club is entered.
function UpcomingCard({ canFollow, event, favourites }: { canFollow: boolean; event: WeekendEvent; favourites: number[] }) {
  const deadline = event.deadline ? new Date(event.deadline) : null;

  return (
    <details className="group rounded-xl border border-line bg-surface">
      <summary className="flex cursor-pointer list-none items-center gap-3 p-3.5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-subtle text-accent">
          <CalendarClock size={19} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-ink">
                {event.title}
                {event.mine ? (
                  <span className="ml-2 rounded-full bg-free px-2 py-0.5 align-middle text-[11px] font-bold text-free-ink">Můj pár</span>
                ) : null}
              </span>
          <span className="block text-sm text-ink-muted">{[event.city, formatDates(event)].filter(Boolean).join(" · ")}</span>
          <span className="block text-xs font-semibold text-ink-muted">
            {enteredText(event.couples)}
            {deadline ? ` · přihlášky do ${deadlineFormat.format(deadline)}` : ""}
            {event.following.length > 0 ? " · " : ""}
          </span>
          {event.following.length > 0 ? (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-accent">
              <Bell size={12} /> upozornění
            </span>
          ) : null}
        </span>
        <ChevronDown className="shrink-0 text-ink-soft transition group-open:rotate-180" size={18} />
      </summary>
      <ul className="divide-y divide-line border-t border-line">
        <FollowCouples canFollow={canFollow} event={event} favourites={favourites} />
        {canFollow ? (
          <li className="px-3.5 py-2.5">
            <CalendarGoing event={event} key={`${event.going?.mine}-${event.going?.people.length}`} />
          </li>
        ) : null}
        <li className="px-3.5 py-2.5">
          <a className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent" href={event.link} rel="noreferrer" target="_blank">
            Seznam přihlášených na webu ČSTS <ExternalLink size={14} />
          </a>
        </li>
      </ul>
    </details>
  );
}

// An international competition with the club's couples: their categories,
// the rank once danced (from worlddancesport.org).
function InternationalCard({ event }: { event: InternationalEvent }) {
  return (
    <article className="rounded-xl border border-line bg-surface">
      <header className="flex items-center gap-3 border-b border-line p-3.5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-subtle text-accent">
          <Globe size={19} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-ink">{event.title}</span>
          <span className="block text-sm text-ink-muted">{[event.city, formatDates(event)].filter(Boolean).join(" · ")}</span>
        </span>
        <a
          aria-label={`${event.title} na webu WDSF`}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full text-ink-muted transition hover:bg-subtle hover:text-ink"
          href={event.link}
          rel="noreferrer"
          target="_blank"
        >
          <ExternalLink size={16} />
        </a>
      </header>
      <ul className="divide-y divide-line">
        {event.couples.map((couple) => (
          <li className="grid gap-1.5 px-3.5 py-3" key={couple.id}>
            <a className="text-sm font-semibold text-ink hover:underline" href={couple.link} rel="noreferrer" target="_blank">
              {couple.names}
            </a>
            {couple.categories.map((category) => (
              <a
                className="flex items-center justify-between gap-3 text-sm"
                href={category.link}
                key={`${category.date}${category.label}${category.link}`}
                rel="noreferrer"
                target="_blank"
              >
                <span className="text-ink-muted">
                  {category.label} · {formatDay(category.date)}
                </span>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                    toneClass[internationalTone(category.rank)]
                  }`}
                >
                  {internationalTone(category.rank) === "medal" ? <Medal size={12} /> : null}
                  {category.rank === null ? "přihlášení" : category.rank === "–" ? "bez umístění" : `${category.rank} místo`}
                </span>
              </a>
            ))}
          </li>
        ))}
      </ul>
    </article>
  );
}

function internationalTone(rank: string | null): CompetitionTone {
  const place = Number.parseInt(rank ?? "", 10);

  return rank === null ? "waiting" : Number.isNaN(place) ? "out" : place <= 3 ? "medal" : place <= 6 ? "final" : "advanced";
}
