"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

// Takes a couple out of the favourites (one of another club is otherwise
// nowhere to be found once it has no competition).
export function UnwatchCouple({ id, names }: { id: number; names: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (!window.confirm(`Odebrat z oblíbených: ${names}?`)) {
      return;
    }

    setBusy(true);
    await fetch("/api/souteze/oblibene", {
      body: JSON.stringify({ competitorId: id, favourite: false }),
      headers: { "Content-Type": "application/json" },
      method: "POST",
    }).catch(() => null);
    setBusy(false);
    router.refresh();
  }

  return (
    <button
      aria-label={`Odebrat z oblíbených: ${names}`}
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-soft transition hover:bg-subtle hover:text-ink disabled:opacity-50"
      disabled={busy}
      onClick={() => void remove()}
      type="button"
    >
      <X size={15} />
    </button>
  );
}
