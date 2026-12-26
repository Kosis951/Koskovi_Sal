"use client";

import { Send } from "lucide-react";
import { useState } from "react";

// The own couple's results at a competition to the trainers chosen in the
// diary, with an optional message.
export function SendToTrainer({ eventId, trainers }: { eventId: number; trainers: string[] }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);

  if (trainers.length === 0) {
    return <p className="text-xs text-ink-soft">Výsledek můžeš poslat trenérovi, až si ho vybereš v Deníku.</p>;
  }

  async function send() {
    setBusy(true);
    setMessage("");

    try {
      const response = await fetch("/api/souteze/trenerum", {
        body: JSON.stringify({ eventId, note }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      });
      const data = (await response.json().catch(() => null)) as { message?: string } | null;
      setIsError(!response.ok);
      setMessage(data?.message ?? (response.ok ? "Posláno." : "Nepodařilo se poslat."));

      if (response.ok) {
        setNote("");
      }
    } catch {
      setIsError(true);
      setMessage("Nepodařilo se spojit se serverem.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        <input
          aria-label="Vzkaz trenérovi (nepovinné)"
          className="field-input min-h-10 flex-1"
          maxLength={300}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Vzkaz trenérovi (nepovinné)"
          value={note}
        />
        <button
          className="inline-flex min-h-10 items-center gap-2 rounded-full bg-accent px-4 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
          disabled={busy}
          onClick={() => void send()}
          type="button"
        >
          <Send size={15} />
          Poslat výsledek trenérovi
        </button>
      </div>
      <p className={`text-xs ${isError ? "text-busy-ink" : "text-ink-soft"}`}>
        {message || `Dostane: ${trainers.join(", ")}. Soutěž se ti sama zapíše do deníku.`}
      </p>
    </div>
  );
}
