"use client";

import { Check, X } from "lucide-react";
import { useState } from "react";
import type { PersonalCalendar } from "@/components/dashboard/use-personal-calendar";

// Under a training in the day's list: Přijdu / Nepřijdu and how many come.
// Trainers and managers also see who.
export function TrainingAttendance({ bookingId, calendar, hasEnded }: { bookingId: string; calendar: PersonalCalendar; hasEnded: boolean }) {
  const [error, setError] = useState("");
  const [isSending, setIsSending] = useState(false);
  const { attendance } = calendar;

  if (!attendance) {
    return null;
  }

  const item = attendance.items[bookingId] ?? { coming: 0, mine: null, notComing: 0 };

  async function answer(coming: boolean) {
    setIsSending(true);
    setError((await calendar.answer(bookingId, item.mine === coming ? null : coming)) ?? "");
    setIsSending(false);
  }

  const button = (coming: boolean) => {
    const isOn = item.mine === coming;

    return (
      <button
        aria-pressed={isOn}
        className={`inline-flex h-8 items-center gap-1 rounded-full border px-3 text-xs font-semibold transition disabled:opacity-60 ${
          isOn
            ? coming
              ? "border-free-line bg-free text-free-ink"
              : "border-busy-line bg-busy text-busy-ink"
            : "border-line-strong bg-surface text-ink-muted hover:border-accent hover:text-ink"
        }`}
        disabled={isSending}
        onClick={() => void answer(coming)}
        title={isOn ? "Klepnutím odpověď zrušíš" : undefined}
        type="button"
      >
        {coming ? <Check size={13} /> : <X size={13} />}
        {coming ? "Přijdu" : "Nepřijdu"}
      </button>
    );
  };

  return (
    <div className="mt-1.5 grid gap-1">
      <div className="flex flex-wrap items-center gap-1.5">
        {attendance.canAnswer && !hasEnded ? (
          <>
            {button(true)}
            {button(false)}
          </>
        ) : null}
        {item.coming + item.notComing > 0 ? (
          <span className="text-xs text-ink-muted">
            {hasEnded ? "přišlo" : "přijde"} {item.coming}
            {item.notComing > 0 ? `, ne ${item.notComing}` : ""}
          </span>
        ) : null}
      </div>
      {item.names && item.coming + item.notComing > 0 ? (
        <details className="text-xs text-ink-muted">
          <summary className="cursor-pointer font-semibold">Kdo přijde</summary>
          <p className="mt-1">
            <span className="font-semibold text-ink">Přijde:</span> {item.names.coming.join(", ") || "nikdo"}
          </p>
          {item.names.notComing.length > 0 ? (
            <p>
              <span className="font-semibold text-ink">Nepřijde:</span> {item.names.notComing.join(", ")}
            </p>
          ) : null}
        </details>
      ) : null}
      {error ? <p className="text-xs font-semibold text-busy-ink">{error}</p> : null}
    </div>
  );
}
