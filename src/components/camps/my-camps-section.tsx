"use client";

import { ChevronDown, Eye, EyeOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { MyCampLink } from "@/components/camps/my-camp-link";
import { noticeTone } from "@/components/ui/styles";
import type { MyCamp } from "@/lib/camps";

const textButton =
  "inline-flex min-h-9 items-center gap-1.5 rounded-full px-2 text-sm font-semibold text-accent transition hover:bg-subtle disabled:opacity-50";

// Moje přihlášky. Somebody who registered others too can hide them here; the
// registrations stay.
export function MyCampsSection({ hidden, mine }: { hidden: MyCamp[]; mine: MyCamp[] }) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState("");

  if (mine.length + hidden.length === 0) {
    return null;
  }

  async function hide(isHidden: boolean, token?: string) {
    setIsBusy(true);
    setError("");

    try {
      const response = await fetch("/api/soustredeni/moje", {
        body: JSON.stringify({ hidden: isHidden, token }),
        headers: { "Content-Type": "application/json" },
        method: "PATCH",
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { message?: string };

        setError(data.message ?? "Nepodařilo se to uložit.");
      }

      router.refresh();
    } catch {
      setError("Nepodařilo se spojit se serverem, zkus to za chvíli.");
    } finally {
      setIsBusy(false);
    }
  }

  const row = (item: MyCamp, isHidden: boolean) => {
    const label = isHidden ? "Vrátit" : "Skrýt";
    const Icon = isHidden ? Eye : EyeOff;

    return (
      <div className="flex items-center gap-1.5" key={item.token}>
        <div className="min-w-0 flex-1">
          <MyCampLink item={item} />
        </div>
        <button
          aria-label={`${label}: ${item.name}, ${item.title}`}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-muted transition hover:bg-subtle hover:text-ink disabled:opacity-50"
          disabled={isBusy}
          onClick={() => void hide(!isHidden, item.token)}
          title={label}
          type="button"
        >
          <Icon size={18} />
        </button>
      </div>
    );
  };

  return (
    <section className="grid gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-black">Moje přihlášky</h2>
        {mine.length > 1 ? (
          <button className={textButton} disabled={isBusy} onClick={() => void hide(true)} type="button">
            <EyeOff size={16} />
            Skrýt všechny
          </button>
        ) : null}
      </div>
      {error ? <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${noticeTone.error}`}>{error}</p> : null}
      {mine.map((item) => row(item, false))}
      {hidden.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button aria-expanded={isOpen} className={textButton} onClick={() => setIsOpen(!isOpen)} type="button">
            <ChevronDown className={`transition ${isOpen ? "rotate-180" : ""}`} size={16} />
            Skryté přihlášky ({hidden.length})
          </button>
          {isOpen && hidden.length > 1 ? (
            <button className={textButton} disabled={isBusy} onClick={() => void hide(false)} type="button">
              <Eye size={16} />
              Vrátit všechny
            </button>
          ) : null}
        </div>
      ) : null}
      {isOpen ? hidden.map((item) => row(item, true)) : null}
    </section>
  );
}
