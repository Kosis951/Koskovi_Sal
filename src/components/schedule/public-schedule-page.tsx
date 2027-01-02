"use client";

import { CalendarPlus, CalendarX2, Pencil, Send, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { LoginForm } from "@/components/dashboard/login-form";
import { useNow } from "@/components/dashboard/use-now";
import { LessonsSubnav } from "@/components/lessons/lessons-subnav";
import { ScheduleView, type ScheduleLesson } from "@/components/schedule/schedule-view";
import { changeSignUp, LessonCard, SignUpForm } from "@/components/schedule/sign-up";
import {
  LessonPicker,
  optionKey,
  SwapForm,
  SwapsCard,
  swapWishText,
  type LessonOption,
} from "@/components/schedule/swaps";
import { WaitlistCard } from "@/components/schedule/waitlist";
import { TrainerCards } from "@/components/schedule/trainer-card";
import { AppHeader, type HeaderSession } from "@/components/ui/app-header";
import { Sheet } from "@/components/ui/sheet";
import { buttonPrimary, chipClass, eyebrow, noticeTone, pageContainer } from "@/components/ui/styles";
import { loginAdmin, logoutAdmin } from "@/lib/admin-auth-client";
import {
  arriveMinutes,
  cancelUntilKey,
  formatDayKey,
  freeName,
  lessonKey,
  canStillMove,
  lessonRequestKinds,
  scheduleTrainer,
  type LessonRequestKinds,
  type ScheduleDay,
} from "@/lib/public-schedule";
import type { WaitlistView } from "@/lib/schedule-waitlist";
import type { ScheduleSwap } from "@/lib/schedule-swaps-db";

const pragueDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" });
const pragueTime = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", minute: "2-digit", timeZone: "Europe/Prague" });

export type ScheduleTab = {
  days: ScheduleDay[];
  id: number;
  // A hall manager looking at a schedule that is not published yet.
  isDraft: boolean;
  // The others' names are hidden until the first day.
  isMasked: boolean;
  // People sign up for the free times by themselves, for at most so many lessons.
  signup: boolean;
  signupLimit: number | null;
  title: string;
  waitlist: WaitlistView;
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
  signOffKeys,
  signupNames,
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
  // The account's lessons it can still sign off from by itself ("date|start").
  signOffKeys: string[];
  // Whom the account can sign up: the couple, one of them, children.
  signupNames: string[];
}) {
  const router = useRouter();
  const session = initialSession;
  const [tabId, setTabId] = useState(schedules[0]?.id ?? 0);
  const tab = schedules.find((item) => item.id === tabId) ?? schedules[0];
  const days = tab?.days ?? [];
  const isDraft = tab?.isDraft ?? false;
  // Lessons can be asked to be cancelled or moved once published; which of
  // the two depends on the date (lessonRequestKinds).
  const requestsOpen = Boolean(tab) && !isDraft;
  const [pendingKeys, setPendingKeys] = useState(() => new Set(initialPendingKeys));
  // The lesson the request form is open for.
  const [requestLesson, setRequestLesson] = useState<ScheduleLesson | null>(null);
  // The free time the sign-up is open for.
  const [signUpLesson, setSignUpLesson] = useState<ScheduleLesson | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [notice, setNotice] = useState("");
  const [warning, setWarning] = useState("");
  // null: as they came with the page.
  const [changedSwaps, setSwaps] = useState<ScheduleSwap[] | null>(null);
  const swaps = changedSwaps ?? initialSwaps;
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
  const canSignOff = (lesson: ScheduleLesson) => signOffKeys.includes(`${lesson.date}|${lesson.start}`);
  const isSignupOpen = Boolean(tab?.signup) && !isDraft;
  // The times still ahead that somebody has or can have.
  const ahead = days.flatMap((day) =>
    day.rows.filter(
      (row) =>
        day.dateKey && row.start && (row.kind === "free" || row.kind === "lesson") && `${day.dateKey} ${row.start}` > `${todayKey} ${nowTime}`,
    ),
  );
  const heldKeys = new Set(tab?.waitlist.held ?? []);
  const freeCount = days.reduce(
    (sum, day) => sum + day.rows.filter((row) => row.kind === "free" && ahead.includes(row) && !heldKeys.has(`${day.dateKey}|${row.start}`)).length,
    0,
  );

  async function logout() {
    await logoutAdmin();
    setSwaps(null);
    router.refresh();
  }

  async function signIn(username: string, password: string, remember: boolean) {
    try {
      await loginAdmin(username, password, remember);
    } catch (error) {
      return error instanceof Error ? error.message : "Přihlášení se nepodařilo.";
    }

    setSwaps(null);
    router.refresh();

    return null;
  }

  // What changed is read again from the server, with what others did meanwhile.
  function finish(message: string, isProblem = false) {
    setRequestLesson(null);
    setSignUpLesson(null);
    setNotice(isProblem ? "" : message);
    setWarning(isProblem ? message : "");
    router.refresh();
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
              {schedules.length !== 1 ? <h1 className="mt-1 text-2xl font-black sm:text-3xl">{schedules.length > 1 ? "Externí trenéři" : "Externí trenér"}</h1> : null}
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

          {schedules.length > 0 ? <TrainerCards items={schedules} onPick={setTabId} selectedId={tab?.id} /> : null}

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
              {warning ? (
                <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${noticeTone.warning}`} role="alert">
                  {warning}
                </p>
              ) : null}
              {isSignupOpen && now && ahead.length > 0 ? (
                <div className="flex items-start gap-3 rounded-xl border border-accent bg-surface p-4">
                  <CalendarPlus className="mt-0.5 shrink-0 text-accent" size={22} />
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {freeCount > 0 ? `Zapiš se na lekci – volných časů: ${freeCount} z ${ahead.length}` : "Všechny časy jsou obsazené"}
                    </p>
                    <p className="mt-0.5 text-sm font-semibold">Na lekci přijď {arriveMinutes} minut předem.</p>
                    <p className="mt-0.5 text-sm text-ink-muted">
                      {freeCount > 0
                        ? "U volného času klikni na Zapsat se. Kdo dřív přijde, ten ho má."
                        : tab?.waitlist.mine
                          ? ""
                          : "Přidej se mezi náhradníky a když se někdo odepíše, nabídneme ti jeho čas."}
                      {tab?.signupLimit ? ` Každý si může zapsat nejvýš ${tab.signupLimit}×.` : ""}
                      {cancelUntil
                        ? todayKey <= cancelUntil
                          ? ` Odepsat se jde do ${formatDayKey(cancelUntil)}, potom jen do hodiny po zápisu.`
                          : " Odepsat se jde do hodiny po zápisu."
                        : ""}
                      {tab?.isMasked ? " Jména ostatních se ukážou až první den." : ""}
                    </p>
                  </div>
                </div>
              ) : null}
              {isSignupOpen && tab && now && ahead.length > 0 && (freeCount === 0 || tab.waitlist.mine) ? (
                <WaitlistCard
                  key={`nahradnici-${tab.id}`}
                  names={signupNames}
                  onDone={finish}
                  onSignIn={session ? null : () => setIsSigningIn(true)}
                  onTake={(offer) => setSignUpLesson({ ...offer, lessonName: "" })}
                  scheduleId={tab.id}
                  waitlist={tab.waitlist}
                />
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
                  return kinds.cancel || kinds.move || canSwap(lesson) || canSignOff(lesson);
                }}
                days={days}
                heldKeys={heldKeys}
                key={tab?.id}
                mineKeys={mineKeys}
                onRequest={canRequest ? setRequestLesson : undefined}
                onSignUp={isSignupOpen ? setSignUpLesson : undefined}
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

      <Sheet onClose={() => setSignUpLesson(null)} open={signUpLesson !== null} title="Zapsat se na lekci">
        {signUpLesson && tab ? (
          <SignUpForm
            isSignedIn={Boolean(session)}
            key={`${signUpLesson.date}|${signUpLesson.start}`}
            lesson={signUpLesson}
            names={
              tab.waitlist.mine ? [tab.waitlist.mine.name, ...signupNames.filter((name) => name !== tab.waitlist.mine?.name)] : signupNames
            }
            onDone={(message) => finish(message)}
            onTaken={(message) => finish(message, true)}
            scheduleId={tab.id}
            trainer={scheduleTrainer(tab.title).name}
            signIn={signIn}
          />
        ) : null}
      </Sheet>

      <Sheet onClose={() => setIsSigningIn(false)} open={isSigningIn && !session} title="Přihlášení">
        <LoginForm onLogin={signIn} />
      </Sheet>

      <Sheet onClose={() => setRequestLesson(null)} open={requestLesson !== null} title="Zrušit nebo přesunout lekci">
        {requestLesson ? (
          <RequestForm
            days={days}
            signOff={
              tab && canSignOff(requestLesson)
                ? async () => {
                    const result = await changeSignUp("DELETE", tab.id, requestLesson);

                    finish(result.message, !result.ok);
                  }
                : null
            }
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
  signOff,
  swap,
  todayKey,
}: {
  days: ScheduleDay[];
  kinds: LessonRequestKinds;
  lesson: ScheduleLesson;
  nowTime: string;
  onSent: (message: string) => void;
  // Who signed up by themselves can also sign off, without asking anybody.
  signOff: (() => Promise<void>) | null;
  // Swapping with another couple (the own lesson, signed in).
  swap: React.ReactNode;
  todayKey: string;
}) {
  const [kind, setKind] = useState<"cancel" | "move" | "swap">(kinds.cancel || signOff ? "cancel" : kinds.move ? "move" : "swap");
  // Where to move: another couple's lesson picked in the schedule, or a time written by hand.
  const moveOptions: LessonOption[] = days.flatMap((day) =>
    day.dateKey && day.dateKey >= todayKey
      ? day.rows
          .filter(
            (row) =>
              (row.kind === "lesson" || row.kind === "free") &&
              row.start &&
              !(day.dateKey === lesson.date && row.start === lesson.start) &&
              canStillMove(day.dateKey as string, row.start, todayKey, nowTime),
          )
          .map((row) => ({ date: day.dateKey as string, start: row.start as string, text: row.kind === "free" ? freeName : row.text }))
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

    if (kind === "cancel" && signOff) {
      await signOff();
      return;
    }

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
      <LessonCard lesson={lesson} />
      <div className="flex flex-wrap gap-1.5">
        {kinds.cancel || signOff ? (
          <button aria-pressed={kind === "cancel"} className={chipClass(kind === "cancel")} onClick={() => setKind("cancel")} type="button">
            {signOff ? "Odepsat se" : "Zrušit lekci"}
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
      {kind === "cancel" && signOff ? (
        <>
          <p className="text-sm text-ink-muted">Lekce se hned uvolní a může si ji zapsat někdo jiný.</p>
          <button className={`${buttonPrimary} h-11`} disabled={isSending} type="submit">
            <Undo2 size={16} />
            {isSending ? "Odepisuji…" : "Odepsat se z lekce"}
          </button>
        </>
      ) : null}
      {kind === "swap" || (kind === "cancel" && signOff) ? null : (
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
