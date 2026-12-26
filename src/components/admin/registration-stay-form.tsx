"use client";

import { useState, type FormEvent } from "react";
import { buttonPrimary, buttonSecondary, chipClass } from "@/components/ui/styles";
import {
  amountAfter,
  campArrivals,
  campDepartures,
  formatCampDay,
  formatCzk,
  sortedDays,
  type Camp,
  type CampArrival,
  type CampDeparture,
  type CampRegistration,
} from "@/lib/camps";

export type RegistrationStay = { arrival: CampArrival; days: string[]; departure: CampDeparture };

// Somebody leaves earlier or comes later than they registered for.
export function RegistrationStayForm({
  camp,
  onCancel,
  onSave,
  registration,
}: {
  camp: Camp;
  onCancel: () => void;
  onSave: (stay: RegistrationStay) => Promise<void>;
  registration: CampRegistration;
}) {
  const all = sortedDays(camp).map((day) => day.date);
  const [chosen, setChosen] = useState(registration.days);
  const [arrival, setArrival] = useState<CampArrival>(registration.arrival);
  const [departure, setDeparture] = useState<CampDeparture>(registration.departure);
  const [isSaving, setIsSaving] = useState(false);
  const days = all.filter((date) => chosen.includes(date));
  const amount = amountAfter(camp, registration, { days: days.length });

  async function submit(event: FormEvent) {
    event.preventDefault();
    setIsSaving(true);
    await onSave({ arrival, days, departure });
    setIsSaving(false);
  }

  return (
    <form className="grid gap-3 rounded-lg border border-line bg-subtle p-3" onSubmit={(event) => void submit(event)}>
      <div>
        <p className="field-label">Které dny tam je</p>
        <div className="mt-1 flex flex-wrap gap-2">
          {all.map((date) => (
            <button
              aria-pressed={days.includes(date)}
              className={chipClass(days.includes(date))}
              key={date}
              onClick={() => setChosen(days.includes(date) ? days.filter((item) => item !== date) : [...days, date])}
              type="button"
            >
              {formatCampDay(date)}
            </button>
          ))}
        </div>
      </div>
      {days.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="field-label">
            Příjezd {formatCampDay(days[0])}
            <select className="field-input mt-1" onChange={(event) => setArrival(event.target.value as CampArrival)} value={arrival}>
              {campArrivals.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Odjezd {formatCampDay(days[days.length - 1])}
            <select
              className="field-input mt-1"
              onChange={(event) => setDeparture(event.target.value as CampDeparture)}
              value={departure}
            >
              {campDepartures.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : (
        <p className="text-sm font-semibold text-busy-ink">Vyber aspoň jeden den.</p>
      )}
      <p className="text-xs text-ink-muted">
        Lekce v rozpisu zůstanou na svém místě. Ty, které by nestihl/a, budou v rozpisu červeně.{" "}
        <strong>
          {amount !== null && days.length > 0
            ? `Částka se změní z ${formatCzk(registration.amount)} na ${formatCzk(amount)}.`
            : registration.isAmountOpen
              ? "Částka zůstane dohodou."
              : `Částka zůstane ${formatCzk(registration.amount)}${registration.paidAt ? ", přihláška už je zaplacená" : ""}.`}
        </strong>
      </p>
      <div className="flex gap-2">
        <button className={buttonPrimary} disabled={days.length === 0 || isSaving} type="submit">
          Uložit
        </button>
        <button className={buttonSecondary} onClick={onCancel} type="button">
          Zpět
        </button>
      </div>
    </form>
  );
}
