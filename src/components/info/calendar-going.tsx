"use client";

import { CalendarCheck, CalendarPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { WeekendEvent } from "@/lib/csts";

// A competition in one's calendar: adding it, or taking it out, and who else
// from the club goes. Who competes there has it in the calendar anyway.
export function CalendarGoing({ event }: { event: WeekendEvent }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const going = event.going ?? null;

  async function change() {
    setIsSaving(true);
    setError("");

    try {
      const response = await fetch("/api/kalendar/akce", {
        body: JSON.stringify(going?.mine ? { eventId: going.eventId } : { competitionId: event.id }),
        headers: { "Content-Type": "application/json" },
        method: going?.mine ? "DELETE" : "POST",
      });

      if (response.ok) {
        router.refresh();
      } else {
        setError(((await response.json().catch(() => ({}))) as { message?: string }).message ?? "Nepovedlo se to. Zkus to znovu.");
      }
    } catch {
      setError("Nepovedlo se to, zkontroluj připojení.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      {event.mine && !going?.mine ? (
        <span className="inline-flex items-center gap-1.5 text-ink-muted">
          <CalendarCheck size={15} /> Máš ji v kalendáři, tancuješ tam.
        </span>
      ) : (
        <button
          className="inline-flex items-center gap-1.5 font-semibold text-accent hover:underline disabled:opacity-60"
          disabled={isSaving}
          onClick={() => void change()}
          type="button"
        >
          {going?.mine ? <CalendarCheck size={15} /> : <CalendarPlus size={15} />}
          {going?.mine ? "Odebrat z kalendáře" : going ? "Jdu taky" : "Přidat do kalendáře"}
        </button>
      )}
      {going ? <span className="text-xs text-ink-muted">V kalendáři ji má: {going.people.join(", ")}</span> : null}
      {error ? <span className="w-full text-xs font-semibold text-busy-ink">{error}</span> : null}
    </div>
  );
}
