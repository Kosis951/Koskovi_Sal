"use client";

import { UsersRound } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { buttonPrimary, buttonSecondary, noticeTone } from "@/components/ui/styles";

type Person = { id: string; name: string; username: string };
type Partnerships = { incoming: Person[]; message?: string; outgoing: Person[]; partner: Person | null };

// A dancing couple with two accounts: one asks, the other accepts. Then they
// share their lessons and the training diary. Only names are shown.
export function PartnerCard() {
  const [state, setState] = useState<Partnerships | null>(null);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Array<{ name: string; username: string }>>([]);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [isEnding, setIsEnding] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch("/api/account/partners", { cache: "no-store" });

    if (response.ok) {
      setState((await response.json()) as Partnerships);
    }
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => void load(), 0);

    return () => window.clearTimeout(timeout);
  }, [load]);

  useEffect(() => {
    if (query.trim().length < 2) {
      return;
    }

    const timeout = window.setTimeout(async () => {
      const response = await fetch(`/api/account/partners/search?q=${encodeURIComponent(query.trim())}`);
      const data = (await response.json().catch(() => ({}))) as { people?: Array<{ name: string; username: string }> };

      setFound(data.people ?? []);
    }, 250);

    return () => window.clearTimeout(timeout);
  }, [query]);

  async function send(method: "PATCH" | "POST", path: string, body: object) {
    const response = await fetch(path, { body: JSON.stringify(body), headers: { "Content-Type": "application/json" }, method });
    const data = (await response.json().catch(() => ({}))) as Partnerships & { message?: string };

    if (response.ok) {
      setState(data);
      setQuery("");
      setFound([]);
    }

    setNotice({ ok: response.ok, text: data.message ?? "Nepovedlo se." });
  }

  return (
    <section className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:p-5" id="partner">
      <h2 className="flex items-center gap-2 text-lg font-black">
        <UsersRound className="text-accent" size={18} />
        Partner / partnerka
      </h2>
      {state?.partner ? (
        <>
          <p className="font-semibold">{state.partner.name}</p>
          <p className="text-sm text-ink-muted">Vidíte společně svoje lekce a máte společný tréninkový deník.</p>
          {isEnding ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm">Opravdu ukončit? Deník pak neuvidíte, dokud se znovu nespojíte.</span>
              <button className={buttonSecondary} onClick={() => setIsEnding(false)} type="button">
                Zpět
              </button>
              <button
                className={buttonSecondary}
                onClick={() => state.partner && void send("PATCH", `/api/account/partners/${state.partner.id}`, { action: "end" })}
                type="button"
              >
                Ukončit
              </button>
            </div>
          ) : (
            <button className="justify-self-start text-sm font-semibold text-busy-ink" onClick={() => setIsEnding(true)} type="button">
              Ukončit partnerství
            </button>
          )}
        </>
      ) : (
        <>
          {state?.incoming.map((person) => (
            <div className="grid gap-2 rounded-lg border border-training-line bg-training p-3" key={person.id}>
              <p className="font-semibold">{person.name} tě žádá o partnerství</p>
              <div className="flex gap-2">
                <button className={buttonPrimary} onClick={() => void send("PATCH", `/api/account/partners/${person.id}`, { action: "accept" })} type="button">
                  Přijmout
                </button>
                <button className={buttonSecondary} onClick={() => void send("PATCH", `/api/account/partners/${person.id}`, { action: "decline" })} type="button">
                  Odmítnout
                </button>
              </div>
            </div>
          ))}
          {state?.outgoing.map((person) => (
            <div className="flex items-center justify-between gap-2" key={person.id}>
              <span>
                <span className="block font-semibold">{person.name}</span>
                <span className="block text-xs text-ink-muted">Čeká na potvrzení</span>
              </span>
              <button className="text-sm font-semibold text-accent" onClick={() => void send("PATCH", `/api/account/partners/${person.id}`, { action: "cancel" })} type="button">
                Zrušit
              </button>
            </div>
          ))}
          <p className="text-sm text-ink-muted">
            Najdi partnera nebo partnerku podle příjmení a pošli žádost. Pak uvidíte lekce společně a budete mít společný
            tréninkový deník.
          </p>
          <input
            aria-label="Příjmení partnera"
            className="field-input"
            onChange={(event) => {
              setQuery(event.target.value);

              if (event.target.value.trim().length < 2) {
                setFound([]);
              }
            }}
            placeholder="Příjmení"
            value={query}
          />
          {found.length > 0 ? (
            <ul className="divide-y divide-line rounded-lg border border-line">
              {found.map((person) => (
                <li className="flex items-center justify-between gap-2 px-3 py-2" key={person.username}>
                  <span className="font-semibold">{person.name}</span>
                  <button className="text-sm font-semibold text-accent" onClick={() => void send("POST", "/api/account/partners", { username: person.username })} type="button">
                    Poslat žádost
                  </button>
                </li>
              ))}
            </ul>
          ) : query.trim().length >= 2 ? (
            <p className="text-sm text-ink-muted">Nikoho takového nenacházím. Má partner/ka svůj účet?</p>
          ) : null}
        </>
      )}
      {notice ? (
        <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${notice.ok ? noticeTone.success : noticeTone.error}`}>{notice.text}</p>
      ) : null}
    </section>
  );
}
