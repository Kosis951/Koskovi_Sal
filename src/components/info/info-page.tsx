"use client";

import {
  CalendarDays,
  CalendarX2,
  ChevronRight,
  ClipboardList,
  ExternalLink,
  GraduationCap,
  Megaphone,
  Pencil,
  Pin,
  Plus,
  Tent,
  Trash2,
  Trophy,
  type LucideIcon,
  BellRing,
  Check,
  Vote,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { MyCampsSection } from "@/components/camps/my-camps-section";
import { TeachingLink } from "@/components/camps/teaching-link";
import { TimetableLink } from "@/components/camps/timetable-link";
import { StudentsCard } from "@/components/diary/diary-view";
import { AppHeader, type HeaderSession } from "@/components/ui/app-header";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Sheet } from "@/components/ui/sheet";
import { buttonPrimary, buttonSecondary, chipClass, eyebrow, noticeTone, pageContainer } from "@/components/ui/styles";
import { logoutAdmin } from "@/lib/admin-auth-client";
import { campsSiteUrl } from "@/lib/app-site";
import { can } from "@/lib/permissions";
import {
  announcementHref,
  announcementKinds,
  maxAnnouncementBodyLength,
  maxAnnouncementTitleLength,
  defaultLinkLabel,
  defaultPollLessons,
  dayParts,
  lessonsText,
  maxPollDays,
  maxLinkLabelLength,
  maxLinkLength,
  maxPollLessons,
  maxPollOptionLength,
  maxPollOptions,
  pollPresets,
  type PollSpec,
  type Announcement,
  type AnnouncementKind,
  type AnnouncementLink,
  type AnnouncementPoll,
  type AnnouncementTrainer,
  type InfoOverview,
  timesText,
} from "@/lib/announcements";
import type { CampTeaching, CampTimetableLink } from "@/lib/camps";

const kindIcons: Record<AnnouncementKind, LucideIcon> = {
  camp: Tent,
  hall: CalendarDays,
  info: Megaphone,
  lessons: GraduationCap,
  schedule: ClipboardList,
};

const dayFormat = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", timeZone: "Europe/Prague", weekday: "short" });
const postedFormat = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "long", timeZone: "Europe/Prague", year: "numeric" });

function formatDay(key: string) {
  return dayFormat.format(new Date(`${key}T12:00:00Z`));
}

function formatRange(from: string, to: string) {
  return from === to ? formatDay(from) : `${formatDay(from)} – ${formatDay(to)}`;
}

// What a new announcement starts with.
function draftFor(kind: AnnouncementKind, overview: InfoOverview): Draft {
  if (kind === "schedule") {
    const schedule = overview.schedule;

    return {
      ...emptyDraft,
      body: schedule
        ? `${schedule.title}, ${formatRange(schedule.from, schedule.to)}\n${schedule.signup ? "Vyber si volný čas a zapiš se na lekci." : "Podívej se, kdy máš lekci."}`
        : "Podívej se, kdy máš lekci.",
      kind,
      title: schedule?.signup ? "Zapiš se na lekce k externímu trenérovi" : "Je tu rozpis externího trenéra",
    };
  }

  return { ...emptyDraft, kind };
}

type Draft = {
  audience: "all" | "club" | "members";
  body: string;
  id?: string;
  kind: AnnouncementKind;
  // The button's web address (empty: none) and text.
  link: AnnouncementLink;
  pinned: boolean;
  // The vote's options or interest in lessons; null: none.
  poll: PollSpec | null;
  push: boolean;
  title: string;
  // Whose lessons it opens (the account; empty: the trainers).
  trainer: string;
};

const pollDay = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", weekday: "short" });

const emptyDraft: Draft = {
  audience: "all",
  body: "",
  kind: "info",
  link: { label: "", url: "" },
  pinned: false,
  poll: null,
  push: true,
  title: "",
  trainer: "",
};

// /info: what goes on in the club, with announcements from its managers.
export function InfoPage({
  competitions,
  initialSession,
  newKind,
  overview,
  teaching,
  timetables,
}: {
  // What the competitions' page holds and where the linked couple's entries
  // close soon; null: the account sees only the camps.
  competitions: { closing: string | null; summary: string } | null;
  initialSession: HeaderSession;
  newKind?: AnnouncementKind;
  overview: InfoOverview;
  teaching: CampTeaching[];
  timetables: CampTimetableLink[];
}) {
  const router = useRouter();
  const [session, setSession] = useState(initialSession);
  const [draft, setDraft] = useState<Draft | null>(() => (newKind ? draftFor(newKind, overview) : null));
  const [deleting, setDeleting] = useState<Announcement | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  // An announcement whose notification goes out again (a reminder).
  const [resending, setResending] = useState<Announcement | null>(null);
  const [isResending, setIsResending] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const canEdit = overview.canEdit && Boolean(session);
  const isQuiet = !overview.schedule && overview.today.length === 0;

  // Notifications about competitions lead to /info#souteze; they have their
  // own page.
  useEffect(() => {
    const openCompetitions = () => {
      if (competitions !== null && window.location.hash === "#souteze") {
        router.replace("/info/souteze");
      }
    };

    openCompetitions();
    window.addEventListener("hashchange", openCompetitions);
    return () => window.removeEventListener("hashchange", openCompetitions);
  }, [competitions, router]);

  async function logout() {
    await logoutAdmin();
    setSession(null);
    router.refresh();
  }

  async function remove() {
    if (!deleting) {
      return;
    }

    setIsDeleting(true);

    try {
      const response = await fetch(`/api/info/${deleting.id}`, { method: "DELETE" });
      const data = (await response.json().catch(() => ({}))) as { message?: string };

      setNotice({ ok: response.ok, text: data.message ?? "Smazání se nepodařilo." });
      setDeleting(null);
      router.refresh();
    } finally {
      setIsDeleting(false);
    }
  }

  async function resend() {
    if (!resending) {
      return;
    }

    setIsResending(true);

    try {
      const response = await fetch(`/api/info/${resending.id}`, {
        body: JSON.stringify({ action: "notify" }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      });
      const data = (await response.json().catch(() => ({}))) as { message?: string };

      setNotice({ ok: response.ok, text: data.message ?? "Upozornění se nepodařilo poslat." });
      setResending(null);
    } finally {
      setIsResending(false);
    }
  }

  return (
    <div className="min-h-screen bg-page text-ink">
      <AppHeader activeTab="info" onLogout={logout} session={session} />

      <main className={`${pageContainer} py-5 lg:py-8`}>
        <div className="mx-auto grid max-w-3xl grid-cols-1 gap-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className={eyebrow}>{competitions ? "Co se děje v klubu" : "TK Koškovi"}</p>
              <h1 className="mt-1 text-2xl font-black sm:text-3xl">{competitions ? "Info" : "Soustředění"}</h1>
            </div>
            {canEdit ? (
              <button className={buttonPrimary} onClick={() => setDraft(emptyDraft)} type="button">
                <Plus size={16} />
                Přidat oznámení
              </button>
            ) : null}
          </div>

          {notice ? (
            <p
              className={`rounded-lg border px-3 py-2 text-sm font-semibold ${notice.ok ? noticeTone.success : noticeTone.error}`}
              role="status"
            >
              {notice.text}
            </p>
          ) : null}

          {competitions ? (
            <section className="grid gap-3">
              <h2 className="text-lg font-black">Oznámení</h2>
              {overview.announcements.length === 0 ? (
                <p className="rounded-xl border border-line bg-surface px-5 py-8 text-center text-sm text-ink-muted">
                  Zatím tu žádné oznámení není.
                </p>
              ) : (
                overview.announcements.map((item) => (
                  <AnnouncementCard
                    actions={
                      canEdit ? (
                        <>
                          <button
                            aria-label={`Upravit: ${item.title}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-ink-muted transition hover:bg-subtle hover:text-ink"
                            onClick={() =>
                              setDraft({
                                ...item,
                                link: item.link ?? emptyDraft.link,
                                poll: item.poll?.lessons ? { days: item.poll.days, lessons: item.poll.lessons } : (item.poll?.options ?? null),
                                push: false,
                                trainer: item.trainer?.trainer ?? "",
                              })
                            }
                            type="button"
                          >
                            <Pencil size={16} />
                          </button>
                          <button
                            aria-label={`Poslat znovu upozornění: ${item.title}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-ink-muted transition hover:bg-subtle hover:text-ink"
                            onClick={() => setResending(item)}
                            title="Poslat znovu upozornění"
                            type="button"
                          >
                            <BellRing size={16} />
                          </button>
                          <button
                            aria-label={`Smazat: ${item.title}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-ink-muted transition hover:bg-busy hover:text-busy-ink"
                            onClick={() => setDeleting(item)}
                            type="button"
                          >
                            <Trash2 size={16} />
                          </button>
                        </>
                      ) : null
                    }
                    isSignedIn={Boolean(session)}
                    item={item}
                    key={item.id}
                  />
                ))
              )}
            </section>
          ) : null}

          {session && can.haveLessonCalendar(session) ? <StudentsCard /> : null}

          {competitions ? (
            <section className="grid gap-2.5" aria-label="Právě teď">
              {overview.schedule ? (
                <NowCard
                  href="/rozpis"
                  icon={ClipboardList}
                  text={`${formatRange(overview.schedule.from, overview.schedule.to)}${overview.schedule.signup ? " · zápis na lekce je otevřený" : ""}`}
                  title={overview.schedule.title}
                />
              ) : null}
              {overview.today.length > 0 ? (
                <NowCard
                  href="/"
                  icon={overview.today.every((item) => item.kind === "cancelled") ? CalendarX2 : CalendarDays}
                  text={overview.today
                    .map((item) => `${item.kind === "cancelled" ? "odpadá " : ""}${item.start}–${item.end} ${item.title}`)
                    .join(" · ")}
                  title="Dnes v sále"
                />
              ) : null}
              {isQuiet ? (
                <p className="rounded-xl border border-dashed border-line-strong px-4 py-4 text-sm text-ink-muted">
                  Dnes v sále nic mimořádného a žádný externí trenér se teď nechystá.
                </p>
              ) : null}
              <NowCard
                href="/info/souteze"
                icon={Trophy}
                reminder={competitions.closing && `Končí přihlášky: ${competitions.closing}`}
                text={competitions.summary}
                title="Soutěže"
              />
            </section>
          ) : null}

          {timetables.length > 0 ? (
            <section className="grid gap-2.5">
              <h2 className="text-lg font-black">Rozpis soustředění</h2>
              {timetables.map((item) => (
                <TimetableLink item={item} key={item.id} />
              ))}
            </section>
          ) : null}

          {teaching.length > 0 ? (
            <section className="grid gap-2.5">
              <h2 className="text-lg font-black">Učím na soustředění</h2>
              {teaching.map((item) => (
                <TeachingLink item={item} key={item.token} />
              ))}
            </section>
          ) : null}

          <MyCampsSection hidden={overview.hiddenMine} mine={overview.mine} />

          {overview.planned.length > 0 ? (
            <section className="grid gap-2.5">
              <h2 className="text-lg font-black">Plánované akce</h2>
              {overview.planned.map((item, index) => (
                <NowCard
                  // People without an account register on the camps' own site.
                  href={!item.link ? undefined : session || item.link !== `/soustredeni/${item.campId}` ? item.link : `${campsSiteUrl}/#/akce/${item.campId}`}
                  icon={Tent}
                  isWarning={item.isWarning}
                  key={index}
                  text={`${formatRange(item.from, item.to)}\n${item.label}`}
                  title={item.title}
                />
              ))}
            </section>
          ) : null}
        </div>
      </main>

      <Sheet onClose={() => setDraft(null)} open={draft !== null} title={draft?.id ? "Upravit oznámení" : "Nové oznámení"}>
        {draft ? (
          <AnnouncementForm
            initial={draft}
            key={draft.id ?? "new"}
            trainers={overview.trainers ?? []}
            onSaved={(text) => {
              setDraft(null);
              setNotice({ ok: true, text });
              router.replace("/info");
              router.refresh();
            }}
          />
        ) : null}
      </Sheet>

      <ConfirmDialog
        confirmLabel="Smazat"
        isBusy={isDeleting}
        onCancel={() => setDeleting(null)}
        onConfirm={() => void remove()}
        open={deleting !== null}
        title="Smazat oznámení?"
      >
        {deleting ? `„${deleting.title}“ zmizí z Info všem.` : null}
      </ConfirmDialog>

      <ConfirmDialog
        confirmLabel="Poslat"
        isBusy={isResending}
        onCancel={() => setResending(null)}
        onConfirm={() => void resend()}
        open={resending !== null}
        title="Poslat znovu upozornění?"
      >
        {resending
          ? `„${resending.title}“ přijde znovu jako upozornění do telefonů ${
              resending.audience === "all" ? "všem, kdo je mají zapnutá" : resending.audience === "club" ? "členům klubu" : "přihlášeným"
            }.`
          : null}
      </ConfirmDialog>
    </div>
  );
}

function NowCard({
  href,
  icon: Icon,
  isWarning = false,
  reminder,
  text,
  title,
}: {
  href?: string;
  icon: LucideIcon;
  isWarning?: boolean;
  reminder?: string | null;
  text: string;
  title: string;
}) {
  const content = (
    <>
      <span className="bg-brand-gradient flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white">
        <Icon size={19} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-ink">{title}</span>
        <span className={`block whitespace-pre-line text-sm ${isWarning ? "font-semibold text-busy-ink" : "text-ink-muted"}`}>{text}</span>
        {reminder ? <span className="mt-0.5 block text-sm font-semibold text-cleanup-ink">{reminder}</span> : null}
      </span>
      {href ? <ChevronRight className="shrink-0 text-ink-soft" size={18} /> : null}
    </>
  );
  const className = "flex items-center gap-3 rounded-xl border border-line bg-surface p-3.5";

  return href ? (
    <Link className={`${className} transition hover:border-accent`} href={href}>
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  );
}

// Web addresses in the text are links.
function withLinks(text: string) {
  return text.split(/(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)])/).map((part, index) =>
    index % 2 === 1 ? (
      <a
        className="font-semibold text-accent hover:underline"
        href={part}
        key={index}
        rel="noreferrer noopener"
        target="_blank"
      >
        {part}
      </a>
    ) : (
      part
    ),
  );
}

function AnnouncementCard({ actions, isSignedIn, item }: { actions: ReactNode; isSignedIn: boolean; item: Announcement }) {
  const Icon = kindIcons[item.kind];
  const href = announcementHref(item);

  return (
    <article className={`rounded-xl border bg-surface p-4 sm:p-5 ${item.pinned ? "border-accent" : "border-line"}`}>
      <div className="flex items-start gap-3">
        <Icon className="mt-0.5 shrink-0 text-accent" size={20} />
        <div className="min-w-0 flex-1">
          <h3 className="font-bold text-ink [overflow-wrap:anywhere]">{item.title}</h3>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-ink-soft">
            <time dateTime={item.createdAt}>{postedFormat.format(new Date(item.createdAt))}</time>
            {item.pinned ? (
              <span className="inline-flex items-center gap-1 font-semibold text-accent">
                <Pin size={12} />
                Připnuté
              </span>
            ) : null}
            {item.audience === "members" ? <span>Jen pro přihlášené</span> : null}
            {item.audience === "club" ? <span>Jen TK Koškovi</span> : null}
          </p>
        </div>
        <div className="-mr-1.5 -mt-1.5 flex shrink-0">{actions}</div>
      </div>
      {item.body ? (
        <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-ink-muted [overflow-wrap:anywhere]">
          {withLinks(item.body)}
        </p>
      ) : null}
      {item.poll ? <PollBlock id={item.id} initial={item.poll} isSignedIn={isSignedIn} /> : null}
      {item.link || href !== "/info" ? (
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2.5">
          {item.link ? (
            <a
              className={`${buttonSecondary} h-auto min-h-10 max-w-full py-2 text-center`}
              href={item.link.url}
              rel="noreferrer noopener"
              target="_blank"
            >
              <span className="min-w-0 [overflow-wrap:anywhere]">{item.link.label}</span>
              <ExternalLink className="shrink-0" size={15} />
            </a>
          ) : null}
          {href !== "/info" ? (
            <Link className="inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline" href={href}>
              {item.kind === "schedule"
                ? "Otevřít rozpis"
                : item.kind === "lessons"
                  ? `Otevřít lekce${item.trainer ? `: ${item.trainer.name}` : ""}`
                  : item.kind === "camp"
                    ? "Přihlášky na soustředění"
                    : "Otevřít kalendář"}
              <ChevronRight className="shrink-0" size={15} />
            </Link>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

function AnnouncementForm({
  initial,
  onSaved,
  trainers,
}: {
  initial: Draft;
  onSaved: (message: string) => void;
  trainers: AnnouncementTrainer[];
}) {
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const set = (change: Partial<Draft>) => setDraft((current) => ({ ...current, ...change }));

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    setError("");

    try {
      const { audience, body, id, kind, link, pinned, poll, push, title, trainer } = draft;
      const options = Array.isArray(poll) ? poll.map((option) => option.trim()).filter(Boolean) : poll;
      const response = await fetch(id ? `/api/info/${id}` : "/api/info", {
        body: JSON.stringify({
          audience,
          body,
          kind,
          link: link.url.trim() ? link : null,
          pinned,
          poll: options,
          title,
          trainer: kind === "lessons" && trainer ? trainer : null,
          ...(id ? {} : { push }),
        }),
        headers: { "Content-Type": "application/json" },
        method: id ? "PATCH" : "POST",
      });
      const data = (await response.json().catch(() => ({}))) as { message?: string };

      if (response.ok) {
        onSaved(data.message ?? "Uloženo.");
      } else {
        setError(data.message ?? "Uložení se nepodařilo.");
      }
    } catch {
      setError("Nepodařilo se spojit se serverem.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form className="grid gap-4" onSubmit={save}>
      <div className="grid gap-1.5">
        <p className="field-label">Čeho se týká</p>
        <div className="flex flex-wrap gap-2">
          {announcementKinds.map((kind) => (
            <button
              aria-pressed={draft.kind === kind.value}
              className={chipClass(draft.kind === kind.value)}
              key={kind.value}
              onClick={() => set({ kind: kind.value })}
              type="button"
            >
              {kind.label}
            </button>
          ))}
        </div>
      </div>
      {draft.kind === "lessons" && trainers.length > 0 ? (
        <label className="field-label">
          Čí lekce se otevřou
          <select className="field-input mt-1" onChange={(event) => set({ trainer: event.target.value })} value={draft.trainer}>
            <option value="">Všichni trenéři</option>
            {trainers.map(({ name, trainer }) => (
              <option key={trainer} value={trainer}>
                {name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label className="field-label">
        Nadpis
        <input
          className="field-input mt-1"
          maxLength={maxAnnouncementTitleLength}
          onChange={(event) => set({ title: event.target.value })}
          placeholder="Je tu rozpis externího trenéra"
          required
          value={draft.title}
        />
      </label>
      <label className="field-label">
        Text (nepovinné)
        <textarea
          className="field-input mt-1 leading-relaxed"
          maxLength={maxAnnouncementBodyLength}
          onChange={(event) => set({ body: event.target.value })}
          rows={6}
          value={draft.body}
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="field-label">
          Odkaz na web (nepovinné)
          <input
            autoCapitalize="none"
            autoCorrect="off"
            className="field-input mt-1"
            inputMode="url"
            maxLength={maxLinkLength}
            onChange={(event) => set({ link: { ...draft.link, url: event.target.value } })}
            placeholder="https://…"
            value={draft.link.url}
          />
        </label>
        {draft.link.url.trim() ? (
          <label className="field-label">
            Text tlačítka
            <input
              className="field-input mt-1"
              maxLength={maxLinkLabelLength}
              onChange={(event) => set({ link: { ...draft.link, label: event.target.value } })}
              placeholder={defaultLinkLabel}
              value={draft.link.label}
            />
          </label>
        ) : null}
        <p className="text-xs text-ink-muted sm:col-span-2">Pod oznámením se ukáže jako tlačítko a otevře se v prohlížeči.</p>
      </div>
      <div className="grid gap-1.5">
        <p className="field-label">Kdo ho uvidí</p>
        <div className="flex flex-wrap gap-2">
          {(["all", "members", "club"] as const).map((audience) => (
            <button
              aria-pressed={draft.audience === audience}
              className={chipClass(draft.audience === audience)}
              key={audience}
              onClick={() => set({ audience })}
              type="button"
            >
              {audience === "all" ? "Všichni" : audience === "members" ? "Jen přihlášení" : "Jen TK Koškovi"}
            </button>
          ))}
        </div>
      </div>
      <PollField onChange={(poll) => set({ poll })} value={draft.poll} />
      <CheckField checked={draft.pinned} label="Připnout nahoru" onChange={(pinned) => set({ pinned })} />
      {draft.id ? null : (
        <CheckField
          checked={draft.push}
          label="Poslat upozornění"
          note={
            draft.audience === "club"
              ? "Přijde jen členům TK Koškovi (s aplikací a přihlášeným účtem), kteří mají zapnutá oznámení klubu."
              : draft.audience === "members"
              ? "Přijde na telefony s aplikací a přihlášeným účtem, které mají zapnutá oznámení klubu."
              : "Přijde všem, kdo mají zapnutá oznámení klubu."
          }
          onChange={(push) => set({ push })}
        />
      )}
      {error ? <p className={`rounded-lg border px-3 py-2 text-sm ${noticeTone.error}`}>{error}</p> : null}
      <button className={buttonPrimary} disabled={isSaving || !draft.title.trim()} type="submit">
        {isSaving ? "Ukládám…" : draft.id ? "Uložit" : draft.push ? "Zveřejnit a upozornit" : "Zveřejnit"}
      </button>
    </form>
  );
}

// The vote under an announcement: one tap answers, a tap on one's own answer
// takes it back. Those who write announcements see who answered what.
function PollBlock({ id, initial, isSignedIn }: { id: string; initial: AnnouncementPoll; isSignedIn: boolean }) {
  const [poll, setPoll] = useState(initial);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState("");
  const total = poll.counts.reduce((sum, count) => sum + count, 0);

  async function send(url: string, body: object) {
    setIsSending(true);
    setError("");

    try {
      const response = await fetch(url, {
        body: JSON.stringify(body),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      });
      const data = (await response.json().catch(() => ({}))) as { message?: string; poll?: AnnouncementPoll };

      if (response.ok && data.poll) {
        setPoll(data.poll);
      } else {
        setError(data.message ?? "Hlas se nepodařilo uložit.");
      }
    } catch {
      setError("Nepodařilo se spojit se serverem.");
    } finally {
      setIsSending(false);
    }
  }

  const vote = (choice: number | null) => send(`/api/info/${id}/hlas`, { choice: poll.mine === choice ? null : choice });
  const setTimes = (times: string[]) => send(`/api/info/${id}/hlas`, { choice: poll.mine, times });
  // Those who write the announcements stop the vote or open it again.
  const closeButton = poll.voters ? (
    <button
      className="justify-self-start text-sm font-semibold text-accent hover:underline disabled:opacity-60"
      disabled={isSending}
      onClick={() => void send(`/api/info/${id}`, { action: poll.closed ? "openPoll" : "closePoll" })}
      type="button"
    >
      {poll.closed ? "Znovu otevřít hlasování" : "Ukončit hlasování (odpovědi zůstanou)"}
    </button>
  ) : null;

  if (poll.lessons) {
    return (
      <LessonsPoll
        closeButton={closeButton}
        error={error}
        isSending={isSending}
        isSignedIn={isSignedIn}
        onTimes={(times) => void setTimes(times)}
        onVote={(choice) => void vote(choice)}
        poll={poll}
      />
    );
  }

  return (
    <div className="mt-4 grid gap-2">
      <div className="flex flex-wrap gap-2">
        {poll.options.map((option, index) => {
          const isMine = poll.mine === index;

          return (
            <button
              aria-pressed={isMine}
              className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition disabled:opacity-60 ${
                isMine
                  ? "border-accent bg-accent text-white"
                  : "border-line-strong bg-surface text-ink hover:border-accent"
              }`}
              disabled={!isSignedIn || isSending || poll.closed}
              key={option}
              onClick={() => void vote(index)}
              title={isMine ? "Klepnutím hlas zrušíš" : undefined}
              type="button"
            >
              {isMine ? <Check size={15} /> : null}
              {option}
              <span className={`rounded-full px-2 text-xs ${isMine ? "bg-white/20" : "bg-subtle text-ink-muted"}`}>
                {poll.counts[index] ?? 0}
              </span>
            </button>
          );
        })}
      </div>
      <p className="text-xs text-ink-soft">
        {poll.closed
          ? `Hlasování je ukončené. Hlasovalo ${total}.`
          : !isSignedIn
          ? "Hlasovat můžeš po přihlášení."
          : poll.mine !== null
            ? "Tvůj hlas je uložený. Změnit ho můžeš kdykoli."
            : `Hlasovalo ${total}.`}
      </p>
      {error ? <p className={`rounded-lg border px-3 py-2 text-sm ${noticeTone.error}`}>{error}</p> : null}
      {poll.voters ? (
        <details className="rounded-lg border border-line bg-subtle px-3 py-2 text-sm">
          <summary className="cursor-pointer font-semibold text-ink">Kdo hlasoval ({poll.voters.length})</summary>
          <div className="mt-2 grid gap-2">
            {poll.options.map((option, index) => {
              const names = poll.voters!.filter((voter) => voter.choice === index).map((voter) => voter.name);

              return (
                <p className="text-ink-muted" key={option}>
                  <span className="font-semibold text-ink">{option} ({names.length}):</span>{" "}
                  {names.length > 0 ? names.join(", ") : "nikdo"}
                </p>
              );
            })}
          </div>
        </details>
      ) : null}
      {closeButton}
    </div>
  );
}

// Interest in lessons (a visiting trainer): "Mám zájem" and how many lessons;
// those who write announcements see who wants how many, and the total.
function LessonsPoll({
  closeButton,
  error,
  isSending,
  isSignedIn,
  onTimes,
  onVote,
  poll,
}: {
  closeButton: ReactNode;
  error: string;
  isSending: boolean;
  isSignedIn: boolean;
  onTimes: (times: string[]) => void;
  onVote: (choice: number | null) => void;
  poll: AnnouncementPoll;
}) {
  const max = poll.lessons ?? 1;
  const mine = poll.mine === null ? 0 : poll.mine + 1;
  const people = poll.people ?? poll.counts.reduce((sum, count) => sum + count, 0);
  const stepButton =
    "inline-flex h-10 w-10 items-center justify-center rounded-full border border-line-strong bg-surface text-lg font-bold text-ink transition hover:border-accent disabled:opacity-40";

  return (
    <div className="mt-4 grid gap-2 rounded-xl border border-line bg-subtle p-3">
      {poll.closed ? (
        <p className="text-sm font-semibold text-ink">
          Zájem se už nesbírá.{mine > 0 ? ` Máš zapsáno: ${lessonsText(mine)}.` : ""}
        </p>
      ) : mine === 0 ? (
        <button
          className="inline-flex min-h-10 items-center justify-center gap-2 justify-self-start rounded-full bg-accent px-5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
          disabled={!isSignedIn || isSending}
          onClick={() => onVote(0)}
          type="button"
        >
          <Check size={15} />
          Mám zájem
        </button>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent">
            <Check size={15} /> Mám zájem
          </span>
          <div className="flex items-center gap-2">
            <button
              aria-label="O lekci méně"
              className={stepButton}
              disabled={isSending || mine <= 1}
              onClick={() => onVote(mine - 2)}
              type="button"
            >
              −
            </button>
            <span className="min-w-20 text-center text-sm font-bold text-ink">{lessonsText(mine)}</span>
            <button
              aria-label="O lekci víc"
              className={stepButton}
              disabled={isSending || mine >= max}
              onClick={() => onVote(mine)}
              type="button"
            >
              +
            </button>
          </div>
          <button
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line-strong bg-surface px-4 text-sm font-semibold text-busy-ink transition hover:border-busy-ink disabled:opacity-60"
            disabled={isSending}
            onClick={() => onVote(null)}
            type="button"
          >
            <X size={15} />
            Zrušit zájem
          </button>
        </div>
      )}
      {mine > 0 && poll.days?.length ? (
        <LessonTimes
          days={poll.days}
          isDisabled={isSending || Boolean(poll.closed)}
          onChange={onTimes}
          times={poll.myTimes ?? []}
        />
      ) : null}
      <p className="text-xs text-ink-soft">
        {!isSignedIn && !poll.closed
          ? "Zájem můžeš dát po přihlášení."
          : `Zájem má ${people} ${people === 1 ? "člověk" : people >= 2 && people <= 4 ? "lidi" : "lidí"}, dohromady ${lessonsText(poll.totalLessons ?? 0)}.${
              mine > 0 && !poll.closed ? " Počet lekcí můžeš kdykoli změnit." : ""
            }`}
      </p>
      {poll.partner && !poll.closed ? (
        <p className="text-xs text-ink-soft">Zájem platí pro vás oba, jako partnera/ku máš: {poll.partner}.</p>
      ) : null}
      {error ? <p className={`rounded-lg border px-3 py-2 text-sm ${noticeTone.error}`}>{error}</p> : null}
      {poll.voters ? (
        <details className="rounded-lg border border-line bg-surface px-3 py-2 text-sm">
          <summary className="cursor-pointer font-semibold text-ink">
            Kdo má zájem ({poll.voters.length}) · {lessonsText(poll.totalLessons ?? 0)}
          </summary>
          <ul className="mt-2 grid gap-1">
            {[...poll.voters]
              .sort((a, b) => b.choice - a.choice || a.name.localeCompare(b.name, "cs"))
              .map((voter) => (
                <li className="flex justify-between gap-3 text-ink-muted" key={voter.name}>
                  <span className="text-ink">
                    {voter.name}
                    {voter.times?.length ? <span className="block text-xs text-ink-muted">může {timesText(voter.times)}</span> : null}
                  </span>
                  <span className="font-semibold">{lessonsText(voter.choice + 1)}</span>
                </li>
              ))}
          </ul>
        </details>
      ) : null}
      {closeButton}
    </div>
  );
}

// When one can come: a tap on a part of a day adds it or takes it out; none
// picked means any time.
function LessonTimes({
  days,
  isDisabled,
  onChange,
  times,
}: {
  days: string[];
  isDisabled: boolean;
  onChange: (times: string[]) => void;
  times: string[];
}) {
  return (
    <div className="grid gap-1.5 border-t border-line pt-2">
      <p className="text-sm font-semibold text-ink">Kdy můžu</p>
      {days.map((day) => (
        <div className="flex flex-wrap items-center gap-2" key={day}>
          <span className="w-20 text-sm text-ink">{pollDay.format(new Date(`${day}T12:00:00`))}</span>
          {dayParts.map((part) => {
            const time = `${day}:${part.value}`;
            const isOn = times.includes(time);

            return (
              <button
                aria-pressed={isOn}
                className={`${chipClass(isOn)} disabled:opacity-60`}
                disabled={isDisabled}
                key={time}
                onClick={() => onChange(isOn ? times.filter((item) => item !== time) : [...times, time])}
                type="button"
              >
                {part.label}
              </button>
            );
          })}
        </div>
      ))}
      <p className="text-xs text-ink-soft">
        {times.length === 0 ? "Nic nevybráno: můžeš kdykoli." : "Lekci ti dáme jen v době, kterou máš vybranou."}
      </p>
    </div>
  );
}

// The days the trainer comes, for „Kdy můžu“.
function PollDays({ days, onChange }: { days: string[]; onChange: (days: string[]) => void }) {
  return (
    <div className="grid gap-2">
      <label className="flex flex-wrap items-center gap-2 text-sm text-ink">
        Dny, kdy trenér učí
        <input
          className="field-input min-h-10 w-44"
          disabled={days.length >= maxPollDays}
          onChange={(event) => {
            const day = event.target.value;

            // Typing a year goes through years like 0002.
            if (day >= "2020" && !days.includes(day)) {
              onChange([...days, day].sort());
            }
          }}
          type="date"
          value=""
        />
      </label>
      {days.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {days.map((day) => (
            <button
              aria-label={`Odebrat den ${pollDay.format(new Date(`${day}T12:00:00`))}`}
              className={chipClass(true)}
              key={day}
              onClick={() => onChange(days.filter((item) => item !== day))}
              type="button"
            >
              {pollDay.format(new Date(`${day}T12:00:00`))}
              <X className="ml-1.5" size={14} />
            </button>
          ))}
        </div>
      ) : null}
      <p className="text-xs text-ink-muted">
        Lidi si u nich vyberou, jestli můžou dopoledne nebo odpoledne, a Doplnit zájemce v rozpisu se toho drží. Bez dnů se na to neptáme.
      </p>
    </div>
  );
}

// Whether the announcement has a vote, and its options (a preset, own ones or
// interest in lessons).
function PollField({ onChange, value }: { onChange: (value: PollSpec | null) => void; value: PollSpec | null }) {
  const lessons = value && !Array.isArray(value) ? value.lessons : null;
  const days = value && !Array.isArray(value) ? (value.days ?? []) : [];
  const preset = Array.isArray(value) ? pollPresets.findIndex((item) => item.join("|") === value.join("|")) : -1;
  const [isOwn, setIsOwn] = useState(Array.isArray(value) && preset === -1);

  return (
    <div className="grid gap-2 rounded-lg border border-line bg-subtle p-3">
      <p className="flex items-center gap-2 text-sm font-semibold text-ink">
        <Vote size={16} />
        Hlasování
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          aria-pressed={value === null}
          className={chipClass(value === null)}
          onClick={() => {
            setIsOwn(false);
            onChange(null);
          }}
          type="button"
        >
          Bez hlasování
        </button>
        <button
          aria-pressed={lessons !== null}
          className={chipClass(lessons !== null)}
          onClick={() => {
            setIsOwn(false);
            onChange({ days, lessons: lessons ?? defaultPollLessons });
          }}
          type="button"
        >
          Zájem o lekce
        </button>
        {pollPresets.map((options, index) => (
          <button
            aria-pressed={!isOwn && preset === index}
            className={chipClass(!isOwn && preset === index)}
            key={options.join("|")}
            onClick={() => {
              setIsOwn(false);
              onChange(options);
            }}
            type="button"
          >
            {options.join(" / ")}
          </button>
        ))}
        <button
          aria-pressed={isOwn}
          className={chipClass(isOwn)}
          onClick={() => {
            setIsOwn(true);
            onChange(Array.isArray(value) && value.length >= 2 ? value : ["", ""]);
          }}
          type="button"
        >
          Vlastní možnosti
        </button>
      </div>
      {lessons !== null ? (
        <label className="flex flex-wrap items-center gap-2 text-sm text-ink">
          Nejvýš lekcí na člověka
          <select
            className="field-input min-h-10 w-24"
            onChange={(event) => onChange({ days, lessons: Number(event.target.value) })}
            value={lessons}
          >
            {Array.from({ length: maxPollLessons }, (_, index) => index + 1).map((count) => (
              <option key={count} value={count}>
                {count}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {lessons !== null ? <PollDays days={days} onChange={(next) => onChange({ days: next, lessons })} /> : null}
      {isOwn && Array.isArray(value) ? (
        <div className="grid gap-2">
          {value.map((option, index) => (
            <div className="flex items-center gap-2" key={index}>
              <input
                aria-label={`Možnost ${index + 1}`}
                className="field-input min-h-10 flex-1"
                maxLength={maxPollOptionLength}
                onChange={(event) => onChange(value.map((item, other) => (other === index ? event.target.value : item)))}
                placeholder={`Možnost ${index + 1}`}
                value={option}
              />
              {value.length > 2 ? (
                <button
                  aria-label={`Odebrat možnost ${index + 1}`}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-ink-muted hover:bg-surface"
                  onClick={() => onChange(value.filter((_, other) => other !== index))}
                  type="button"
                >
                  <X size={16} />
                </button>
              ) : null}
            </div>
          ))}
          {value.length < maxPollOptions ? (
            <button
              className="inline-flex items-center gap-1 justify-self-start text-sm font-semibold text-accent hover:underline"
              onClick={() => onChange([...value, ""])}
              type="button"
            >
              <Plus size={15} />
              Přidat možnost
            </button>
          ) : null}
        </div>
      ) : null}
      {lessons !== null ? (
        <p className="text-xs text-ink-muted">
          Lidi kliknou „Mám zájem“ a vyberou počet lekcí. Kdo kolik chce a součet lekcí vidíš ty a ostatní, kdo píšou
          oznámení.
        </p>
      ) : value ? (
        <p className="text-xs text-ink-muted">
          Hlasovat můžou přihlášení, kdo oznámení vidí. Počty vidí všichni, kdo jak hlasoval jen ty a ostatní, kdo píšou oznámení.
        </p>
      ) : null}
    </div>
  );
}

function CheckField({
  checked,
  label,
  note,
  onChange,
}: {
  checked: boolean;
  label: string;
  note?: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-start gap-3 rounded-lg border border-line bg-subtle p-3 text-sm font-semibold text-ink">
      <input
        checked={checked}
        className="mt-0.5 h-4 w-4 accent-[var(--k-brand)]"
        onChange={(event) => onChange(event.target.checked)}
        type="checkbox"
      />
      <span>
        {label}
        {note ? <span className="mt-0.5 block text-xs font-normal text-ink-muted">{note}</span> : null}
      </span>
    </label>
  );
}
