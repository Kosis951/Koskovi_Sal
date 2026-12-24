"use client";

import { useState, type FormEvent } from "react";
import { buttonPrimary, buttonSecondary } from "@/components/ui/styles";
import { amountAfter, formatCzk, type Camp, type CampRegistration } from "@/lib/camps";

// Somebody registered alone and dances with a partner: the partner's name makes
// the registration one of a couple.
export function RegistrationPartnerForm({
  camp,
  onCancel,
  onSave,
  registration,
}: {
  camp: Camp;
  onCancel: () => void;
  onSave: (partner: string) => Promise<void>;
  registration: CampRegistration;
}) {
  const [partner, setPartner] = useState(registration.partnerName);
  const [isSaving, setIsSaving] = useState(false);
  const amount = amountAfter(camp, registration, { isCouple: true });

  async function submit(event: FormEvent) {
    event.preventDefault();
    setIsSaving(true);
    await onSave(partner);
    setIsSaving(false);
  }

  return (
    <form className="grid gap-3 rounded-lg border border-line bg-subtle p-3" onSubmit={(event) => void submit(event)}>
      <label className="field-label">
        Partner/ka (jméno a příjmení)
        <input
          autoFocus
          className="field-input mt-1"
          maxLength={80}
          onChange={(event) => setPartner(event.target.value)}
          value={partner}
        />
      </label>
      <p className="text-xs text-ink-muted">
        Z přihlášky bude přihláška páru, i v rozpisu lekcí. Lekce zůstanou na svém místě.{" "}
        <strong>
          {amount !== null
            ? `Částka se změní z ${formatCzk(registration.amount)} na ${formatCzk(amount)}.`
            : registration.isAmountOpen
              ? "Částka zůstane dohodou."
              : `Částka zůstane ${formatCzk(registration.amount)}${registration.paidAt ? ", přihláška už je zaplacená" : ""}.`}
        </strong>
      </p>
      <div className="flex gap-2">
        <button className={buttonPrimary} disabled={!partner.trim() || isSaving} type="submit">
          Doplnit
        </button>
        <button className={buttonSecondary} onClick={onCancel} type="button">
          Zpět
        </button>
      </div>
    </form>
  );
}
