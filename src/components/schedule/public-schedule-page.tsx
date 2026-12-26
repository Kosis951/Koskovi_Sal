"use client";

import { CalendarX2, Clock3, Pencil, Send } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useNow } from "@/components/dashboard/use-now";
import { LessonsSubnav } from "@/components/lessons/lessons-subnav";
import { ScheduleView, type ScheduleLesson } from "@/components/schedule/schedule-view";
import {
  LessonPicker,
  optionKey,
  SwapForm,
  SwapsCard,
  swapWishText,
  type LessonOption,
} from "@/components/schedule/swaps";
import { AppHeader, type HeaderSession } from "@/components/ui/app-header";
import { Sheet } from "@/components/ui/sheet";
import { buttonPrimary, chipClass, eyebrow, noticeTone, pageContainer } from "@/components/ui/styles";
import { logoutAdmin } from "@/lib/admin-auth-client";
import {
  cancelUntilKey,
  formatDayKey,
  lessonKey,
  canStillMove,
  lessonRequestKinds,
  type LessonRequestKinds,
  type ScheduleDay,
} from "@/lib/public-schedule";
import type { ScheduleSwap } from "@/lib/schedule-swaps-db";

const lessonDay = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", weekday: "long" });
const pragueDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" });
const pragueTime = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", minute: "2-digit", timeZone: "Europe/Prague" });

export type ScheduleTab = {
  days: ScheduleDay[];
  id: number;
  // A hall manager looking at a schedule that is not published yet.
  isDraft: boolean;
  title: string;
};

// /rozpis: the visiting trainers' lessons for everyone, without signing in.
// More trainers at once: one tab each.
export function PublicSchedulePage({
  canEdit,
  initialSession,
  initialSwaps,
  mineKeys: mineList,
  pendingKeys: initialPendingKeys,
  schedules,
}: {
  canEdit: boolean;
  initialSession: HeaderSession;
  // The signed-in account's swaps of lessons.
  initialSwaps: ScheduleSwap[];
  // The signed-in account's lessons ("date|start").
  mineKeys: string[];
  // Lessons someone already asked to cancel or move (lessonKey).
  pendingKeys: string[];
  schedules: ScheduleTab[];
}) {
  const [session, setSession] = useState(initialSession);
  const [tabId, setTabId] = useState(schedules[0]?.id ?? 0);
  const tab = schedules.find((item) => item.id === tabId) ?? schedules[0];
  const days = tab?.days ?? [];
  const isDraft = tab?.isDraft ?? false;
  // Lessons can be asked to be cancelled or moved once published; which of
  // the two depends on the date (lessonRequestKinds).
  const requestsOpen = Boolean(tab) && !isDraft;
  const title = tab?.title ?? "Externí trenér";
  const [pendingKeys, setPendingKeys] = useState(() => new Set(initialPendingKeys));
  // The lesson the request form is open for.
  const [requestLesson, setRequestLesson] = useState<ScheduleLesson | null>(null);
  const [notice, setNotice] = useState("");
  const [swaps, setSwaps] = useState(initialSwaps);
  const mineKeys = new Set(mineList);
  const now = useNow();
  const canRequest = !isDraft && requestsOpen && Boolean(now);
  const todayKey = now ? pragueDate.format(now) : "";
  const nowTime = now ? pragueTime.format(now) : "";
  const kindsFor = (lesson: ScheduleLesson) => lessonRequestKinds(days, lesson.date, lesson.start, todayKey, nowTime);
  const isMine = (lesson: ScheduleLesson) => mineKeys.has(`${lesson.date}|${lesson.start}`);
  // The own lesson can be swapped until the day before (with a lesson on a later day, until the day before it).
  const canSwap = (lesson: ScheduleLesson) => Boolean(session) && isMine(lesson) && canStillMove(lesson.date, lesson.start, todayKey, nowTime);
  const cancelUntil = cancelUntilKey(days);

  async function logout() {
    await logoutAdmin();
    setSession(null);
  }

  return (
    <div className="min-h-screen bg-page text-ink">
      <AppHeader activeTab="lessons" onLogout={logout} session={session} />

      <main className={`${pageContainer} py-5 lg:py-8`}>
        <div className="mx-auto grid max-w-5xl grid-cols-1 gap-5 xl:max-w-7xl">
          <LessonsSubnav active="schedule" session={session} />
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="flex items-center gap-3">
                <p className={eyebrow}>Rozpis lekcí</p>
                <span aria-hidden="true" className="brand-stripes w-20" />
              </div>
              <h1 className="mt-1 text-2xl font-black sm:text-3xl">{title}</h1>
            </div>
            {canEdit && session ? (
              <Link
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line-strong px-3.5 text-sm font-semibold text-ink transition hover:border-accent hover:bg-subtle"
                href="/admin/rozpis"
              >
                <Pencil size={14} />
                Upravit
              </Link>
            ) : null}
          </div>

          {schedules.length > 1 ? (
            <div aria-label="Trenér" className="flex flex-wrap gap-1.5" role="tablist">
              {schedules.map((item) => (
                <button
                  aria-selected={item.id === tab?.id}
                  className={chipClass(item.id === tab?.id)}
                  key={item.id}
                  onClick={() => setTabId(item.id)}
                  role="tab"
                  type="button"
                >
                  {item.title}
                  {item.isDraft ? " (koncept)" : ""}
                </button>
              ))}
            </div>
          ) : null}

          {isDraft ? (
            <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${noticeTone.warning}`}>
              Náhled: rozpis zatím není zveřejněný, ostatní ho nevidí.
            </p>
          ) : null}

          {days.length > 0 ? (
            <>
              {notice ? (
                <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${noticeTone.success}`} role="status">
                  {notice}
                </p>
              ) : null}
              <SwapsCard
                onChange={(next, message) => {
                  setSwaps(next);
                  if (message) {
                    setNotice(message);
                  }
                }}
                swaps={swaps}
              />
              <ScheduleView
                canRequest={(lesson) => {
                  const kinds = kindsFor(lesson);
                  return kinds.cancel || kinds.move || canSwap(lesson);
                }}
                days={days}
                key={tab?.id}
                onRequest={canRequest ? setRequestLesson : undefined}
                pendingKeys={pendingKeys}
              />
              {!canRequest ? null : (
                <p className="text-xs text-ink-soft">
                  {cancelUntil && todayKey <= cancelUntil
                    ? `Nemůžeš na lekci? Klikni na křížek u svého řádku: zrušit ji jde do ${formatDayKey(cancelUntil)} (týden před příjezdem trenéra), `
                    : "Zrušit lekci už přes rozpis nejde (šlo týden před příjezdem trenéra). "}
                  o přesun nebo prohození můžeš požádat nejpozději 4 hodiny před lekcí (prohození pak ostatní potvrdí do 2 hodin před) – nemusí ale vyjít. Potom už jen po osobní domluvě s
                  organizátorem.
                </p>
              )}
            </>
          ) : (
            <div className="rounded-xl border border-line bg-surface px-5 py-10 text-center">
              <CalendarX2 className="mx-auto text-ink-soft" size={28} />
              <p className="mt-3 font-semibold text-ink">Není naplánován externí trenér.</p>
              <p className="mt-1 text-sm text-ink-muted">Až přijede externí trenér, objeví se tady jeho lekce.</p>
            </div>
          )}
        </div>
      </main>

      <Sheet onClose={() => setRequestLesson(null)} open={requestLesson !== null} title="Zrušit nebo přesunout lekci">
        {requestLesson ? (
          <RequestForm
            days={days}
            key={lessonKey(requestLesson)}
            kinds={kindsFor(requestLesson)}
            nowTime={nowTime}
            todayKey={todayKey}
            lesson={requestLesson}
            swap={
              canSwap(requestLesson)
                ? (
                    <SwapForm
                      days={days}
                      lesson={requestLesson}
                      mineKeys={mineKeys}
                      nowTime={nowTime}
                      onSent={(next, message) => {
                        if (next) {
                          setSwaps(next);
                        }
                        setRequestLesson(null);
                        setNotice(message);
                      }}
                      todayKey={todayKey}
                    />
                  )
                : null
            }
            onSent={(message) => {
              setPendingKeys((current) => new Set(current).add(lessonKey(requestLesson)));
              setRequestLesson(null);
              setNotice(message);
            }}
          />
        ) : null}
      </Sheet>
    </div>
  );
}

// Asks the hall managers to cancel a lesson or move it; nothing in the
// schedule changes until they do.
function RequestForm({
  days,
  kinds,
  lesson,
  nowTime,
  onSent,
  swap,
  todayKey,
}: {
  days: ScheduleDay[];
  kinds: LessonRequestKinds;
  lesson: ScheduleLesson;
  nowTime: string;
  onSent: (message: string) => void;
  // Swapping with another couple (the own lesson, signed in).
  swap: React.ReactNode;
  todayKey: string;
}) {
  const [kind, setKind] = useState<"cancel" | "move" | "swap">(kinds.cancel ? "cancel" : kinds.move ? "move" : "swap");
  // Where to move: another couple's lesson picked in the schedule, or a time written by hand.
  const moveOptions: LessonOption[] = days.flatMap((day) =>
    day.dateKey && day.dateKey >= todayKey
      ? day.rows
          .filter(
            (row) =>
              row.kind === "lesson" &&
              row.start &&
              !(day.dateKey === lesson.date && row.start === lesson.start) &&
              canStillMove(day.dateKey as string, row.start, todayKey, nowTime),
          )
          .map((row) => ({ date: day.dateKey as string, start: row.start as string, text: row.text }))
      : [],
  );
  const [target, setTarget] = useState<LessonOption | null>(null);
  const [typed, setTyped] = useState("");
  const preferred = target ? swapWishText(target) : typed.trim();
  const [requesterName, setRequesterName] = useState(lesson.lessonName);
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [isSending, setIsSending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsSending(true);

    try {
      const response = await fetch("/api/rozpis/zadosti", {
        body: JSON.stringify({
          date: lesson.date,
          kind,
          lessonName: lesson.lessonName,
          note,
          phone,
          preferred,
          requesterName,
          start: lesson.start,
        }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      });
      const data = (await response.json().catch(() => ({}))) as { message?: string };

      // 409: somebody already asked about this lesson.
      if (response.ok || response.status === 409) {
        onSent(data.message ?? "Žádost je odeslaná.");
      } else {
        setError(data.message ?? "Žádost se nepodařilo odeslat.");
      }
    } finally {
      setIsSending(false);
    }
  }

  return (
    <form className="grid gap-3" onSubmit={handleSubmit}>
      <div className="rounded-lg border border-line bg-subtle p-3">
        <p className="font-semibold text-ink first-letter:uppercase">
          {lessonDay.format(new Date(`${lesson.date}T12:00:00`))}
        </p>
        <p className="flex items-center gap-1.5 text-sm text-ink-muted">
          <Clock3 size={14} />
          {lesson.start}–{lesson.end} · {lesson.lessonName}
        </p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {kinds.cancel ? (
          <button aria-pressed={kind === "cancel"} className={chipClass(kind === "cancel")} onClick={() => setKind("cancel")} type="button">
            Zrušit lekci
          </button>
        ) : null}
        {kinds.move ? (
          <button aria-pressed={kind === "move"} className={chipClass(kind === "move")} onClick={() => setKind("move")} type="button">
            Přesunout na jiný čas
          </button>
        ) : null}
        {swap ? (
          <button aria-pressed={kind === "swap"} className={chipClass(kind === "swap")} onClick={() => setKind("swap")} type="button">
            Prohodit s jiným párem
          </button>
        ) : null}
      </div>
      {kind === "swap" ? swap : null}
      {kind === "swap" ? null : (
        <>
      {!kinds.cancel ? (
        <p className="text-xs text-ink-soft">
          Zrušit lekci už přes rozpis nejde (šlo týden před příjezdem trenéra) – jen po osobní domluvě s organizátorem.
        </p>
      ) : null}
      {kind === "move" ? (
        <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${noticeTone.warning}`}>
          Přesun nemusí jít – záleží na volných časech trenéra. Dokud ho nepotvrdíme, lekce platí.
        </p>
      ) : null}
      {kind === "move" ? (
        <div className="field-label">
          Kam přesunout
          {moveOptions.length ? (
            <>
              <span className="mt-1 block text-xs font-normal text-ink-soft">
                Klikni na lekci, se kterou by ses prohodil/a, nebo dole napiš jiný čas.
              </span>
              <div className="mt-2">
                <LessonPicker
                  onPick={(option) => {
                    setTarget(target && optionKey(target) === optionKey(option) ? null : option);
                    setTyped("");
                  }}
                  options={moveOptions}
                  value={target ? optionKey(target) : ""}
                />
              </div>
            </>
          ) : null}
          <input
            aria-label="Jiný čas"
            className="field-input mt-2"
            maxLength={120}
            onChange={(event) => {
              setTyped(event.target.value);
              setTarget(null);
            }}
            placeholder={moveOptions.length ? "nebo jiný čas, např. pátek po 14:00" : "např. pátek po 14:00"}
            value={typed}
          />
        </div>
      ) : null}
      <label className="field-label">
        Tvoje jméno
        <input
          autoComplete="name"
          className="field-input mt-1"
          maxLength={60}
          onChange={(event) => setRequesterName(event.target.value)}
          required
          value={requesterName}
        />
      </label>
      <label className="field-label">
        Telefon (nepovinné)
        <input
          autoComplete="tel"
          className="field-input mt-1"
          inputMode="tel"
          maxLength={30}
          onChange={(event) => setPhone(event.target.value)}
          placeholder="777 123 456"
          type="tel"
          value={phone}
        />
        <span className="mt-1 block text-xs font-normal text-ink-soft">Ať ti můžeme odpovědět na WhatsApp.</span>
      </label>
      <label className="field-label">
        Poznámka (nepovinné)
        <textarea
          className="field-input mt-1"
          maxLength={300}
          onChange={(event) => setNote(event.target.value)}
          rows={2}
          value={note}
        />
      </label>
      {error ? (
        <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${noticeTone.error}`}>{error}</p>
      ) : null}
      <p className="text-xs text-ink-soft">
        Lekce platí, dokud ti ji nezrušíme nebo nepřesuneme. Žádost uvidí jen správci sálu.
      </p>
      <button className={`${buttonPrimary} h-11`} disabled={isSending || !requesterName.trim() || (kind === "move" && !preferred)} type="submit">
        <Send size={16} />
        {isSending ? "Odesílám…" : "Potvrdit a odeslat"}
      </button>
        </>
      )}
    </form>
  );
}
