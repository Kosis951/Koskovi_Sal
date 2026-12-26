"use client";

import { ExternalLink, Link2, Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { buttonPrimary, chipClass, noticeTone } from "@/components/ui/styles";
import type { GuestLink } from "@/lib/camp-plan-db";
import type { Camp, CampRegistration } from "@/lib/camps";

type Answer = { guests?: GuestLink[]; message?: string };

// Links for couples without an account (from another club): their lessons at
// this camp, until it is over.
export function CampGuests({
  camp,
  registrations,
  savedAt,
}: {
  camp: Camp;
  registrations: CampRegistration[];
  // The number of their lessons changes with the timetable.
  savedAt?: string;
}) {
  const [guests, setGuests] = useState<GuestLink[]>([]);
  const [names, setNames] = useState(["", ""]);
  const [isWorking, setIsWorking] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const address = `/api/soustredeni/${camp.id}/hoste`;
  const known = [
    ...new Set(
      registrations
        .filter((registration) => !registration.cancelledAt)
        .flatMap(({ firstName, isCouple, lastName, partnerName }) => [`${firstName} ${lastName}`.trim(), isCouple ? partnerName.trim() : ""])
        .filter(Boolean),
    ),
  ].sort((left, right) => left.localeCompare(right, "cs"));

  useEffect(() => {
    let isCurrent = true;

    void fetch(address, { cache: "no-store" })
      .then(async (response) => {
        const data = (await response.json().catch(() => ({}))) as Answer;

        if (isCurrent && data.guests) {
          setGuests(data.guests);
        }
      })
      .catch(() => undefined);

    return () => {
      isCurrent = false;
    };
  }, [address, savedAt]);

  async function send(method: "DELETE" | "POST", body: object) {
    setIsWorking(true);

    try {
      const response = await fetch(address, { body: JSON.stringify(body), headers: { "Content-Type": "application/json" }, method });
      const data = (await response.json().catch(() => ({}))) as Answer;

      if (data.guests) {
        setGuests(data.guests);
      }

      if (response.ok && method === "POST") {
        setNames(["", ""]);
      }

      setNotice({ ok: response.ok, text: data.message ?? "Odkaz se nepodařilo uložit." });
    } catch {
      setNotice({ ok: false, text: "Nepodařilo se spojit se serverem." });
    }

    setIsWorking(false);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void send("POST", { names });
  }

  return (
    <section>
      <h3 className="text-sm font-bold">Odkaz pro cizí pár</h3>
      <p className="mb-2 text-xs text-ink-muted">
        Pro pár bez účtu. Napiš jména tak, jak jsou v přihlášce, a pošli jim odkaz: bez přihlášení v něm uvidí svoje lekce. Den po skončení
        soustředění se odkaz sám smaže.
      </p>
      <form className="flex flex-wrap items-end gap-2" onSubmit={submit}>
        {["Partner", "Partnerka"].map((label, index) => (
          <label className="field-label min-w-48 flex-1" key={label}>
            {label}
            <input
              className="field-input mt-1"
              list={`hoste-${camp.id}`}
              maxLength={80}
              onChange={(event) => setNames(names.map((name, position) => (position === index ? event.target.value : name)))}
              placeholder="Jméno a příjmení"
              value={names[index]}
            />
          </label>
        ))}
        <datalist id={`hoste-${camp.id}`}>
          {known.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <button className={buttonPrimary} disabled={isWorking || !names.some((name) => name.trim())} type="submit">
          Vytvořit odkaz
        </button>
      </form>
      {notice ? (
        <p aria-live="polite" className={`mt-2 rounded-lg border px-3 py-2 text-sm font-semibold ${noticeTone[notice.ok ? "success" : "error"]}`}>
          {notice.text}
        </p>
      ) : null}
      {guests.length > 0 ? (
        <ul className="mt-2 divide-y divide-line rounded-lg border border-line">
          {guests.map((guest) => (
            <li className="flex flex-wrap items-center gap-2 px-3 py-2" key={guest.id}>
              <span className="mr-auto min-w-0">
                <span className="block text-sm font-semibold">{guest.name}</span>
                <span className={`block text-xs ${guest.lessons ? "text-ink-muted" : "font-semibold text-busy-ink"}`}>{guest.note}</span>
              </span>
              <a className={chipClass(false)} href={guest.link} rel="noreferrer" target="_blank">
                <ExternalLink className="mr-1.5" size={14} />
                Otevřít
              </a>
              <button
                className={chipClass(false)}
                onClick={() =>
                  void navigator.clipboard
                    ?.writeText(guest.link)
                    .then(() => setNotice({ ok: true, text: `Odkaz pro ${guest.name} je zkopírovaný, můžeš ho poslat.` }))
                    .catch(() => setNotice({ ok: false, text: "Kopírování se nepovedlo." }))
                }
                type="button"
              >
                <Link2 className="mr-1.5" size={14} />
                Kopírovat odkaz
              </button>
              <button
                aria-label={`Smazat odkaz: ${guest.name}`}
                className={chipClass(false)}
                disabled={isWorking}
                onClick={() => {
                  if (window.confirm(`Smazat odkaz pro ${guest.name}? Přestane hned fungovat.`)) {
                    void send("DELETE", { id: guest.id });
                  }
                }}
                type="button"
              >
                <Trash2 size={14} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
