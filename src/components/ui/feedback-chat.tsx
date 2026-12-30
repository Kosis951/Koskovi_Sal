"use client";

import { Send } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Sheet } from "@/components/ui/sheet";
import { noticeTone } from "@/components/ui/styles";
import type { Feedback, FeedbackMessage } from "@/lib/feedback-db";

// Fired when a ticket was read, written into or changed, so the lists and the
// number in the header follow.
export const feedbackChangeEvent = "koskovi-feedback-change";

const refreshMs = 10_000;

type Ticket = Pick<Feedback, "authorName" | "createdAt" | "id" | "kind" | "message" | "status"> & {
  mine: boolean;
};

type ChatData = { canReply: boolean; feedback: Ticket; messages: FeedbackMessage[] };

const dateTime = new Intl.DateTimeFormat("cs-CZ", {
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  month: "numeric",
  timeZone: "Europe/Prague",
});

// The chat about one problem or idea, for its sender and for the managers.
export function FeedbackChat({ id, onClose }: { id: string | null; onClose: () => void }) {
  return (
    <Sheet onClose={onClose} open={id !== null} title="Chat k hlášení">
      {id ? <Chat id={id} key={id} /> : null}
    </Sheet>
  );
}

function Chat({ id }: { id: string }) {
  const [data, setData] = useState<ChatData | null>(null);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [isSending, setIsSending] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);
  const count = data?.messages.length;

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/feedback/${encodeURIComponent(id)}`, { cache: "no-store" });
      const body = (await response.json().catch(() => ({}))) as ChatData & { message?: string };

      if (response.ok) {
        setData(body);
        setError("");
      } else {
        setError(body.message ?? "Chat se nepodařilo načíst.");
      }
    } catch {
      setError("Chat se nepodařilo načíst, zkontroluj připojení.");
    }
  }, [id]);

  // New messages come by themselves while the chat is on the screen.
  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    const interval = window.setInterval(() => {
      if (!document.hidden) {
        void load();
      }
    }, refreshMs);

    return () => {
      window.clearTimeout(first);
      window.clearInterval(interval);
    };
  }, [load]);

  useEffect(() => {
    if (count !== undefined) {
      endRef.current?.scrollIntoView({ block: "end" });
      window.dispatchEvent(new Event(feedbackChangeEvent));
    }
  }, [count]);

  async function send() {
    const message = text.trim();

    if (!message || isSending) {
      return;
    }

    setIsSending(true);

    try {
      const response = await fetch(`/api/feedback/${encodeURIComponent(id)}/zpravy`, {
        body: JSON.stringify({ message }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      });
      const body = (await response.json().catch(() => ({}))) as { message?: string };

      if (response.ok) {
        setText("");
        await load();
      } else {
        setError(body.message ?? "Zprávu se nepodařilo odeslat.");
      }
    } catch {
      setError("Zprávu se nepodařilo odeslat, zkontroluj připojení.");
    } finally {
      setIsSending(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send();
  }

  // Enter sends, Shift + Enter starts a new line.
  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send();
    }
  }

  if (!data) {
    return error ? (
      <p className={`rounded-lg border px-3 py-2 text-sm ${noticeTone.error}`}>{error}</p>
    ) : (
      <p className="text-sm text-ink-muted">Načítám…</p>
    );
  }

  const { canReply, feedback, messages } = data;

  return (
    <div className="grid gap-3">
      <p className="text-center text-xs text-ink-soft">
        {feedback.kind === "problem" ? "Nahlášený problém" : "Nápad na zlepšení"}
        {feedback.status === "done" ? " · Vyřízeno" : ""}
      </p>
      <Bubble
        authorName={feedback.authorName ?? "Bez přihlášení"}
        createdAt={feedback.createdAt}
        message={feedback.message}
        mine={feedback.mine}
      />
      {messages.map((item) => (
        <Bubble key={item.id} {...item} />
      ))}
      {canReply && messages.length === 0 && feedback.mine ? (
        <p className="text-center text-sm text-ink-muted">Odpověď správce najdeš tady.</p>
      ) : null}
      {feedback.status === "done" && feedback.mine ? (
        <p className="text-center text-sm text-ink-muted">Je to vyřízené. Když napíšeš, znovu se to otevře.</p>
      ) : null}
      {error ? <p className={`rounded-lg border px-3 py-2 text-sm ${noticeTone.error}`}>{error}</p> : null}
      {canReply ? (
        <form
          className="sticky -bottom-4 -mx-5 flex items-end gap-2 border-t border-line bg-surface px-5 py-3"
          onSubmit={handleSubmit}
        >
          <textarea
            aria-label="Zpráva"
            className="field-input max-h-40 min-h-11 flex-1 resize-none py-2 [field-sizing:content]"
            maxLength={2000}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Napiš zprávu…"
            rows={1}
            value={text}
          />
          <button
            aria-label="Odeslat"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-white transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
            disabled={isSending || !text.trim()}
            type="submit"
          >
            <Send size={17} />
          </button>
        </form>
      ) : (
        <p className={`rounded-lg border px-3 py-2 text-sm ${noticeTone.info}`}>
          Tohle přišlo bez přihlášení, odpovědět v aplikaci nejde.
        </p>
      )}
      <div ref={endRef} />
    </div>
  );
}

function Bubble({
  authorName,
  createdAt,
  message,
  mine,
}: Pick<FeedbackMessage, "authorName" | "createdAt" | "message" | "mine">) {
  return (
    <div className={`grid max-w-[85%] gap-1 ${mine ? "justify-self-end" : "justify-self-start"}`}>
      <p className={`text-xs text-ink-soft ${mine ? "text-right" : ""}`}>
        {mine ? "Ty" : authorName} · {dateTime.format(new Date(createdAt))}
      </p>
      <p
        className={`whitespace-pre-line break-words rounded-2xl px-3.5 py-2 text-[15px] ${
          mine ? "justify-self-end bg-accent text-white" : "justify-self-start bg-subtle text-ink"
        }`}
      >
        {message}
      </p>
    </div>
  );
}
