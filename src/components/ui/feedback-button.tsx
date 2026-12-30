"use client";

import { Bug, CircleHelp, Lightbulb, Send } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Sheet } from "@/components/ui/sheet";
import { buttonPrimary, chipClass, noticeTone } from "@/components/ui/styles";

type Kind = "idea" | "problem";

// The "?" in the profile: report a problem or send an idea. Whoever manages
// the accounts gets it on their phone and in Správa → Nápady. Signed-in people
// then get a chat about it (`onSent`).
export function FeedbackButton({ isSignedIn, onSent }: { isSignedIn: boolean; onSent: (id: string) => void }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <button
        aria-label="Nahlásit problém nebo poslat nápad"
        className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-line-strong bg-surface px-3 text-sm font-semibold text-ink-muted transition hover:border-accent hover:text-ink"
        onClick={() => setIsOpen(true)}
        title="Nahlásit problém nebo poslat nápad"
        type="button"
      >
        <CircleHelp size={18} />
        <span className="hidden sm:inline">Problém / nápad</span>
      </button>
      <Sheet onClose={() => setIsOpen(false)} open={isOpen} title="Problém nebo nápad">
        {isOpen ? (
          <FeedbackForm
            isSignedIn={isSignedIn}
            onSent={(id) => {
              setIsOpen(false);
              onSent(id);
            }}
          />
        ) : null}
      </Sheet>
    </>
  );
}

function FeedbackForm({ isSignedIn, onSent }: { isSignedIn: boolean; onSent: (id: string) => void }) {
  const [kind, setKind] = useState<Kind>("problem");
  const [message, setMessage] = useState("");
  const [contact, setContact] = useState("");
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [isSending, setIsSending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSending(true);
    setResult(null);

    try {
      const response = await fetch("/api/feedback", {
        body: JSON.stringify({ contact: isSignedIn ? "" : contact, kind, message, platform: "web" }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      });
      const data = (await response.json().catch(() => ({}))) as { id?: string; message?: string };

      setResult({
        ok: response.ok,
        text: data.message ?? (response.ok ? "Odesláno, díky." : "Zprávu se nepodařilo odeslat."),
      });

      if (response.ok) {
        setMessage("");
        setContact("");

        if (data.id) {
          onSent(data.id);
        }
      }
    } catch {
      setResult({ ok: false, text: "Zprávu se nepodařilo odeslat, zkontroluj připojení." });
    } finally {
      setIsSending(false);
    }
  }

  return (
    <form className="grid gap-4" onSubmit={handleSubmit}>
      <p className="text-sm text-ink-muted">
        Něco nefunguje, jak má, nebo ti v aplikaci něco chybí? Napiš nám to – přečteme každou zprávu.{" "}
        {isSignedIn
          ? "Odpověď dostaneš do chatu v profilu."
          : "Když se přihlásíš, odpovíme ti přímo tady v chatu."}
      </p>
      <div className="flex flex-wrap gap-2">
        <button className={chipClass(kind === "problem")} onClick={() => setKind("problem")} type="button">
          <Bug className="mr-1.5" size={15} />
          Problém
        </button>
        <button className={chipClass(kind === "idea")} onClick={() => setKind("idea")} type="button">
          <Lightbulb className="mr-1.5" size={15} />
          Nápad na zlepšení
        </button>
      </div>
      <label className="field-label">
        {kind === "problem" ? "Co se stalo?" : "Co bys chtěl/a přidat nebo změnit?"}
        <textarea
          className="field-input mt-1 min-h-36 py-2"
          maxLength={2000}
          onChange={(event) => setMessage(event.target.value)}
          placeholder={
            kind === "problem"
              ? "Např. Na stránce Lekce mi po kliknutí na Objednat nic neudělá…"
              : "Např. Bylo by fajn vidět v kalendáři i…"
          }
          required
          value={message}
        />
        {kind === "problem" ? (
          <span className="mt-1 block text-xs font-normal text-ink-soft">
            Pomůže, když napíšeš, kde v aplikaci to bylo a co jsi zrovna dělal/a.
          </span>
        ) : null}
      </label>
      {isSignedIn ? null : (
        <label className="field-label">
          Kontakt (nepovinné)
          <input
            className="field-input mt-1"
            maxLength={120}
            onChange={(event) => setContact(event.target.value)}
            placeholder="E-mail nebo telefon, ať ti můžeme odpovědět"
            value={contact}
          />
        </label>
      )}
      {result ? (
        <p className={`rounded-lg border px-3 py-2 text-sm ${result.ok ? noticeTone.success : noticeTone.error}`}>
          {result.text}
        </p>
      ) : null}
      <button className={`${buttonPrimary} h-11`} disabled={isSending || message.trim().length < 3} type="submit">
        <Send size={16} />
        {isSending ? "Odesílám…" : "Odeslat"}
      </button>
    </form>
  );
}
