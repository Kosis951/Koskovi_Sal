"use client";

import { CalendarCheck, Clock3, LogIn } from "lucide-react";
import { useState, type FormEvent } from "react";
import { LoginForm } from "@/components/dashboard/login-form";
import type { ScheduleLesson } from "@/components/schedule/schedule-view";
import { buttonPrimary, chipClass, noticeTone } from "@/components/ui/styles";
import { arriveMinutes } from "@/lib/public-schedule";

const lessonDay = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", weekday: "long" });

// Signs the account up for a free time (POST) or off again (DELETE); the
// message is what to show.
export async function changeSignUp(
  method: "DELETE" | "POST",
  scheduleId: number,
  lesson: Pick<ScheduleLesson, "date" | "start">,
  name?: string,
) {
  try {
    const response = await fetch("/api/rozpis/zapis", {
      body: JSON.stringify({ date: lesson.date, id: scheduleId, name, start: lesson.start }),
      headers: { "Content-Type": "application/json" },
      method,
    });
    const data = (await response.json().catch(() => ({}))) as { message?: string };

    return { isTaken: response.status === 409, message: data.message ?? (response.ok ? "Hotovo." : "Nepovedlo se to. Zkus to znovu."), ok: response.ok };
  } catch {
    return { isTaken: false, message: "Nepovedlo se to, zkontroluj připojení.", ok: false };
  }
}

export function LessonCard({ lesson, trainer }: { lesson: ScheduleLesson; trainer?: string }) {
  return (
    <div className="rounded-lg border border-line bg-subtle p-3">
      {trainer ? <p className="text-lg font-black text-ink">{trainer}</p> : null}
      <p className="font-semibold text-ink first-letter:uppercase">{lessonDay.format(new Date(`${lesson.date}T12:00:00`))}</p>
      <p className="flex items-center gap-1.5 text-sm text-ink-muted">
        <Clock3 size={14} />
        {lesson.start}–{lesson.end}
        {lesson.lessonName ? ` · ${lesson.lessonName}` : ""}
      </p>
    </div>
  );
}

function ArriveEarly() {
  return (
    <p className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm font-semibold ${noticeTone.info}`}>
      <Clock3 className="mt-0.5 shrink-0" size={16} />
      Na lekci přijď {arriveMinutes} minut předem.
    </p>
  );
}

export function SignUpForm({
  isSignedIn,
  lesson,
  names,
  onDone,
  onTaken,
  scheduleId,
  signIn,
  trainer,
}: {
  isSignedIn: boolean;
  lesson: ScheduleLesson;
  // Whom the account can sign up with one click: the couple, one of them, children.
  names: string[];
  onDone: (message: string) => void;
  // Somebody was faster, or the sign-up is closed.
  onTaken: (message: string) => void;
  scheduleId: number;
  signIn: (username: string, password: string, remember: boolean) => Promise<string | null>;
  // Whose lesson it is.
  trainer: string;
}) {
  // null: the first of the names.
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [isSending, setIsSending] = useState(false);
  const name = typed ?? names[0] ?? "";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsSending(true);

    const result = await changeSignUp("POST", scheduleId, lesson, name);

    setIsSending(false);

    if (result.ok) {
      onDone(result.message);
    } else if (result.isTaken) {
      onTaken(result.message);
    } else {
      setError(result.message);
    }
  }

  if (!isSignedIn) {
    return (
      <div className="grid gap-3">
        <LessonCard lesson={{ ...lesson, lessonName: "" }} trainer={trainer} />
        <ArriveEarly />
        <p className="flex items-start gap-2 text-sm text-ink-muted">
          <LogIn className="mt-0.5 shrink-0 text-accent" size={16} />
          Na lekci se zapíšeš se svým účtem TK Koškovi. Pak ji máš v rozpisu zvýrazněnou a aplikace ti ji hodinu předem připomene.
        </p>
        <LoginForm onLogin={signIn} />
      </div>
    );
  }

  return (
    <form className="grid gap-3" onSubmit={submit}>
      <LessonCard lesson={{ ...lesson, lessonName: "" }} trainer={trainer} />
      <ArriveEarly />
      {names.length > 1 ? (
        <div className="field-label">
          Koho zapsat
          <div className="mt-1 flex flex-wrap gap-1.5">
            {names.map((option) => (
              <button
                aria-pressed={option === name}
                className={chipClass(option === name)}
                key={option}
                onClick={() => setTyped(option)}
                type="button"
              >
                {option}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <label className="field-label">
        Jméno v rozpisu
        <input
          className="field-input mt-1"
          maxLength={60}
          onChange={(event) => setTyped(event.target.value)}
          placeholder="Jan Novák / Eva Dvořáková"
          required
          value={name}
        />
        <span className="mt-1 block text-xs font-normal text-ink-soft">Jdete v páru? Napiš obě jména, třeba „Jan Novák / Eva Dvořáková“.</span>
      </label>
      {error ? <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${noticeTone.error}`}>{error}</p> : null}
      <button className={`${buttonPrimary} h-11`} disabled={isSending || !name.trim()} type="submit">
        <CalendarCheck size={16} />
        {isSending ? "Zapisuji…" : "Zapsat se na lekci"}
      </button>
    </form>
  );
}
