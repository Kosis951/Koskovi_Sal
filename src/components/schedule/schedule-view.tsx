"use client";

import { Coffee, Plus, Users, UtensilsCrossed, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useNow } from "@/components/dashboard/use-now";
import { hiddenName, lessonKey, placeKey, rowLabel, type ScheduleDay, type ScheduleRow } from "@/lib/public-schedule";

export type ScheduleLesson = { date: string; end: string; lessonName: string; start: string };

const dayFormatter = new Intl.DateTimeFormat("cs-CZ", {
  day: "numeric",
  month: "numeric",
  weekday: "long",
});
const chipWeekday = new Intl.DateTimeFormat("cs-CZ", { weekday: "short" });
const chipDate = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric" });

function toMinutes(time: string) {
  const [hours, minutes] = time.split(":").map(Number);

  return hours * 60 + minutes;
}

function toDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

// The schedule as one table per day. Today's card is marked, and the row
// that is on right now gets "Teď". With `onRequest`, lessons still ahead (that
// `canRequest` allows) get a cross for asking to cancel or move them;
// `pendingKeys` (lessonKey) are the ones already asked about. With `onSignUp`
// the free times still ahead can be taken; `mineKeys` (placeKey) are the
// viewer's own lessons and `heldKeys` the free times offered to somebody waiting.
export function ScheduleView({
  canRequest,
  days,
  heldKeys,
  mineKeys,
  onRequest,
  onSignUp,
  pendingKeys,
}: {
  canRequest?: (lesson: ScheduleLesson) => boolean;
  days: ScheduleDay[];
  heldKeys?: ReadonlySet<string>;
  mineKeys?: ReadonlySet<string>;
  onRequest?: (lesson: ScheduleLesson) => void;
  onSignUp?: (lesson: ScheduleLesson) => void;
  pendingKeys?: Set<string>;
}) {
  const now = useNow();
  const todayKey = now ? toDateKey(now) : "";
  const nowMinutes = now ? now.getHours() * 60 + now.getMinutes() : -1;
  // One day at a time (no scrolling through all of them): today, or the
  // next day of the schedule; "all" shows every day.
  const [picked, setPicked] = useState<string | null>(null);
  const keys = days.map((day) => day.dateKey ?? "");
  const canPick = days.length > 1 && keys.every(Boolean);
  const nextDay = keys.find((key) => key >= todayKey);
  const shown = !canPick
    ? "all"
    : picked && (picked === "all" || keys.includes(picked))
      ? picked
      : now
        ? (nextDay ?? "all")
        : keys[0];
  const visible = shown === "all" ? days : days.filter((day) => day.dateKey === shown);

  return (
    <div className="grid gap-3">
      {canPick ? (
        <div aria-label="Den rozpisu" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="tablist">
          {days.map((day) => {
            const key = day.dateKey as string;
            const date = new Date(`${key}T12:00:00`);
            const isOn = shown === key;

            return (
              <button
                aria-selected={isOn}
                className={`flex shrink-0 flex-col items-center rounded-xl border px-3 py-1.5 text-center transition ${
                  isOn
                    ? "border-accent bg-accent text-white"
                    : "border-line-strong bg-surface text-ink hover:border-accent"
                } ${todayKey && key < todayKey && !isOn ? "opacity-60" : ""}`}
                key={key}
                onClick={() => setPicked(key)}
                role="tab"
                type="button"
              >
                <span className={`text-[11px] font-semibold uppercase ${isOn ? "text-white/85" : "text-ink-muted"}`}>
                  {key === todayKey ? "Dnes" : chipWeekday.format(date)}
                </span>
                <span className="text-sm font-black tabular-nums">{chipDate.format(date)}</span>
              </button>
            );
          })}
          <button
            aria-selected={shown === "all"}
            className={`shrink-0 rounded-xl border px-3.5 text-sm font-semibold transition ${
              shown === "all"
                ? "border-accent bg-accent text-white"
                : "border-line-strong bg-surface text-ink-muted hover:border-accent hover:text-ink"
            }`}
            onClick={() => setPicked("all")}
            role="tab"
            type="button"
          >
            Všechny dny
          </button>
        </div>
      ) : null}
    <div className={`grid grid-cols-1 items-start gap-4 ${visible.length > 2 ? "md:grid-cols-2 xl:grid-cols-3" : visible.length > 1 ? "md:grid-cols-2" : ""}`}>
      {visible.map((day, index) => {
        const isToday = Boolean(day.dateKey) && day.dateKey === todayKey;
        const isPastDay = Boolean(day.dateKey && todayKey && day.dateKey < todayKey);

        return (
          <section
            className={`overflow-hidden rounded-xl border bg-surface ${isToday ? "border-accent" : "border-line"}`}
            key={day.dateKey ?? `day-${index}`}
          >
            <div className="flex items-center justify-between gap-3 border-b border-line bg-subtle px-4 py-3">
              <h2 className="text-lg font-black first-letter:uppercase">
                {day.dateKey ? dayFormatter.format(new Date(`${day.dateKey}T12:00:00`)) : "Rozpis"}
              </h2>
              {isToday ? (
                <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-semibold text-white">Dnes</span>
              ) : null}
            </div>
            <table className="w-full border-collapse text-sm">
              <thead className="sr-only">
                <tr>
                  <th scope="col">Čas</th>
                  <th scope="col">Lekce</th>
                  {onRequest || onSignUp ? <th scope="col">Zápis nebo žádost</th> : null}
                </tr>
              </thead>
              <tbody>
                {day.rows.map((row, rowIndex) => {
                  const isPast =
                    isPastDay || (isToday && row.end !== undefined && toMinutes(row.end) <= nowMinutes);
                  const place =
                    day.dateKey && row.start && row.end
                      ? { date: day.dateKey, end: row.end, lessonName: row.text, start: row.start }
                      : null;
                  const lesson = row.kind === "lesson" && row.text && row.text !== hiddenName ? place : null;
                  const free = row.kind === "free" ? place : null;

                  return (
                    <Row
                      action={
                        !onRequest && !onSignUp ? undefined : isPast || !now ? null : free ? (
                          heldKeys?.has(placeKey(free)) ? (
                            <span className="whitespace-nowrap rounded-full bg-cleanup px-2 py-0.5 text-[11px] font-semibold text-cleanup-ink">
                              čeká na náhradníka
                            </span>
                          ) : onSignUp && (!isToday || toMinutes(free.start) > nowMinutes) ? (
                            <button
                              aria-label={`Zapsat se ${free.start}–${free.end}`}
                              className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-full bg-accent px-3 text-xs font-semibold text-white transition hover:bg-accent-hover"
                              onClick={() => onSignUp(free)}
                              type="button"
                            >
                              <Plus size={14} />
                              Zapsat se
                            </button>
                          ) : null
                        ) : !lesson || !onRequest ? null : pendingKeys?.has(lessonKey(lesson)) ? (
                          <span className="whitespace-nowrap rounded-full bg-cleanup px-2 py-0.5 text-[11px] font-semibold text-cleanup-ink">
                            žádost odeslána
                          </span>
                        ) : canRequest && !canRequest(lesson) ? null : (
                          <button
                            aria-label={`Zrušit nebo přesunout lekci ${lesson.start}–${lesson.end} ${lesson.lessonName}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-ink-soft transition hover:bg-busy hover:text-busy-ink"
                            onClick={() => onRequest(lesson)}
                            title="Zrušit nebo přesunout lekci"
                            type="button"
                          >
                            <X size={16} />
                          </button>
                        )
                      }
                      isNow={
                        isToday &&
                        row.start !== undefined &&
                        row.end !== undefined &&
                        toMinutes(row.start) <= nowMinutes &&
                        nowMinutes < toMinutes(row.end)
                      }
                      isMine={Boolean(place && mineKeys?.has(placeKey(place)))}
                      isPast={isPast}
                      key={`${row.start ?? "note"}-${rowIndex}`}
                      row={row}
                    />
                  );
                })}
              </tbody>
            </table>
          </section>
        );
      })}
    </div>
    </div>
  );
}

function Row({
  action,
  isMine,
  isNow,
  isPast,
  row,
}: {
  // The request cell: undefined = no such column, null = an empty cell.
  action?: ReactNode;
  isMine: boolean;
  isNow: boolean;
  isPast: boolean;
  row: ScheduleRow;
}) {
  if (row.kind === "note") {
    return (
      <tr className="border-t border-line first:border-t-0">
        <td className="px-4 py-2 text-ink-muted" colSpan={action === undefined ? 2 : 3}>
          {row.text}
        </td>
      </tr>
    );
  }

  const tone =
    row.kind === "break"
      ? "bg-subtle text-ink-muted"
      : row.kind === "group"
        ? "bg-training text-training-ink"
        : row.kind === "free"
          ? "bg-free text-free-ink"
          : row.text === hiddenName
            ? "text-ink-soft"
            : "text-ink";

  return (
    <tr
      aria-current={isNow ? "time" : undefined}
      className={`border-t border-line first:border-t-0 ${tone} ${isPast && !isNow ? "opacity-55" : ""} ${
        isNow || isMine ? "shadow-[inset_4px_0_0_var(--k-accent)]" : ""
      }`}
    >
      <td className="w-[7.5rem] whitespace-nowrap py-2.5 pl-4 pr-2 align-top font-semibold tabular-nums text-ink-muted">
        {row.start}–{row.end}
      </td>
      <td className="py-2.5 pl-2 pr-4 align-top">
        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
          {row.kind === "break" ? (
            /ob[eě]d/i.test(row.text) ? (
              <UtensilsCrossed aria-hidden="true" className="shrink-0" size={14} />
            ) : (
              <Coffee aria-hidden="true" className="shrink-0" size={14} />
            )
          ) : null}
          {row.kind === "group" ? <Users aria-hidden="true" className="shrink-0" size={15} /> : null}
          <span className={row.kind === "break" ? "italic" : "font-semibold"}>{rowLabel(row) || "–"}</span>
          {isMine ? (
            <span className="rounded-full bg-event px-2 py-px text-[11px] font-semibold text-event-ink">Ty</span>
          ) : null}
          {isNow ? (
            <span className="rounded-full bg-accent px-2 py-px text-[11px] font-semibold not-italic text-white">Teď</span>
          ) : null}
        </span>
      </td>
      {action === undefined ? null : <td className="w-px py-1 pr-2 text-right align-middle">{action}</td>}
    </tr>
  );
}
