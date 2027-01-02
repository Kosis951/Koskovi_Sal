"use client";

import { Hourglass } from "lucide-react";
import { useState, type FormEvent } from "react";
import { buttonPrimary, buttonSecondary, chipClass, noticeTone } from "@/components/ui/styles";
import { formatDayKey } from "@/lib/public-schedule";
import type { WaitlistView } from "@/lib/schedule-waitlist";

const untilFormat = new Intl.DateTimeFormat("cs-CZ", {
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  month: "numeric",
  timeZone: "Europe/Prague",
  weekday: "short",
});

// Waiting for a free time of the visiting trainer: joining, one's place, and
// the time offered to take.
export function WaitlistCard({
  names,
  onDone,
  onSignIn,
  onTake,
  scheduleId,
  waitlist,
}: {
  // Whom the account can sign up with one click.
  names: string[];
  onDone: (message: string, isProblem?: boolean) => void;
  // null: signed in already.
  onSignIn: (() => void) | null;
  onTake: (offer: { date: string; end: string; start: string }) => void;
  scheduleId: number;
  waitlist: WaitlistView;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [isSending, setIsSending] = useState(false);
  const { mine } = waitlist;
  const name = typed ?? names[0] ?? "";

  async function change(method: "DELETE" | "POST") {
    setError("");
    setIsSending(true);

    try {
      const response = await fetch("/api/rozpis/nahradnici", {
        body: JSON.stringify({ id: scheduleId, name }),
        headers: { "Content-Type": "application/json" },
        method,
      });
      const data = (await response.json().catch(() => ({}))) as { message?: string };
      const message = data.message ?? "Nepovedlo se to. Zkus to znovu.";

      if (response.ok || response.status === 409) {
        onDone(message, !response.ok);
      } else {
        setError(message);
      }
    } catch {
      setError("Nepovedlo se to, zkontroluj připojení.");
    } finally {
      setIsSending(false);
    }
  }

  return (
    <section className={`grid gap-3 rounded-xl border bg-surface p-4 ${mine?.offer ? "border-accent" : "border-line"}`}>
      <div className="flex items-start gap-3">
        <Hourglass className="mt-0.5 shrink-0 text-accent" size={20} />
        <div className="min-w-0">
          <h2 className="font-semibold text-ink">
            {mine?.offer ? "Uvolnila se ti lekce" : mine ? `Jsi mezi náhradníky, v pořadí ${mine.position}.` : "Náhradníci"}
          </h2>
          <p className="mt-0.5 text-sm text-ink-muted">
            {mine?.offer
              ? `${formatDayKey(mine.offer.date)} ${mine.offer.start}–${mine.offer.end}. Držíme ti ji do ${untilFormat.format(new Date(mine.offer.until))}, pak ji nabídneme dalšímu.`
              : mine
                ? `Čekáš jako ${mine.name}. Když se uvolní čas, pošleme ti upozornění a budeš mít 2 hodiny na potvrzení.`
                : `Když se někdo odepíše, nabídneme jeho čas prvnímu v pořadí. Na potvrzení má 2 hodiny.${waitlist.count > 0 ? ` Teď čeká: ${waitlist.count}.` : ""}`}
          </p>
        </div>
      </div>

      {mine ? (
        <div className="flex flex-wrap gap-2">
          {mine.offer ? (
            <button className={buttonPrimary} disabled={isSending} onClick={() => onTake(mine.offer!)} type="button">
              Vzít si lekci
            </button>
          ) : null}
          <button className={buttonSecondary} disabled={isSending} onClick={() => void change("DELETE")} type="button">
            {mine.offer ? "Nechci ji" : "Už nechci čekat"}
          </button>
        </div>
      ) : onSignIn ? (
        <button className={`${buttonSecondary} justify-self-start`} onClick={onSignIn} type="button">
          Přihlásit se a čekat
        </button>
      ) : (
        <form
          className="grid gap-2"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            void change("POST");
          }}
        >
          {names.length > 1 ? (
            <div className="flex flex-wrap gap-1.5">
              {names.map((option) => (
                <button
                  aria-pressed={option === name}
                  className={chipClass(option === name)}
                  key={option}
                  onClick={() => setTyped(option)}
                  type="button"
                >
                  {option}
                </button>
              ))}
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <input
              aria-label="Jméno v rozpisu"
              className="field-input min-h-10 min-w-0 flex-1 basis-56"
              maxLength={60}
              onChange={(event) => setTyped(event.target.value)}
              placeholder="Jan Novák / Eva Dvořáková"
              required
              value={name}
            />
            <button className={buttonPrimary} disabled={isSending || !name.trim()} type="submit">
              Přidat mezi náhradníky
            </button>
          </div>
        </form>
      )}
      {error ? <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${noticeTone.error}`}>{error}</p> : null}
    </section>
  );
}
