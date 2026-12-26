"use client";

import { Loader2, Search, Star, UserSearch } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { CoupleSearch } from "@/lib/csts";

// A trainer looks up a couple of any club by the name of one of the two and
// adds it to the favourites. ČSTS confirms that the dancer exists; it takes
// about one question a minute, so the answer may have to be waited for. A
// couple dancing for another country can be found by the address of its page
// (or of one of the two) at WDSF.
export function WatchCouple() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  // What is being looked up: a name, then one of the people found.
  const [asked, setAsked] = useState<{ idt: number; name: string } | { name: string } | null>(null);
  const [found, setFound] = useState<CoupleSearch | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState<number | null>(null);
  const latest = useRef(0);

  useEffect(() => {
    if (!asked) {
      return;
    }

    const run = ++latest.current;
    let timer = 0;

    async function look() {
      try {
        const response = await fetch("/api/souteze/hledat", {
          body: JSON.stringify(asked && "idt" in asked ? { idt: asked.idt } : { name: asked?.name }),
          headers: { "Content-Type": "application/json" },
          method: "POST",
        });
        const data = (await response.json().catch(() => null)) as (CoupleSearch & { message?: string }) | null;

        if (run !== latest.current) {
          return;
        }

        if (!response.ok || !data) {
          throw new Error(data?.message ?? "Hledání se nepovedlo.");
        }

        setFound(data);

        if (data.state === "pending") {
          timer = window.setTimeout(() => void look(), 5_000);
        }
      } catch (caught) {
        if (run === latest.current) {
          setFound(null);
          setError(caught instanceof Error ? caught.message : "Hledání se nepovedlo.");
        }
      }
    }

    void look();

    return () => {
      window.clearTimeout(timer);
    };
  }, [asked]);

  function ask(next: typeof asked) {
    setError("");
    setFound(null);
    setAsked(next);
  }

  async function watch(id: number) {
    setSaving(id);
    setError("");

    try {
      const response = await fetch("/api/souteze/oblibene", {
        body: JSON.stringify({ competitorId: id, favourite: true }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      });
      const data = (await response.json().catch(() => null)) as { message?: string } | null;

      if (!response.ok) {
        throw new Error(data?.message ?? "Nepodařilo se uložit.");
      }

      setQuery("");
      ask(null);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Nepodařilo se uložit.");
    } finally {
      setSaving(null);
    }
  }

  const isPerson = asked !== null && "idt" in asked;
  const isLink = asked !== null && !isPerson && /worlddancesport\.org/i.test(asked.name);
  const isEmpty = found?.state === "done" && found.couples.length === 0 && found.people.length === 0;

  return (
    <div className="grid gap-2 rounded-xl border border-line bg-surface p-3.5">
      <p className="flex items-center gap-2 font-semibold text-ink">
        <UserSearch className="text-accent" size={17} /> Hlídat pár z jiného klubu
      </p>
      <p className="text-xs text-ink-muted">
        Napiš jméno jednoho z páru. Ověříme v ČSTS, že existuje, a výsledky páru z ČSTS i WDSF pak uvidíš jen ty.
      </p>
      <p className="text-xs text-ink-muted">
        Tančí za jinou zemi a pár tu není? Najdi tanečníka na webu WDSF a místo jména vlož odkaz na jeho stránku.{" "}
        <a className="font-semibold text-accent" href="https://www.worlddancesport.org/Athletes" rel="noreferrer" target="_blank">
          Najít na webu WDSF
        </a>
      </p>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          ask({ name: query.trim() });
        }}
      >
        <input
          aria-label="Jméno a příjmení tanečníka, nebo odkaz z WDSF"
          autoComplete="off"
          className="min-w-0 flex-1 rounded-lg border border-line bg-subtle px-3 py-2 text-sm text-ink"
          maxLength={400}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Jméno a příjmení, nebo odkaz z WDSF"
          value={query}
        />
        <button
          className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          disabled={query.trim().length < 3}
          type="submit"
        >
          <Search size={15} /> Hledat
        </button>
      </form>
      {isPerson ? <p className="text-sm font-semibold text-ink">{asked.name}</p> : null}
      {found && found.couples.length > 0 ? (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {found.couples.map((couple) => (
            <li className="flex items-center gap-3 px-3 py-2" key={couple.id}>
              <span className="min-w-0 flex-1 text-sm">
                <span className="block font-semibold text-ink">{couple.names}</span>
                <span className="block text-xs text-ink-muted">{[couple.club, couple.detail].filter(Boolean).join(" · ")}</span>
              </span>
              {couple.favourite ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-accent">
                  <Star fill="currentColor" size={13} /> hlídáš
                </span>
              ) : (
                <button
                  className="shrink-0 rounded-full border border-accent px-3 py-1.5 text-xs font-semibold text-accent disabled:opacity-50"
                  disabled={saving !== null}
                  onClick={() => void watch(couple.id)}
                  type="button"
                >
                  Hlídat
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {found && found.people.length > 0 ? (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {found.people.map((person) => (
            <li className="flex items-center gap-3 px-3 py-2" key={person.idt}>
              <span className="min-w-0 flex-1 text-sm">
                <span className="block font-semibold text-ink">{person.name}</span>
                <span className="block text-xs text-ink-muted">
                  {person.club || "bez klubu"} · IDT {person.idt}
                </span>
              </span>
              <button
                className="shrink-0 rounded-full border border-accent px-3 py-1.5 text-xs font-semibold text-accent"
                onClick={() => ask({ idt: person.idt, name: person.name })}
                type="button"
              >
                Ukázat páry
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {asked && !error && (!found || found.state === "pending") ? (
        <p className="flex items-center gap-2 text-sm text-ink-muted" role="status">
          <Loader2 className="shrink-0 animate-spin" size={15} />
          {isLink
            ? "Načítám páry z WDSF, může to trvat půl minuty…"
            : isPerson
              ? "Načítám páry z ČSTS, může to trvat minutu až dvě…"
              : "Hledám v ČSTS, může to trvat minutu až dvě…"}
        </p>
      ) : null}
      {isEmpty ? (
        <p className="text-sm text-ink-muted">
          {isLink
            ? "Na téhle stránce WDSF není žádný pár, který spolu teď tančí."
            : isPerson
              ? "V ČSTS zatím nemá žádný pár ani sólové body."
              : "Takového tanečníka v ČSTS nenacházím. Zkontroluj, jak se jméno píše."}
        </p>
      ) : null}
      {found?.state === "failed" ? (
        <p className="text-sm text-busy-ink">{isLink ? "WDSF teď neodpovídá. Zkus to za pár minut." : "ČSTS teď neodpovídá. Zkus to za pár minut."}</p>
      ) : null}
      {error ? <p className="text-xs font-semibold text-busy-ink">{error}</p> : null}
    </div>
  );
}
