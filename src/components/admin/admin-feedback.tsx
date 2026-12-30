"use client";

import { Bug, Check, Lightbulb, MessageCircle, RotateCcw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FeedbackChat, feedbackChangeEvent } from "@/components/ui/feedback-chat";
import { chipClass, noticeTone } from "@/components/ui/styles";
import type { Feedback, FeedbackPriority } from "@/lib/feedback-db";

const dateTime = new Intl.DateTimeFormat("cs-CZ", {
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  month: "numeric",
  timeZone: "Europe/Prague",
});

const platformLabel = (platform?: string) => platform?.replace(/^ios\b/, "iPhone").replace(/^android\b/, "Android");

const priorities: Array<{ label: string; tone: string; value: FeedbackPriority }> = [
  { label: "Vysoká", tone: noticeTone.error, value: "high" },
  { label: "Běžná", tone: noticeTone.info, value: "normal" },
  { label: "Nízká", tone: "border-line-strong bg-subtle text-ink-muted", value: "low" },
];

// Správa → Nápady: problems and ideas from the "?" in the profile as tickets,
// the urgent ones first, each with a chat with its sender. `open`: the one a
// notification leads to.
export function AdminFeedback({ open }: { open: string | null }) {
  const [items, setItems] = useState<Feedback[] | null>(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [showsDone, setShowsDone] = useState(false);
  const [deleting, setDeleting] = useState<Feedback | null>(null);
  const [chat, setChat] = useState(open);

  const load = useCallback(async () => {
    const response = await fetch("/api/feedback", { cache: "no-store" });

    if (response.ok) {
      setItems(((await response.json()) as { feedback: Feedback[] }).feedback);
      setError("");
    } else {
      setError("Zprávy se nepodařilo načíst.");
    }
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => void load(), 0);

    // The chat marks a ticket read and moves it up.
    window.addEventListener(feedbackChangeEvent, load);

    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener(feedbackChangeEvent, load);
    };
  }, [load]);

  async function change(id: string, patch: { priority?: FeedbackPriority; status?: "done" | "new" }) {
    setBusyId(id);

    try {
      const response = await fetch(`/api/feedback/${id}`, {
        body: JSON.stringify(patch),
        headers: { "Content-Type": "application/json" },
        method: "PATCH",
      });
      await load();

      if (!response.ok) {
        setError("Změnu se nepodařilo uložit.");
      }
    } catch {
      setError("Změnu se nepodařilo uložit, zkontroluj připojení.");
    } finally {
      setBusyId("");
    }
  }

  async function remove(item: Feedback) {
    setBusyId(item.id);

    try {
      await fetch(`/api/feedback/${item.id}`, { method: "DELETE" });
      setDeleting(null);
      await load();
    } finally {
      setBusyId("");
    }
  }

  const fresh = items?.filter((item) => item.status === "new") ?? [];
  const shown = showsDone ? (items ?? []) : fresh;

  return (
    <section className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <button className={chipClass(!showsDone)} onClick={() => setShowsDone(false)} type="button">
          Otevřené{fresh.length > 0 ? ` (${fresh.length})` : ""}
        </button>
        <button className={chipClass(showsDone)} onClick={() => setShowsDone(true)} type="button">
          Všechny
        </button>
      </div>
      {error ? <p className={`rounded-lg border px-3 py-2 text-sm ${noticeTone.error}`}>{error}</p> : null}
      {items === null ? (
        <p className="text-sm text-ink-muted">Načítám…</p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-ink-muted">
          {showsDone ? "Zatím nikdo nic neposlal." : "Nic otevřeného. Lidé píšou otazníkem v Profilu (na webu) nebo v Účtu (v aplikaci)."}
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {shown.map((item) => (
            <li className="grid gap-2 py-3" key={item.id}>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${
                    item.kind === "problem" ? noticeTone.error : noticeTone.info
                  }`}
                >
                  {item.kind === "problem" ? <Bug size={12} /> : <Lightbulb size={12} />}
                  {item.kind === "problem" ? "Problém" : "Nápad"}
                </span>
                {item.status === "done" ? (
                  <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${noticeTone.success}`}>
                    Vyřízeno
                  </span>
                ) : null}
                {item.unread ? (
                  <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-bold text-white">Nepřečtené</span>
                ) : item.awaitsReply && item.username ? (
                  <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${noticeTone.warning}`}>
                    Čeká na odpověď
                  </span>
                ) : null}
                <span className="text-ink-muted">
                  {[
                    item.authorName ?? "Bez přihlášení",
                    item.username && item.username !== item.authorName ? item.username : null,
                    item.contact,
                    platformLabel(item.platform),
                    dateTime.format(new Date(item.createdAt)),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </div>
              <p className="whitespace-pre-line break-words text-ink">{item.message}</p>
              <div aria-label="Priorita" className="flex flex-wrap items-center gap-1.5" role="group">
                <span className="mr-1 text-xs font-semibold text-ink-muted">Priorita</span>
                {priorities.map(({ label, tone, value }) => (
                  <button
                    aria-pressed={item.priority === value}
                    className={`inline-flex h-7 items-center rounded-full border px-2.5 text-xs font-semibold transition disabled:opacity-60 ${
                      item.priority === value ? tone : "border-transparent text-ink-soft hover:border-line-strong hover:text-ink"
                    }`}
                    disabled={busyId === item.id}
                    key={value}
                    onClick={() => (item.priority === value ? undefined : void change(item.id, { priority: value }))}
                    type="button"
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-accent px-3 text-xs font-semibold text-white transition hover:bg-accent-hover"
                  onClick={() => setChat(item.id)}
                  type="button"
                >
                  <MessageCircle size={14} />
                  {!item.username ? "Otevřít" : item.messageCount > 0 ? `Chat (${item.messageCount})` : "Odepsat"}
                </button>
                <button
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line-strong px-3 text-xs font-semibold text-ink transition hover:border-accent hover:bg-subtle disabled:opacity-60"
                  disabled={busyId === item.id}
                  onClick={() => void change(item.id, { status: item.status === "done" ? "new" : "done" })}
                  type="button"
                >
                  {item.status === "done" ? <RotateCcw size={14} /> : <Check size={14} />}
                  {item.status === "done" ? "Znovu otevřít" : "Vyřízeno"}
                </button>
                <button
                  className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-busy-ink transition hover:bg-busy disabled:opacity-60"
                  disabled={busyId === item.id}
                  onClick={() => setDeleting(item)}
                  type="button"
                >
                  <Trash2 size={14} />
                  Smazat
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <FeedbackChat id={chat} onClose={() => setChat(null)} />
      <ConfirmDialog
        confirmLabel="Smazat"
        isBusy={Boolean(deleting && busyId === deleting.id)}
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && void remove(deleting)}
        open={deleting !== null}
        title="Smazat zprávu?"
      >
        Zmizí natrvalo i s chatem, také odesílateli. Když je jen vyřízená, stačí Vyřízeno.
      </ConfirmDialog>
    </section>
  );
}
