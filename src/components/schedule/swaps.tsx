"use client";

import { ArrowLeftRight, Check, X } from "lucide-react";
import { useState } from "react";
import { buttonPrimary, buttonSecondary, noticeTone } from "@/components/ui/styles";
import type { ScheduleLesson } from "@/components/schedule/schedule-view";
import { canStillMove, freeName, hiddenName, type ScheduleDay } from "@/lib/public-schedule";
import type { ScheduleSwap } from "@/lib/schedule-swaps-db";

const shortDay = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", weekday: "short", timeZone: "UTC" });
const dayText = (key: string) => shortDay.format(new Date(`${key}T12:00:00Z`));

export type LessonOption = { date: string; start: string; text: string };

export const optionKey = (option: LessonOption) => `${option.date}|${option.start}`;

// What the managers read in a move request picked from the schedule.
export function swapWishText(option: LessonOption) {
  const time = `${dayText(option.date)} ${option.start}`;

  return option.text === freeName
    ? `na volný čas ${time}`
    : option.text === hiddenName
      ? `prohodit s lekcí ${time}`
      : `prohodit s ${option.text} (${time})`.slice(0, 120);
}

// The schedule's lessons by day to pick one by a click: time and who has it.
export function LessonPicker({
  onPick,
  options,
  value,
}: {
  onPick: (option: LessonOption) => void;
  options: LessonOption[];
  value: string;
}) {
  const dates = [...new Set(options.map((option) => option.date))];

  return (
    <div className="grid max-h-80 gap-3 overflow-y-auto rounded-lg border border-line bg-subtle p-2">
      {dates.map((date) => (
        <div className="grid gap-1" key={date}>
          <p className="px-1 text-xs font-bold uppercase tracking-wide text-ink-soft">{dayText(date)}</p>
          {options
            .filter((option) => option.date === date)
            .map((option) => {
              const isOn = optionKey(option) === value;

              return (
                <button
                  aria-pressed={isOn}
                  className={`flex items-center gap-3 rounded-md border px-3 py-2 text-left text-sm transition ${
                    isOn ? "border-accent bg-accent text-white" : "border-line bg-surface text-ink hover:border-accent"
                  }`}
                  key={optionKey(option)}
                  onClick={() => onPick(option)}
                  type="button"
                >
                  <span className={`w-12 shrink-0 font-semibold tabular-nums ${isOn ? "" : "text-ink-muted"}`}>{option.start}</span>
                  <span className="font-semibold">{option.text}</span>
                </button>
              );
            })}
        </div>
      ))}
    </div>
  );
}

// Two lessons can be swapped until two hours before the earlier one (as
// schedule-swaps-db.ts).
export function canSwapAt(a: { date: string; start: string }, b: { date: string; start: string }, todayKey: string, nowTime: string) {
  return canStillMove(a.date, a.start, todayKey, nowTime) && canStillMove(b.date, b.start, todayKey, nowTime);
}

// The signed-in account's swaps: to confirm, waiting for others, done.
export function SwapsCard({ onChange, swaps }: { onChange: (swaps: ScheduleSwap[], message: string) => void; swaps: ScheduleSwap[] }) {
  const [error, setError] = useState("");

  if (swaps.length === 0) {
    return null;
  }

  async function answer(id: string, action: string) {
    const response = await fetch(`/api/rozpis/prohozeni/${id}`, {
      body: JSON.stringify({ action }),
      headers: { "Content-Type": "application/json" },
      method: "PATCH",
    });
    const data = (await response.json().catch(() => ({}))) as { message?: string; swaps?: ScheduleSwap[] };

    setError(response.ok ? "" : (data.message ?? "Nepovedlo se."));
    onChange(data.swaps ?? swaps, response.ok ? (data.message ?? "") : "");
  }

  return (
    <section className="grid gap-3 rounded-xl border border-accent bg-surface p-4 sm:p-5">
      <h2 className="flex items-center gap-2 text-lg font-black">
        <ArrowLeftRight className="text-accent" size={18} />
        Prohození lekcí
      </h2>
      {error ? <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${noticeTone.error}`}>{error}</p> : null}
      {swaps.map((swap) => (
        <div className="grid gap-2 rounded-lg border border-line p-3" key={swap.id}>
          <p className="text-sm">
            <strong>{swap.a.text}</strong> {dayText(swap.a.date)} {swap.a.start} ⇄ <strong>{swap.b.text}</strong> {dayText(swap.b.date)}{" "}
            {swap.b.start}
          </p>
          <p className="text-xs text-ink-muted">
            {swap.status === "done"
              ? "Hotovo, lekce jsou prohozené."
              : swap.status === "declined"
                ? "Neproběhlo, platí původní rozpis."
                : swap.status === "cancelled"
                  ? "Zrušeno."
                  : `Požádal/a ${swap.requesterName}. Potvrzení: ${swap.people.map((person) => `${person.name} ${person.isConfirmed ? "✓" : "čeká"}`).join(", ")}. Do potvrzení všemi platí původní rozpis.`}
          </p>
          {swap.status === "pending" ? (
            <div className="flex flex-wrap gap-2">
              {swap.canAnswer ? (
                <>
                  <button className={buttonPrimary} onClick={() => void answer(swap.id, "accept")} type="button">
                    <Check size={15} />
                    Potvrdit prohození
                  </button>
                  <button className={buttonSecondary} onClick={() => void answer(swap.id, "decline")} type="button">
                    <X size={15} />
                    Odmítnout
                  </button>
                </>
              ) : null}
              {swap.isRequester ? (
                <button className={buttonSecondary} onClick={() => void answer(swap.id, "cancel")} type="button">
                  Zrušit žádost
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ))}
    </section>
  );
}

// Choosing the other couple's lesson for the account's own one.
export function SwapForm({
  days,
  lesson,
  mineKeys,
  nowTime,
  onSent,
  todayKey,
}: {
  days: ScheduleDay[];
  lesson: ScheduleLesson;
  mineKeys: Set<string>;
  nowTime: string;
  onSent: (swaps: ScheduleSwap[] | undefined, message: string) => void;
  todayKey: string;
}) {
  const options = days.flatMap((day) =>
    day.dateKey
      ? day.rows
          .filter(
            (row) =>
              row.kind === "lesson" &&
              row.start &&
              !mineKeys.has(`${day.dateKey}|${row.start}`) &&
              canSwapAt(lesson, { date: day.dateKey as string, start: row.start }, todayKey, nowTime),
          )
          .map((row) => ({ date: day.dateKey as string, start: row.start as string, text: row.text }))
      : [],
  );
  const [choice, setChoice] = useState("");
  const [error, setError] = useState("");
  const [isSending, setIsSending] = useState(false);

  async function send() {
    const [date, start] = choice.split("|");
    setIsSending(true);

    try {
      const response = await fetch("/api/rozpis/prohozeni", {
        body: JSON.stringify({ aDate: lesson.date, aStart: lesson.start, bDate: date, bStart: start }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      });
      const data = (await response.json().catch(() => ({}))) as { message?: string; swaps?: ScheduleSwap[] };

      if (response.ok) {
        onSent(data.swaps, data.message ?? "Žádost je odeslaná.");
      } else {
        setError(data.message ?? "Žádost se nepodařilo odeslat.");
      }
    } finally {
      setIsSending(false);
    }
  }

  return (
    <div className="grid gap-3">
      <p className="text-sm text-ink-muted">
        Vyber lekci, se kterou se chceš prohodit. Potvrdit to musí všichni z obou párů, kdo mají účet v aplikaci. Do té doby platí
        původní rozpis. Kdo účet nemá, za toho to vyřídí organizátor.
      </p>
      {options.length === 0 ? (
        <p className="text-sm">Není s kým prohodit, prohodit jde nejpozději den před dřívější z obou lekcí.</p>
      ) : (
        <div className="field-label">
          Prohodit s
          <div className="mt-1">
            <LessonPicker onPick={(option) => setChoice(optionKey(option))} options={options} value={choice} />
          </div>
        </div>
      )}
      {error ? <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${noticeTone.error}`}>{error}</p> : null}
      <button className={`${buttonPrimary} h-11`} disabled={!choice || isSending} onClick={() => void send()} type="button">
        <ArrowLeftRight size={16} />
        {isSending ? "Odesílám…" : "Požádat o prohození"}
      </button>
    </div>
  );
}
