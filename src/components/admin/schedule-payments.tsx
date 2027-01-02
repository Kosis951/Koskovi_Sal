"use client";

import { FileDown } from "lucide-react";
import { useEffect, useState } from "react";
import { buttonSecondary, noticeTone } from "@/components/ui/styles";
import type { LessonPayments } from "@/lib/schedule-payments";

const crowns = new Intl.NumberFormat("cs-CZ");

// Who had how many lessons with the visiting trainer and how many they paid.
// From the saved schedule (`body` only says when to read it again).
export function SchedulePayments({ body, scheduleId }: { body: string; scheduleId: number }) {
  const [data, setData] = useState<LessonPayments | null>(null);
  const [price, setPrice] = useState("");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let isOn = true;

    fetch("/api/rozpis/platby", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error())))
      .then(({ schedules }: { schedules: LessonPayments[] }) => {
        if (isOn) {
          const next = schedules.find((schedule) => schedule.id === scheduleId) ?? null;
          setData(next);
          setPrice(next?.price?.toString() ?? "");
        }
      })
      .catch(() => isOn && setError("Platby se nepodařilo načíst."));

    return () => {
      isOn = false;
    };
  }, [body, scheduleId]);

  if (!data) {
    return error ? <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${noticeTone.error}`}>{error}</p> : null;
  }

  async function save(change: { key: string; paid: number } | { price: number | null }) {
    setIsSaving(true);
    setError("");

    try {
      const response = await fetch("/api/rozpis/platby", {
        body: JSON.stringify({ id: scheduleId, ...change }),
        headers: { "Content-Type": "application/json" },
        method: "PUT",
      });
      const result = (await response.json().catch(() => ({}))) as { message?: string; schedule?: LessonPayments };

      if (response.ok && result.schedule) {
        setData(result.schedule);
      } else {
        setError(result.message ?? "Uložit se to nepodařilo.");
      }
    } catch {
      setError("Uložit se to nepodařilo, zkontroluj připojení.");
    } finally {
      setIsSaving(false);
    }
  }

  const lessons = data.people.reduce((sum, person) => sum + person.lessons, 0);
  const paid = data.people.reduce((sum, person) => sum + person.paid, 0);
  const money = (count: number) => (data.price === null ? "" : `${crowns.format(count * data.price)} Kč`);
  const stepButton =
    "inline-flex h-8 w-8 items-center justify-center rounded-full border border-line-strong bg-surface font-bold text-ink transition hover:border-accent disabled:opacity-40";

  return (
    <section className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-ink">Lekce a platby</h2>
          <p className="text-sm text-ink-muted">
            Lekcí {lessons}, zaplaceno {paid}, zbývá {lessons - paid}
            {data.price === null ? "" : ` (${money(lessons - paid)})`}.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <form
            className="flex items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void save({ price: price.trim() === "" ? null : Number(price) });
            }}
          >
            <label className="field-label">
              Cena lekce (Kč)
              <input
                className="field-input mt-1 w-28"
                inputMode="numeric"
                max={100000}
                min={0}
                onChange={(event) => setPrice(event.target.value)}
                step={1}
                type="number"
                value={price}
              />
            </label>
            {price !== (data.price?.toString() ?? "") ? (
              <button className={buttonSecondary} disabled={isSaving} type="submit">
                Uložit cenu
              </button>
            ) : null}
          </form>
          <a className={buttonSecondary} href={`/api/rozpis/platby?id=${scheduleId}&tabulka=1`}>
            <FileDown size={15} />
            Stáhnout tabulku
          </a>
        </div>
      </div>
      {error ? <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${noticeTone.error}`}>{error}</p> : null}
      <ul className="divide-y divide-line">
        {data.people.map((person) => (
          <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5" key={person.key}>
            <div className="min-w-0 flex-1 basis-48">
              <p className="font-semibold text-ink">{person.name}</p>
              <p className="text-xs text-ink-muted">{person.times.join(", ")}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                aria-label={`${person.name}: o zaplacenou lekci méně`}
                className={stepButton}
                disabled={isSaving || person.paid === 0}
                onClick={() => void save({ key: person.key, paid: person.paid - 1 })}
                type="button"
              >
                −
              </button>
              <span
                className={`min-w-32 rounded-full px-3 ${data.price === null ? "" : "sm:min-w-52"} py-1 text-center text-xs font-semibold ${
                  person.paid === person.lessons ? "bg-free text-free-ink" : "bg-cleanup text-cleanup-ink"
                }`}
              >
                zaplaceno {person.paid} z {person.lessons}
                {data.price !== null && person.paid < person.lessons ? ` · zbývá ${money(person.lessons - person.paid)}` : ""}
              </span>
              <button
                aria-label={`${person.name}: o zaplacenou lekci víc`}
                className={stepButton}
                disabled={isSaving || person.paid === person.lessons}
                onClick={() => void save({ key: person.key, paid: person.paid + 1 })}
                type="button"
              >
                +
              </button>
              <button
                className="text-sm font-semibold text-accent hover:underline disabled:invisible"
                disabled={isSaving || person.paid === person.lessons}
                onClick={() => void save({ key: person.key, paid: person.lessons })}
                type="button"
              >
                Vše
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
