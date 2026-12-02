"use client";

import { CalendarClock, ChevronLeft, MessageSquareText, NotebookPen, Pencil, Plus, Trash2, UsersRound } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { buttonPrimary, buttonSecondary, chipClass, noticeTone } from "@/components/ui/styles";
import { formatCampDay, plural } from "@/lib/camps";
import {
  diaryKinds,
  diaryStyles,
  kindLabel,
  maxDiaryNoteLength,
  shareText,
  styleLabel,
  weekStart,
  type DiaryEntry,
  type DiaryItem,
  type DiaryKind,
  type DiaryStats,
  type DiaryStyle,
} from "@/lib/diary";

type Person = { name: string; username: string };

export type Diary = {
  couple: { isMember: boolean; key: string; members: string[]; name: string };
  entries: DiaryEntry[];
  stats: DiaryStats;
  toLog: DiaryItem[];
  trainerOptions: Person[];
  trainers: Person[];
  upcoming: DiaryItem[];
  username: string;
};

type Draft = {
  date: string;
  id?: number;
  intensity: number;
  kind: DiaryKind;
  minutes: number;
  note: string;
  source?: string;
  style: DiaryStyle;
};

function todayKey() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" }).format(new Date());
}

function duration(item: DiaryItem) {
  const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

  return item.start && item.end ? Math.max(toMinutes(item.end) - toMinutes(item.start), 0) : 0;
}

export function hours(minutes: number) {
  return minutes >= 60 ? `${Math.round((minutes / 60) * 10) / 10} h`.replace(".", ",") : `${minutes} min`;
}

// The couple's training diary: what they trained and how hard, what the
// trainers planned, and the lessons and camps they have.
export function DiaryView({ coupleKey, isTrainer = false }: { coupleKey: string | null; isTrainer?: boolean }) {
  const [diary, setDiary] = useState<Diary | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleting, setDeleting] = useState<DiaryEntry | null>(null);
  const [isChoosing, setIsChoosing] = useState(false);
  const query = coupleKey ? `?par=${encodeURIComponent(coupleKey)}` : "";

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/denik${query}`, { cache: "no-store" });
      const data = (await response.json().catch(() => ({}))) as Diary & { message?: string };

      if (response.ok) {
        setDiary(data);
        setError("");
      } else {
        setError(data.message ?? "Deník se nepodařilo načíst.");
      }
    } catch {
      setError("Nepodařilo se spojit se serverem.");
    }
  }, [query]);

  useEffect(() => {
    const timeout = window.setTimeout(() => void load(), 0);

    return () => window.clearTimeout(timeout);
  }, [load]);

  async function send(method: "DELETE" | "POST" | "PUT", path: string, body?: object) {
    const response = await fetch(path, {
      body: body ? JSON.stringify(body) : undefined,
      headers: { "Content-Type": "application/json" },
      method,
    });
    const data = (await response.json().catch(() => ({}))) as Partial<Diary> & { message?: string };

    if (response.ok && data.entries) {
      setDiary(data as Diary);
    }

    setNotice({ ok: response.ok, text: data.message ?? "Nepovedlo se." });

    return response.ok;
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!draft) {
      return;
    }

    const { id, ...entry } = draft;
    const isDone = await send(id ? "PUT" : "POST", id ? `/api/denik/${id}` : "/api/denik", {
      entry,
      par: coupleKey ?? undefined,
    });

    if (isDone) {
      setDraft(null);
    }
  }

  // A trainer without a partner has the students above.
  if (error && isTrainer && !coupleKey) {
    return null;
  }

  if (error) {
    return (
      <section className="rounded-xl border border-line bg-surface p-5">
        <p className="font-semibold">{error}</p>
        {coupleKey ? null : (
          <Link className={`${buttonSecondary} mt-3`} href="/profil#partner">
            Propojit s partnerem
          </Link>
        )}
      </section>
    );
  }

  if (!diary) {
    return <p className="text-sm text-ink-muted">Načítám…</p>;
  }

  const { stats } = diary;
  const weeks = groupByWeek(diary.entries);
  const maxWeek = Math.max(...stats.weeks.map((week) => week.minutes), 1);

  return (
    <div className="grid grid-cols-1 gap-4">
      <section className="rounded-xl border border-line bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-black">{diary.couple.name}</h2>
            <p className="mt-0.5 text-sm text-ink-muted">
              {diary.trainers.length > 0
                ? `Vidí i: ${diary.trainers.map((trainer) => trainer.name).join(", ")}`
                : "Deník vidíte jen vy dva."}
            </p>
          </div>
          {diary.couple.isMember ? (
            <button className={buttonSecondary} onClick={() => setIsChoosing((current) => !current)} type="button">
              <UsersRound size={15} />
              Trenéři
            </button>
          ) : null}
        </div>
        {isChoosing ? (
          <TrainerChoice
            chosen={diary.trainers.map((trainer) => trainer.username)}
            onSave={async (trainers) => {
              if (await send("PUT", "/api/denik/treneri", { trainers })) {
                setIsChoosing(false);
              }
            }}
            options={diary.trainerOptions}
          />
        ) : null}
      </section>

      <section className="rounded-xl border border-line bg-surface p-4 sm:p-5">
        <h2 className="text-lg font-black">Poslední 4 týdny</h2>
        <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Tréninkových jednotek" value={String(stats.units)} />
          <Stat label="Čas" value={hours(stats.minutes)} />
          <Stat label="Průměrná náročnost" value={stats.averageIntensity ? `${String(stats.averageIntensity).replace(".", ",")} / 10` : "–"} />
          <Stat label="Zátěž (min × náročnost)" value={stats.load ? new Intl.NumberFormat("cs-CZ").format(stats.load) : "–"} />
        </dl>
        {stats.stt + stats.lat > 0 ? (
          <div className="mt-4">
            <div className="flex h-3 overflow-hidden rounded-full bg-subtle">
              <span className="bg-accent" style={{ width: `${(stats.stt / (stats.stt + stats.lat)) * 100}%` }} />
              <span className="bg-event-line" style={{ width: `${(stats.lat / (stats.stt + stats.lat)) * 100}%` }} />
            </div>
            <p className="mt-1.5 text-sm font-semibold">{shareText(stats)}</p>
          </div>
        ) : null}
        <div className="mt-4 grid grid-cols-8 items-end gap-1.5" aria-label="Minuty po týdnech">
          {stats.weeks.map((week) => (
            <div className="grid gap-1 text-center" key={week.start} title={`${formatCampDay(week.start)}: ${week.units} jednotek, ${hours(week.minutes)}`}>
              <div className="flex h-20 flex-col-reverse overflow-hidden rounded-md bg-subtle">
                <span className="bg-accent" style={{ height: `${(week.stt / maxWeek) * 100}%` }} />
                <span className="bg-event-line" style={{ height: `${(week.lat / maxWeek) * 100}%` }} />
                <span className="bg-line-strong" style={{ height: `${((week.minutes - week.stt - week.lat) / maxWeek) * 100}%` }} />
              </div>
              <span className="text-[11px] text-ink-muted">{week.units}×</span>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-ink-muted">
          Sloupce jsou minuty za posledních 8 týdnů: modře standard, fialově latina, šedě ostatní. Pod nimi počet jednotek.
        </p>
      </section>

      {notice ? (
        <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${notice.ok ? noticeTone.success : noticeTone.error}`}>
          {notice.text}
        </p>
      ) : null}

      <FromTrainers entries={diary.entries} />

      {draft ? (
        <EntryForm draft={draft} isMember={diary.couple.isMember} onCancel={() => setDraft(null)} onChange={setDraft} onSubmit={save} />
      ) : (
        <div className="flex flex-wrap gap-2">
          <button
            className={buttonPrimary}
            onClick={() => setDraft({ date: todayKey(), intensity: 0, kind: diary.couple.isMember ? "trenink" : "plan", minutes: diary.couple.isMember ? 90 : 0, note: "", style: "both" })}
            type="button"
          >
            <Plus size={16} />
            {diary.couple.isMember ? "Zapsat trénink" : "Přidat záznam"}
          </button>
          <button
            className={buttonSecondary}
            onClick={() => setDraft({ date: todayKey(), intensity: 0, kind: "plan", minutes: 0, note: "", style: "both" })}
            type="button"
          >
            <NotebookPen size={15} />
            Tréninkový plán
          </button>
        </div>
      )}

      {diary.toLog.length > 0 ? (
        <section className="rounded-xl border border-line bg-surface p-4 sm:p-5">
          <h2 className="text-lg font-black">Doplnit do deníku</h2>
          <p className="mt-0.5 text-sm text-ink-muted">Lekce za poslední 3 týdny, které v deníku ještě nejsou.</p>
          <ul className="mt-2 divide-y divide-line">
            {diary.toLog.map((item) => (
              <li className="flex flex-wrap items-center justify-between gap-2 py-2" key={item.source}>
                <span className="text-sm">
                  <strong className="capitalize">{formatCampDay(item.date)}</strong> {item.start}–{item.end} · {item.title}
                </span>
                <button
                  className={chipClass(false)}
                  onClick={() =>
                    setDraft({
                      date: item.date,
                      intensity: 0,
                      kind: "lekce",
                      minutes: duration(item) || 45,
                      note: item.title,
                      source: item.source,
                      style: "both",
                    })
                  }
                  type="button"
                >
                  <Plus className="mr-1" size={14} />
                  Zapsat
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {diary.upcoming.length > 0 ? (
        <section className="rounded-xl border border-line bg-surface p-4 sm:p-5">
          <h2 className="flex items-center gap-2 text-lg font-black">
            <CalendarClock className="text-accent" size={18} />
            Co vás čeká
          </h2>
          <ul className="mt-2 divide-y divide-line">
            {diary.upcoming.map((item) => (
              <li className="py-2 text-sm" key={item.source}>
                <strong className="capitalize">{item.range ?? formatCampDay(item.date)}</strong>
                {item.range ? "" : ` ${item.start}–${item.end}`} · {item.title}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {weeks.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line-strong px-4 py-8 text-center text-sm text-ink-muted">
          Deník je zatím prázdný.
        </p>
      ) : (
        weeks.map(([start, entries]) => (
          <section className="grid gap-2" key={start}>
            <h3 className="text-sm font-bold text-ink-muted">
              Týden od {formatCampDay(start)} · {entries.filter((entry) => entry.kind !== "plan").length}{" "}
              {plural(entries.filter((entry) => entry.kind !== "plan").length, "jednotka", "jednotky", "jednotek")} ·{" "}
              {hours(entries.filter((entry) => entry.kind !== "plan").reduce((sum, entry) => sum + entry.minutes, 0))}
            </h3>
            {entries.map((entry) => (
              <EntryCard
                canEdit={diary.couple.isMember || entry.author.toLowerCase() === diary.username.toLowerCase()}
                entry={entry}
                isTrainerView={!diary.couple.isMember}
                key={entry.id}
                onCoachNote={(coachNote) => send("PUT", `/api/denik/${entry.id}`, { coachNote, par: coupleKey ?? undefined })}
                onDelete={() => setDeleting(entry)}
                onEdit={() =>
                  setDraft({
                    date: entry.date,
                    id: entry.id,
                    intensity: entry.intensity,
                    kind: entry.kind,
                    minutes: entry.minutes,
                    note: entry.note,
                    style: entry.style,
                  })
                }
              />
            ))}
          </section>
        ))
      )}

      <ConfirmDialog
        confirmLabel="Smazat"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const entry = deleting;

          setDeleting(null);

          if (entry) {
            void send("DELETE", `/api/denik/${entry.id}${query}`);
          }
        }}
        open={deleting !== null}
        title="Smazat záznam?"
      >
        Nejde to vrátit.
      </ConfirmDialog>
    </div>
  );
}

function groupByWeek(entries: DiaryEntry[]) {
  const weeks = new Map<string, DiaryEntry[]>();

  for (const entry of entries) {
    const start = weekStart(entry.date);
    weeks.set(start, [...(weeks.get(start) ?? []), entry]);
  }

  return [...weeks.entries()];
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-subtle px-3 py-2">
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="text-lg font-black">{value}</dd>
    </div>
  );
}

// The latest plan and notes of the trainers, above everything.
function FromTrainers({ entries }: { entries: DiaryEntry[] }) {
  const plan = entries.find((entry) => entry.kind === "plan");
  const notes = entries
    .filter((entry) => entry.coachNote && entry.coachAt)
    .sort((left, right) => (right.coachAt ?? "").localeCompare(left.coachAt ?? ""))
    .slice(0, 3);

  if (!plan && notes.length === 0) {
    return null;
  }

  return (
    <section className="rounded-xl border border-training-line bg-training p-4 text-training-ink sm:p-5">
      <h2 className="flex items-center gap-2 text-lg font-black">
        <MessageSquareText size={18} />
        Od trenéra
      </h2>
      {plan ? (
        <div className="mt-3">
          <p className="text-xs font-semibold">
            Tréninkový plán od <span className="capitalize">{formatCampDay(plan.date)}</span> · {plan.authorName}
          </p>
          <p className="mt-1 whitespace-pre-line text-sm">{plan.note}</p>
        </div>
      ) : null}
      {notes.map((entry) => (
        <div className="mt-3 border-t border-training-line pt-3" key={entry.id}>
          <p className="text-xs font-semibold">
            K záznamu <span className="capitalize">{formatCampDay(entry.date)}</span> ({kindLabel(entry.kind).toLowerCase()}) ·{" "}
            {entry.coachName}
          </p>
          <p className="mt-1 whitespace-pre-line text-sm">{entry.coachNote}</p>
        </div>
      ))}
    </section>
  );
}

function EntryCard({
  canEdit,
  entry,
  isTrainerView,
  onCoachNote,
  onDelete,
  onEdit,
}: {
  canEdit: boolean;
  entry: DiaryEntry;
  // A trainer looking at a student's diary: notes to the couple's entries.
  isTrainerView: boolean;
  onCoachNote: (note: string) => Promise<boolean>;
  onDelete: () => void;
  onEdit: () => void;
}) {
  const isPlan = entry.kind === "plan";
  const [coachDraft, setCoachDraft] = useState<string | null>(null);
  const canAddNote = isTrainerView && !entry.isTrainer;

  return (
    <article className={`rounded-xl border p-4 ${isPlan ? "border-training-line bg-training" : "border-line bg-surface"}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-bold">
            <span className="capitalize">{formatCampDay(entry.date)}</span> · {kindLabel(entry.kind)}
          </p>
          <p className="text-sm text-ink-muted">
            {[
              entry.style === "none" ? "" : styleLabel(entry.style),
              entry.minutes ? hours(entry.minutes) : "",
              entry.intensity ? `náročnost ${entry.intensity}/10` : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <div className="flex shrink-0">
          {canAddNote ? (
            <button
              aria-label="Poznámka trenéra"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-accent hover:bg-subtle"
              onClick={() => setCoachDraft(entry.coachNote)}
              title="Poznámka trenéra"
              type="button"
            >
              <MessageSquareText size={15} />
            </button>
          ) : null}
          {canEdit ? (
            <button aria-label="Upravit" className="inline-flex h-9 w-9 items-center justify-center rounded-full text-ink-muted hover:bg-subtle" onClick={onEdit} type="button">
              <Pencil size={15} />
            </button>
          ) : null}
          {canEdit ? (
            <button aria-label="Smazat" className="inline-flex h-9 w-9 items-center justify-center rounded-full text-ink-muted hover:bg-busy hover:text-busy-ink" onClick={onDelete} type="button">
              <Trash2 size={15} />
            </button>
          ) : null}
        </div>
      </div>
      {entry.note ? <p className="mt-2 whitespace-pre-line text-sm">{entry.note}</p> : null}
      {coachDraft !== null ? (
        <form
          className="mt-3 grid gap-2"
          onSubmit={async (event) => {
            event.preventDefault();

            if (await onCoachNote(coachDraft)) {
              setCoachDraft(null);
            }
          }}
        >
          <textarea
            aria-label="Poznámka trenéra"
            autoFocus
            className="field-input"
            maxLength={maxDiaryNoteLength}
            onChange={(event) => setCoachDraft(event.target.value)}
            placeholder="Co zlepšit, na co se zaměřit…"
            rows={3}
            value={coachDraft}
          />
          <div className="flex gap-2">
            <button className={buttonPrimary} type="submit">
              Uložit poznámku
            </button>
            <button className={buttonSecondary} onClick={() => setCoachDraft(null)} type="button">
              Zpět
            </button>
          </div>
        </form>
      ) : entry.coachNote ? (
        <div className="mt-3 rounded-lg border-l-4 border-accent bg-training px-3 py-2 text-training-ink">
          <p className="flex items-center gap-1.5 text-xs font-semibold">
            <MessageSquareText size={13} />
            Poznámka trenéra · {entry.coachName}
          </p>
          <p className="mt-1 whitespace-pre-line text-sm">{entry.coachNote}</p>
        </div>
      ) : null}
      <p className="mt-2 text-xs text-ink-soft">
        {entry.isTrainer ? "Trenér: " : "Zapsal/a: "}
        {entry.authorName}
        {entry.editors.length > 0 ? ` · doplnil/a: ${entry.editors.join(", ")}` : ""}
      </p>
    </article>
  );
}

function EntryForm({
  draft,
  isMember,
  onCancel,
  onChange,
  onSubmit,
}: {
  draft: Draft;
  isMember: boolean;
  onCancel: () => void;
  onChange: (draft: Draft) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const set = (change: Partial<Draft>) => onChange({ ...draft, ...change });
  const isPlan = draft.kind === "plan";

  return (
    <form className="grid gap-4 rounded-xl border border-accent bg-surface p-4 sm:p-5" onSubmit={onSubmit}>
      <h2 className="text-lg font-black">{draft.id ? "Upravit záznam" : isPlan ? "Tréninkový plán" : "Nový záznam"}</h2>
      <div className="grid grid-cols-2 gap-3">
        <label className="field-label">
          {isPlan ? "Od kdy" : "Den"}
          <input className="field-input mt-1" onChange={(event) => set({ date: event.target.value })} required type="date" value={draft.date} />
        </label>
        <label className="field-label">
          {isPlan ? "Minut (nepovinné)" : "Minut"}
          <input
            className="field-input mt-1"
            inputMode="numeric"
            max={720}
            min={0}
            onChange={(event) => set({ minutes: Math.min(Math.max(Math.round(Number(event.target.value)) || 0, 0), 720) })}
            type="number"
            value={draft.minutes || ""}
          />
        </label>
      </div>
      <div className="grid gap-1.5">
        <p className="field-label">Co to bylo</p>
        <div className="flex flex-wrap gap-2">
          {diaryKinds
            .filter((kind) => isMember || kind.value !== "soutez" || draft.kind === "soutez")
            .map((kind) => (
              <button aria-pressed={draft.kind === kind.value} className={chipClass(draft.kind === kind.value)} key={kind.value} onClick={() => set({ kind: kind.value })} type="button">
                {kind.label}
              </button>
            ))}
        </div>
      </div>
      <div className="grid gap-1.5">
        <p className="field-label">Tance</p>
        <div className="flex flex-wrap gap-2">
          {diaryStyles.map((style) => (
            <button aria-pressed={draft.style === style.value} className={chipClass(draft.style === style.value)} key={style.value} onClick={() => set({ style: style.value })} type="button">
              {style.label}
            </button>
          ))}
        </div>
      </div>
      {isPlan ? null : (
        <div className="grid gap-1.5">
          <p className="field-label">Jak náročné to bylo (1 = lehké, 10 = na maximum)</p>
          <div className="flex flex-wrap gap-1.5">
            {Array.from({ length: 10 }, (_, index) => index + 1).map((value) => (
              <button
                aria-pressed={draft.intensity === value}
                className={`${chipClass(draft.intensity === value)} w-10 justify-center px-0`}
                key={value}
                onClick={() => set({ intensity: draft.intensity === value ? 0 : value })}
                type="button"
              >
                {value}
              </button>
            ))}
          </div>
        </div>
      )}
      <label className="field-label">
        {isPlan ? "Plán" : "Poznámka"}
        <textarea
          className="field-input mt-1"
          maxLength={maxDiaryNoteLength}
          onChange={(event) => set({ note: event.target.value })}
          placeholder={isPlan ? "Po: kondice 45 min, St: standard variace…" : "Co jste trénovali, jak to šlo…"}
          required={isPlan}
          rows={isPlan ? 6 : 3}
          value={draft.note}
        />
      </label>
      <div className="flex gap-2">
        <button className={buttonPrimary} type="submit">
          Uložit
        </button>
        <button className={buttonSecondary} onClick={onCancel} type="button">
          Zpět
        </button>
      </div>
    </form>
  );
}

function TrainerChoice({ chosen, onSave, options }: { chosen: string[]; onSave: (trainers: string[]) => void; options: Person[] }) {
  const [selected, setSelected] = useState(chosen.map((name) => name.toLowerCase()));

  return (
    <div className="mt-4 grid gap-3 border-t border-line pt-4">
      <p className="text-sm text-ink-muted">Vyber trenéry, kteří uvidí váš deník a můžou do něj psát, třeba tréninkový plán.</p>
      {options.length === 0 ? <p className="text-sm">Zatím tu není žádný trenér s účtem.</p> : null}
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const isOn = selected.includes(option.username.toLowerCase());

          return (
            <button
              aria-pressed={isOn}
              className={chipClass(isOn)}
              key={option.username}
              onClick={() =>
                setSelected((current) => (isOn ? current.filter((name) => name !== option.username.toLowerCase()) : [...current, option.username.toLowerCase()]))
              }
              type="button"
            >
              {option.name}
            </button>
          );
        })}
      </div>
      <button className={`${buttonPrimary} justify-self-start`} onClick={() => onSave(selected)} type="button">
        Uložit trenéry
      </button>
    </div>
  );
}

// Info → Žáci: the couples who let the trainer see their diary.
export function StudentsCard() {
  type Student = { key: string; last: string | null; name: string; stats: Pick<DiaryStats, "averageIntensity" | "lat" | "minutes" | "stt" | "units"> };
  const [students, setStudents] = useState<Student[] | null>(null);

  useEffect(() => {
    void fetch("/api/denik/zaci", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : { students: [] }))
      .then((data: { students?: Student[] }) => setStudents(data.students ?? []))
      .catch(() => setStudents([]));
  }, []);

  if (!students) {
    return null;
  }

  return (
    <section className="rounded-xl border border-line bg-surface p-4 sm:p-5">
      <h2 className="flex items-center gap-2 text-lg font-black">
        <UsersRound className="text-accent" size={18} />
        Žáci
      </h2>
      {students.length === 0 ? (
        <p className="mt-1 text-sm text-ink-muted">Zatím ti žádný pár nezpřístupnil svůj tréninkový deník. Pár to udělá v Deníku → Trenéři.</p>
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {students.map((student) => (
            <li key={student.key}>
              <Link className="flex items-center justify-between gap-3 py-2.5 hover:text-accent" href={`/denik?par=${encodeURIComponent(student.key)}`}>
                <span className="min-w-0">
                  <span className="block font-semibold">{student.name}</span>
                  <span className="block text-xs text-ink-muted">
                    4 týdny: {student.stats.units}× · {hours(student.stats.minutes)}
                    {shareText(student.stats) ? ` · ${shareText(student.stats)}` : ""}
                    {student.last ? ` · naposledy ${formatCampDay(student.last)}` : ""}
                  </span>
                </span>
                <ChevronLeft className="shrink-0 rotate-180 text-ink-soft" size={16} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
