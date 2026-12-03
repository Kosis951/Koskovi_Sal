"use client";

import {
  CalendarDays,
  CalendarX2,
  ChevronRight,
  ClipboardList,
  GraduationCap,
  Megaphone,
  Pencil,
  Pin,
  Plus,
  Tent,
  Trash2,
  type LucideIcon,
  BellRing,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { MyCampLink } from "@/components/camps/my-camp-link";
import { StudentsCard } from "@/components/diary/diary-view";
import { AppHeader, type HeaderSession } from "@/components/ui/app-header";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Sheet } from "@/components/ui/sheet";
import { buttonPrimary, chipClass, eyebrow, noticeTone, pageContainer } from "@/components/ui/styles";
import { logoutAdmin } from "@/lib/admin-auth-client";
import { campsSiteUrl } from "@/lib/app-site";
import { can } from "@/lib/permissions";
import {
  announcementHref,
  announcementKinds,
  maxAnnouncementBodyLength,
  maxAnnouncementTitleLength,
  type Announcement,
  type AnnouncementKind,
  type InfoOverview,
} from "@/lib/announcements";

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
        ? `${schedule.title}, ${formatRange(schedule.from, schedule.to)}\nPodívej se, kdy máš lekci.`
        : "Podívej se, kdy máš lekci.",
      kind,
      title: "Je tu rozpis externího trenéra",
    };
  }

  return { ...emptyDraft, kind };
}

type Draft = {
  audience: "all" | "club" | "members";
  body: string;
  id?: string;
  kind: AnnouncementKind;
  pinned: boolean;
  push: boolean;
  title: string;
};

const emptyDraft: Draft = { audience: "all", body: "", kind: "info", pinned: false, push: true, title: "" };

// /info: what goes on in the club, with announcements from its managers.
export function InfoPage({
  initialSession,
  newKind,
  overview,
}: {
  initialSession: HeaderSession;
  newKind?: AnnouncementKind;
  overview: InfoOverview;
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
              <p className={eyebrow}>Co se děje v klubu</p>
              <h1 className="mt-1 text-2xl font-black sm:text-3xl">Info</h1>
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

          {session && can.haveLessonCalendar(session) ? <StudentsCard /> : null}

          <section className="grid gap-2.5" aria-label="Právě teď">
            {overview.schedule ? (
              <NowCard
                href="/rozpis"
                icon={ClipboardList}
                text={formatRange(overview.schedule.from, overview.schedule.to)}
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
          </section>

          {overview.mine.length > 0 ? (
            <section className="grid gap-2.5">
              <h2 className="text-lg font-black">Moje přihlášky</h2>
              {overview.mine.map((item) => (
                <MyCampLink item={item} key={item.token} />
              ))}
            </section>
          ) : null}

          {overview.planned.length > 0 ? (
            <section className="grid gap-2.5">
              <h2 className="text-lg font-black">Plánované akce</h2>
              {overview.planned.map((item, index) => (
                <NowCard
                  // People without an account register on the camps' own site.
                  href={!item.link ? undefined : session || !item.campId ? item.link : `${campsSiteUrl}/#/akce/${item.campId}`}
                  icon={Tent}
                  isWarning={item.isWarning}
                  key={index}
                  text={`${formatRange(item.from, item.to)}\n${item.label}`}
                  title={item.title}
                />
              ))}
            </section>
          ) : null}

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
                          onClick={() => setDraft({ ...item, push: false })}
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
                  item={item}
                  key={item.id}
                />
              ))
            )}
          </section>
        </div>
      </main>

      <Sheet onClose={() => setDraft(null)} open={draft !== null} title={draft?.id ? "Upravit oznámení" : "Nové oznámení"}>
        {draft ? (
          <AnnouncementForm
            initial={draft}
            key={draft.id ?? "new"}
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
  text,
  title,
}: {
  href?: string;
  icon: LucideIcon;
  isWarning?: boolean;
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

function AnnouncementCard({ actions, item }: { actions: ReactNode; item: Announcement }) {
  const Icon = kindIcons[item.kind];
  const href = announcementHref(item.kind);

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
      {href !== "/info" ? (
        <Link className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline" href={href}>
          {item.kind === "schedule" ? "Otevřít rozpis" : item.kind === "lessons" ? "Otevřít lekce" : item.kind === "camp" ? "Přihlášky na soustředění" : "Otevřít kalendář"}
          <ChevronRight size={15} />
        </Link>
      ) : null}
    </article>
  );
}

function AnnouncementForm({ initial, onSaved }: { initial: Draft; onSaved: (message: string) => void }) {
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const set = (change: Partial<Draft>) => setDraft((current) => ({ ...current, ...change }));

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    setError("");

    try {
      const { audience, body, id, kind, pinned, push, title } = draft;
      const response = await fetch(id ? `/api/info/${id}` : "/api/info", {
        body: JSON.stringify({ audience, body, kind, pinned, title, ...(id ? {} : { push }) }),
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
