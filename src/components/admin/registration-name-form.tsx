"use client";

import { useState, type FormEvent } from "react";
import { buttonPrimary, buttonSecondary } from "@/components/ui/styles";
import type { CampRegistration } from "@/lib/camps";

export type RegistrationNames = { firstName: string; lastName: string; partnerName: string };

// The names as they should be in the timetable; people fill them in any way
// they like.
export function RegistrationNameForm({
  onCancel,
  onSave,
  registration,
}: {
  onCancel: () => void;
  onSave: (names: RegistrationNames) => Promise<void>;
  registration: CampRegistration;
}) {
  const [names, setNames] = useState<RegistrationNames>({
    firstName: registration.firstName,
    lastName: registration.lastName,
    partnerName: registration.partnerName,
  });
  const [isSaving, setIsSaving] = useState(false);
  const isFilled = Boolean(names.firstName.trim() && names.lastName.trim() && (!registration.isCouple || names.partnerName.trim()));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setIsSaving(true);
    await onSave(names);
    setIsSaving(false);
  }

  return (
    <form className="grid gap-3 rounded-lg border border-line bg-subtle p-3 sm:grid-cols-2" onSubmit={(event) => void submit(event)}>
      <label className="field-label">
        Jméno
        <input
          autoFocus
          className="field-input mt-1"
          maxLength={60}
          onChange={(event) => setNames({ ...names, firstName: event.target.value })}
          value={names.firstName}
        />
      </label>
      <label className="field-label">
        Příjmení
        <input
          className="field-input mt-1"
          maxLength={60}
          onChange={(event) => setNames({ ...names, lastName: event.target.value })}
          value={names.lastName}
        />
      </label>
      {registration.isCouple ? (
        <label className="field-label sm:col-span-2">
          Partner/ka (jméno a příjmení)
          <input
            className="field-input mt-1"
            maxLength={80}
            onChange={(event) => setNames({ ...names, partnerName: event.target.value })}
            value={names.partnerName}
          />
        </label>
      ) : null}
      <p className="text-xs text-ink-muted sm:col-span-2">
        Změní se v přihlášce, v rozpisu lekcí i na odkazech pro trenéry. Lekce zůstanou na svém místě.
      </p>
      <div className="flex gap-2 sm:col-span-2">
        <button className={buttonPrimary} disabled={!isFilled || isSaving} type="submit">
          Uložit jméno
        </button>
        <button className={buttonSecondary} onClick={onCancel} type="button">
          Zpět
        </button>
      </div>
    </form>
  );
}
