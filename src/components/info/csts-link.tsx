"use client";

import { Link2, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { CompetitionMe } from "@/lib/csts";

// Links the signed-in account to its ČSTS member by IDT: its own couple's
// competitions and results, where it is a judge.
export function CstsLink({ me }: { me: CompetitionMe | null }) {
  const router = useRouter();
  const [idt, setIdt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // A just linked IDT is looked up in ČSTS in a minute or two.
  useEffect(() => {
    if (me?.state !== "pending") {
      return;
    }

    const timer = window.setInterval(() => router.refresh(), 45_000);
    return () => window.clearInterval(timer);
  }, [me?.state, router]);

  async function save(value: number | null) {
    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/souteze/ucet", {
        body: JSON.stringify({ idt: value }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      });
      const data = (await response.json().catch(() => null)) as { message?: string } | null;

      if (!response.ok) {
        throw new Error(data?.message ?? "Nepodařilo se uložit.");
      }

      setIdt("");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Nepodařilo se uložit.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-2 rounded-xl border border-line bg-surface p-3.5">
      <p className="flex items-center gap-2 font-semibold text-ink">
        <Link2 className="text-accent" size={17} /> Můj ČSTS
      </p>
      {me ? (
        <>
          {me.state === "linked" ? (
            <>
              <p className="text-sm font-semibold text-ink">
                {me.name} · IDT {me.idt}
              </p>
              <p className="text-xs text-ink-muted">
                Tvoje soutěže jsou označené „Můj pár“, výsledky tvého páru ti přijdou samy a uvidíš, kde porotuješ.
              </p>
            </>
          ) : me.state === "notFound" ? (
            <p className="text-sm text-busy-ink">IDT {me.idt} v ČSTS nenacházím. Zkontroluj číslo a zkus to znovu.</p>
          ) : (
            <p className="flex items-center gap-2 text-sm text-ink-muted">
              <Loader2 className="animate-spin" size={15} /> Hledám IDT {me.idt} v ČSTS, chvilku to trvá…
            </p>
          )}
          <button
            className="justify-self-start text-sm font-semibold text-accent disabled:opacity-50"
            disabled={busy}
            onClick={() => void save(null)}
            type="button"
          >
            {me.state === "linked" ? "Zrušit propojení" : "Zadat jiné IDT"}
          </button>
        </>
      ) : (
        <>
          <p className="text-xs text-ink-muted">
            Propoj účet se svým číslem IDT z ČSTS: uvidíš svoje soutěže, výsledky tvého páru ti přijdou samy a trenéři
            uvidí, kde porotují.
          </p>
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void save(Number(idt));
            }}
          >
            <input
              aria-label="IDT"
              className="min-w-0 flex-1 rounded-lg border border-line bg-subtle px-3 py-2 text-sm text-ink"
              inputMode="numeric"
              maxLength={8}
              onChange={(event) => setIdt(event.target.value.replace(/\D/g, ""))}
              placeholder="IDT, např. 10512345"
              value={idt}
            />
            <button
              className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              disabled={busy || idt.length === 0}
              type="submit"
            >
              Propojit
            </button>
          </form>
          <a
            className="text-xs font-semibold text-accent"
            href="https://www.csts.cz/dancesport/evidence/lide"
            rel="noreferrer"
            target="_blank"
          >
            Najít svoje IDT na webu ČSTS
          </a>
        </>
      )}
      {error ? <p className="text-xs font-semibold text-busy-ink">{error}</p> : null}
    </div>
  );
}
