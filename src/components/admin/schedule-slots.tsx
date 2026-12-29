"use client";

import { CalendarPlus } from "lucide-react";
import { useState } from "react";
import { buttonSecondary, noticeTone } from "@/components/ui/styles";
import { addDaysToKey, addSlots, formatDayKey } from "@/lib/public-schedule";

// When the trainer teaches → free times written into the schedule's text, day
// by day.
export function ScheduleSlots({ body, onChange, todayKey }: { body: string; onChange: (body: string) => void; todayKey: string }) {
  const [date, setDate] = useState("");
  const [from, setFrom] = useState("10:00");
  const [to, setTo] = useState("18:00");
  const [minutes, setMinutes] = useState("45");
  const [hasPause, setHasPause] = useState(true);
  const [pauseFrom, setPauseFrom] = useState("13:00");
  const [pauseTo, setPauseTo] = useState("14:00");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const length = Number(minutes);
  const isReady = Boolean(date && from && to && from < to && length >= 10 && length <= 240);

  function add() {
    const result = addSlots(body, { date, from, minutes: length, to, ...(hasPause ? { pauseFrom, pauseTo } : {}) }, todayKey);

    if (result.added === 0) {
      setNotice({ ok: false, text: "Do toho času se žádná další lekce nevejde." });
      return;
    }

    onChange(result.body);
    setNotice({ ok: true, text: `${formatDayKey(date)}: volných časů přidáno ${result.added}. Můžeš přidat další den, pak rozpis ulož.` });
    // The next day, usually with the same hours.
    setDate(addDaysToKey(date, 1));
  }

  return (
    <fieldset className="grid gap-3 rounded-lg border border-line bg-subtle p-3">
      <legend className="sr-only">Vypsat volné časy</legend>
      <div>
        <p className="text-sm font-semibold text-ink">Vypsat volné časy</p>
        <p className="mt-0.5 text-xs text-ink-muted">Zadej, od kdy do kdy trenér ten den učí, a časy se rozepíšou do rozpisu.</p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1.5fr)_1fr_1fr]">
        <label className="field-label col-span-2 sm:col-span-1">
          Den
          <input className="field-input mt-1" min={todayKey} onChange={(event) => setDate(event.target.value)} type="date" value={date} />
        </label>
        <label className="field-label">
          Od
          <input className="field-input mt-1" onChange={(event) => setFrom(event.target.value)} type="time" value={from} />
        </label>
        <label className="field-label">
          Do
          <input className="field-input mt-1" onChange={(event) => setTo(event.target.value)} type="time" value={to} />
        </label>
      </div>
      <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-3">
        <label className="field-label col-span-2 sm:col-span-1">
          Délka lekce (min)
          <input
            className="field-input mt-1"
            inputMode="numeric"
            max={240}
            min={10}
            onChange={(event) => setMinutes(event.target.value)}
            step={5}
            type="number"
            value={minutes}
          />
        </label>
        {hasPause ? (
          <>
            <label className="field-label">
              Pauza od
              <input className="field-input mt-1" onChange={(event) => setPauseFrom(event.target.value)} type="time" value={pauseFrom} />
            </label>
            <label className="field-label">
              Pauza do
              <input className="field-input mt-1" onChange={(event) => setPauseTo(event.target.value)} type="time" value={pauseTo} />
            </label>
          </>
        ) : null}
      </div>
      <label className="flex items-center gap-2 text-sm text-ink">
        <input
          checked={hasPause}
          className="h-4 w-4 accent-[var(--k-brand)]"
          onChange={(event) => setHasPause(event.target.checked)}
          type="checkbox"
        />
        Pauza na oběd
      </label>
      {notice ? (
        <p className={`rounded-lg border px-3 py-2 text-xs font-semibold ${notice.ok ? noticeTone.success : noticeTone.warning}`} role="status">
          {notice.text}
        </p>
      ) : null}
      <button className={`${buttonSecondary} justify-self-start`} disabled={!isReady} onClick={add} type="button">
        <CalendarPlus size={16} />
        Přidat časy do rozpisu
      </button>
    </fieldset>
  );
}
