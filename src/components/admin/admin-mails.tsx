"use client";

import { useCallback, useEffect, useState } from "react";
import { chipClass, noticeTone } from "@/components/ui/styles";
import type { MailLogEntry } from "@/lib/mail-log";

const dateTime = new Intl.DateTimeFormat("cs-CZ", {
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  month: "numeric",
  timeZone: "Europe/Prague",
});

// Správa → Maily: what was sent to whom, and what was not and why.
export function AdminMails() {
  const [mails, setMails] = useState<MailLogEntry[] | null>(null);
  const [error, setError] = useState("");
  const [onlyFailed, setOnlyFailed] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch("/api/maily", { cache: "no-store" }).catch(() => null);

    if (response?.ok) {
      setMails(((await response.json()) as { mails: MailLogEntry[] }).mails);
      setError("");
    } else {
      setMails([]);
      setError("Maily se nepodařilo načíst.");
    }
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => void load(), 0);

    return () => window.clearTimeout(timeout);
  }, [load]);

  const failed = mails?.filter((mail) => !mail.sent) ?? [];
  const shown = onlyFailed ? failed : (mails ?? []);

  return (
    <section className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <button className={chipClass(!onlyFailed)} onClick={() => setOnlyFailed(false)} type="button">
          Všechny
        </button>
        <button className={chipClass(onlyFailed)} onClick={() => setOnlyFailed(true)} type="button">
          Neodeslané{failed.length > 0 ? ` (${failed.length})` : ""}
        </button>
      </div>
      {error ? <p className={`rounded-lg border px-3 py-2 text-sm ${noticeTone.error}`}>{error}</p> : null}
      {mails === null ? (
        <p className="text-sm text-ink-muted">Načítám…</p>
      ) : shown.length === 0 ? (
        error ? null : (
          <p className="text-sm text-ink-muted">
            {onlyFailed ? "Všechno se odeslalo." : "Za poslední měsíc zatím žádný mail."}
          </p>
        )
      ) : (
        <ul className="divide-y divide-line">
          {shown.map((mail) => (
            <li className="grid gap-1 py-3" key={mail.id}>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${
                    mail.sent ? noticeTone.success : noticeTone.error
                  }`}
                >
                  {mail.sent ? "Odesláno" : "Neodesláno"}
                </span>
                <span className="min-w-0 break-all font-semibold">{mail.recipient}</span>
              </div>
              <p className="text-sm text-ink-muted">
                {mail.subject} · {dateTime.format(new Date(mail.createdAt))}
              </p>
              {mail.reason ? <p className="text-sm text-busy-ink">{mail.reason}</p> : null}
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-ink-soft">
        Odesláno znamená, že mail převzala služba Resend. Jestli ho člověku doručila, uvidíš na{" "}
        <a className="font-semibold text-accent" href="https://resend.com/emails" rel="noreferrer" target="_blank">
          resend.com
        </a>
        . Záznamy se po měsíci mažou.
      </p>
    </section>
  );
}
