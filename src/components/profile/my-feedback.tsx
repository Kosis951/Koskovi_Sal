"use client";

import { ChevronRight, MessageCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { feedbackChangeEvent } from "@/components/ui/feedback-chat";
import type { MyFeedback } from "@/lib/feedback-db";

// The problems and ideas the account sent, each with its chat. Hidden until
// there is one.
export function MyFeedbackCard({ onOpen }: { onOpen: (id: string) => void }) {
  const [items, setItems] = useState<MyFeedback[]>([]);

  const load = useCallback(async () => {
    const response = await fetch("/api/feedback/mine", { cache: "no-store" }).catch(() => null);

    if (response?.ok) {
      setItems(((await response.json()) as { feedback: MyFeedback[] }).feedback);
    }
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => void load(), 0);

    window.addEventListener(feedbackChangeEvent, load);

    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener(feedbackChangeEvent, load);
    };
  }, [load]);

  if (items.length === 0) {
    return null;
  }

  return (
    <section className="rounded-xl border border-line bg-surface p-4 sm:p-5">
      <h2 className="mb-1 flex items-center gap-2 text-lg font-black">
        <MessageCircle size={18} />
        Moje hlášení
      </h2>
      <ul className="divide-y divide-line">
        {items.map((item) => (
          <li key={item.id}>
            <button
              className="flex w-full items-center gap-3 py-3 text-left transition hover:text-accent"
              onClick={() => onOpen(item.id)}
              type="button"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{item.message}</span>
                <span className={`block text-sm ${item.unread ? "font-semibold text-accent" : "text-ink-muted"}`}>
                  {item.unread ? "Nová odpověď" : item.status === "done" ? "Vyřízeno" : "Řeší se"}
                </span>
              </span>
              {item.unread ? <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-accent" /> : null}
              <ChevronRight className="shrink-0 text-ink-soft" size={18} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
