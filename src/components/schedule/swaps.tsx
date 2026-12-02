"use client";

import { ArrowLeftRight, Check, X } from "lucide-react";
import { useState } from "react";
import { buttonPrimary, buttonSecondary, noticeTone } from "@/components/ui/styles";
import type { ScheduleLesson } from "@/components/schedule/schedule-view";
import { addDaysToKey, type ScheduleDay } from "@/lib/public-schedule";
import type { ScheduleSwap } from "@/lib/schedule-swaps-db";

const shortDay = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", weekday: "short", timeZone: "UTC" });
const dayText = (key: string) => shortDay.format(new Date(`${key}T12:00:00Z`));

// The last day two lessons can be swapped (as schedule-swaps-db.ts).
export function swapUntil(a: string, b: string) {
  return addDaysToKey(a < b ? a : b, -1);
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
  onSent,
  todayKey,
}: {
  days: ScheduleDay[];
  lesson: ScheduleLesson;
  mineKeys: Set<string>;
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
              todayKey <= swapUntil(lesson.date, day.dateKey as string),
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
        <label className="field-label">
          Prohodit s
          <select className="field-input mt-1" onChange={(event) => setChoice(event.target.value)} value={choice}>
            <option value="">vyber lekci</option>
            {options.map((option) => (
              <option key={`${option.date}|${option.start}`} value={`${option.date}|${option.start}`}>
                {dayText(option.date)} {option.start} – {option.text}
              </option>
            ))}
          </select>
        </label>
      )}
      {error ? <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${noticeTone.error}`}>{error}</p> : null}
      <button className={`${buttonPrimary} h-11`} disabled={!choice || isSending} onClick={() => void send()} type="button">
        <ArrowLeftRight size={16} />
        {isSending ? "Odesílám…" : "Požádat o prohození"}
      </button>
    </div>
  );
}
