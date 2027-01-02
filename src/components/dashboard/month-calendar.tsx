"use client";

import type { CSSProperties } from "react";
import {
  minutesToTime,
  type CalendarDay,
  type CalendarItem,
} from "@/components/dashboard/calendar-events";
import type { PersonalItem } from "@/lib/personal-calendar";

// The viewer's own things by day (use-personal-calendar.ts).
export type MineByDay = ReadonlyMap<string, PersonalItem[]>;

const weekdayLabels = ["Po", "Út", "St", "Čt", "Pá", "So", "Ne"];
const maxChips = 4;

export const itemDotClass: Record<CalendarItem["kind"], string> = {
  busy: "bg-busy-line",
  cancelled: "border border-line-strong bg-transparent",
  cleanup: "bg-cleanup-line",
  closed: "bg-line-strong",
  event: "bg-event-line",
  training: "bg-training-line",
};

const chipClass: Record<CalendarItem["kind"], string> = {
  busy: "bg-busy text-busy-ink",
  cancelled: "text-ink-soft line-through",
  cleanup: "bg-cleanup text-cleanup-ink",
  closed: "pattern-closed text-ink-muted",
  event: "bg-event text-event-ink",
  training: "bg-training text-training-ink",
};

// Classic month grid. `days` must start on a Monday and cover whole weeks.
export function MonthCalendar({
  days,
  mine,
  monthKey,
  onSelectDate,
  selectedDate,
  todayKey,
}: {
  days: CalendarDay[];
  mine: MineByDay;
  monthKey: string;
  onSelectDate: (dateKey: string) => void;
  selectedDate: string;
  todayKey: string;
}) {
  return (
    <div>
      <div className="grid grid-cols-7 border-b border-line pb-1.5 text-center text-xs font-semibold uppercase text-ink-muted">
        {weekdayLabels.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
      <div
        className="grid grid-cols-7 xl:auto-rows-[var(--month-row)]"
        // On computers (side panel next to the calendar) the weeks share the
        // window height (what remains after the header, status bar and
        // toolbar), so the whole month fits without scrolling; very short
        // windows fall back to a minimum.
        style={
          {
            "--month-row": `max(4.5rem, calc((100svh - 22rem) / ${Math.ceil(days.length / 7)}))`,
          } as CSSProperties
        }
      >
        {days.map((day) => {
          const isOtherMonth = !day.dateKey.startsWith(monthKey);
          const isSelected = day.dateKey === selectedDate;
          const isToday = day.dateKey === todayKey;
          const items = day.items
            .filter((item) => item.kind !== "cleanup")
            .sort((left, right) => left.start - right.start);
          const own = mine.get(day.dateKey) ?? [];
          const shownOwn = own.slice(0, 2);
          const itemLimit = maxChips - shownOwn.length;

          return (
            <button
              className={`relative flex min-h-16 flex-col items-stretch gap-1 overflow-hidden border-b border-r border-line p-1 text-left transition sm:min-h-28 sm:p-1.5 lg:min-h-0 [&:nth-child(7n+1)]:border-l ${
                isSelected
                  ? "bg-brand-soft ring-2 ring-inset ring-brand"
                  : "hover:bg-subtle"
              } ${isOtherMonth ? "opacity-45" : ""} ${
                day.openStart === null ? "pattern-closed" : ""
              }`}
              key={day.dateKey}
              onClick={() => onSelectDate(day.dateKey)}
              type="button"
            >
              <span
                className={`flex h-6 w-6 items-center justify-center self-center rounded-full text-xs font-semibold sm:self-start ${
                  isToday ? "bg-brand text-on-brand" : "text-ink"
                }`}
              >
                {day.date.getDate()}
              </span>
              <span className="flex flex-wrap justify-center gap-0.5 sm:hidden">
                {own.length > 0 ? <span className="h-1.5 w-1.5 rounded-full bg-accent" /> : null}
                {items.slice(0, own.length > 0 ? 3 : 4).map((item) => (
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${itemDotClass[item.kind]}`}
                    key={item.id}
                  />
                ))}
              </span>
              <span className="hidden flex-col gap-0.5 sm:flex">
                {shownOwn.map((item) => (
                  <span
                    className="truncate rounded bg-accent px-1 py-0.5 text-[11px] font-semibold leading-tight text-white xl:px-1.5 xl:text-xs"
                    key={item.id}
                    title={item.title}
                  >
                    {item.start ? `${item.start} ` : ""}
                    {item.title}
                  </span>
                ))}
                {items.slice(0, itemLimit).map((item) => (
                  // The time range is never shortened; only the title gives way.
                  <span
                    className={`flex min-w-0 items-baseline gap-1 rounded px-1 py-0.5 text-[11px] leading-tight xl:px-1.5 xl:text-xs ${chipClass[item.kind]}`}
                    key={item.id}
                    title={`${item.title} ${minutesToTime(item.start)}–${minutesToTime(item.end)}`}
                  >
                    <span className="shrink-0 whitespace-nowrap font-semibold tabular-nums">
                      {minutesToTime(item.start)}–{minutesToTime(item.end)}
                    </span>
                    <span className="min-w-0 truncate">{item.title}</span>
                  </span>
                ))}
                {items.length + own.length > itemLimit + shownOwn.length ? (
                  <span className="px-1 text-[11px] text-ink-muted">
                    +{Math.max(0, items.length - itemLimit) + own.length - shownOwn.length} další
                  </span>
                ) : null}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Week strip for phones: pick a day, see its agenda below.
export function DayStrip({
  days,
  mine,
  onSelectDate,
  selectedDate,
  todayKey,
}: {
  days: CalendarDay[];
  mine: MineByDay;
  onSelectDate: (dateKey: string) => void;
  selectedDate: string;
  todayKey: string;
}) {
  const weekdayFormatter = new Intl.DateTimeFormat("cs-CZ", { weekday: "short" });

  return (
    <div className="grid grid-cols-7 gap-1">
      {days.map((day) => {
        const isSelected = day.dateKey === selectedDate;
        const items = day.items.filter((item) => item.kind !== "cleanup");

        return (
          <button
            className={`flex flex-col items-center gap-1 rounded-lg py-2 transition ${
              isSelected ? "bg-brand text-on-brand" : "text-ink hover:bg-subtle"
            }`}
            key={day.dateKey}
            onClick={() => onSelectDate(day.dateKey)}
            type="button"
          >
            <span
              className={`text-[11px] font-semibold uppercase ${
                isSelected ? "text-on-brand/80" : "text-ink-muted"
              }`}
            >
              {weekdayFormatter.format(day.date)}
            </span>
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold ${
                day.dateKey === todayKey && !isSelected ? "ring-2 ring-brand" : ""
              }`}
            >
              {day.date.getDate()}
            </span>
            <span className="flex h-1.5 gap-0.5">
              {mine.has(day.dateKey) ? <span className={`h-1.5 w-1.5 rounded-full ${isSelected ? "bg-on-brand" : "bg-accent"}`} /> : null}
              {items.slice(0, 3).map((item) => (
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isSelected ? "bg-on-brand/80" : itemDotClass[item.kind]
                  }`}
                  key={item.id}
                />
              ))}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function CalendarLegend({ hasMine }: { hasMine: boolean }) {
  const entries: Array<{ className: string; label: string }> = [
    ...(hasMine ? [{ className: "border-accent bg-accent", label: "Moje" }] : []),
    { className: "border-training-line bg-training", label: "Trénink" },
    { className: "border-event-line bg-event", label: "Akce" },
    { className: "border-busy-line bg-busy", label: "Obsazeno" },
    { className: "pattern-cleanup border-cleanup-line", label: "Čeká na úklid" },
    { className: "border-dashed border-line-strong", label: "Zrušeno" },
    { className: "pattern-closed border-line-strong", label: "Zavřeno" },
    { className: "border-cleanup-line bg-cleanup", label: "Odchod ze sálu" },
  ];

  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-ink-muted">
      {entries.map((entry) => (
        <span className="inline-flex items-center gap-1.5" key={entry.label}>
          <span className={`h-3 w-3 rounded-sm border ${entry.className}`} />
          {entry.label}
        </span>
      ))}
    </div>
  );
}
