"use client";

import { CalendarPlus, Check, Copy, GraduationCap, MapPin, Smartphone, Star, Tent, Trophy, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import type { NewEvent, PersonalCalendar } from "@/components/dashboard/use-personal-calendar";
import { buttonPrimary, buttonSecondary, eyebrow, noticeTone } from "@/components/ui/styles";
import type { PersonalItem } from "@/lib/personal-calendar";

const kindIcons = { camp: Tent, competition: Trophy, event: Star, lesson: GraduationCap };
const shortDay = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", weekday: "short" });
const formatDay = (key: string) => shortDay.format(new Date(`${key}T12:00:00`));
const formatDays = (item: { dateFrom: string; dateTo: string }) =>
  item.dateFrom === item.dateTo ? formatDay(item.dateFrom) : `${formatDay(item.dateFrom)} – ${formatDay(item.dateTo)}`;

// The signed-in account's own things on the selected day: nobody else sees
// them in the hall's calendar.
export function PersonalPanel({ calendar, onAdd, selectedDate }: { calendar: PersonalCalendar; onAdd: () => void; selectedDate: string }) {
  const [error, setError] = useState("");
  const [isCopied, setIsCopied] = useState(false);
  const items = calendar.byDay.get(selectedDate) ?? [];

  if (!calendar.url) {
    return null;
  }

  async function leave(eventId: number) {
    setError((await calendar.changeEvent("DELETE", { eventId })).error ?? "");
  }

  return (
    <section className="grid gap-3 rounded-xl border border-line bg-surface p-4">
      <div className="flex items-center justify-between gap-3">
        <p className={eyebrow}>Moje v tento den</p>
        {calendar.canAdd ? (
          <button className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline" onClick={onAdd} type="button">
            <CalendarPlus size={15} /> Přidat svoji akci
          </button>
        ) : null}
      </div>
      {items.length === 0 ? <p className="text-sm text-ink-muted">Nic tu nemáš. Lekce, na které se zapíšeš, se tu ukážou samy.</p> : null}
      {items.map((item) => (
        <PersonalRow item={item} key={item.id} onLeave={item.eventId === null ? null : () => void leave(item.eventId!)} />
      ))}
      {error ? <p className={`rounded-lg border px-3 py-2 text-xs font-semibold ${noticeTone.error}`}>{error}</p> : null}
      <details className="border-t border-line pt-3 text-sm">
        <summary className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-accent">
          <Smartphone size={15} /> Mít to i v kalendáři telefonu
        </summary>
        <div className="mt-2 grid gap-2">
          <p className="text-ink-muted">
            Lekce, soustředění a soutěže se ti budou v kalendáři telefonu samy obnovovat. Na iPhonu stačí tlačítko, do Kalendáře Google
            vlož odkaz na počítači v Nastavení → Přidat kalendář → Z adresy URL. Odkaz je jen tvůj, nikomu ho neposílej.
          </p>
          <div className="flex flex-wrap gap-2">
            <a className={buttonSecondary} href={calendar.url.replace(/^https?:\/\//, "webcal://")}>
              <CalendarPlus size={15} /> Přidat do telefonu
            </a>
            <button
              className={buttonSecondary}
              onClick={() =>
                void navigator.clipboard.writeText(calendar.url ?? "").then(
                  () => setIsCopied(true),
                  () => setError("Odkaz se nepodařilo zkopírovat."),
                )
              }
              type="button"
            >
              {isCopied ? <Check size={15} /> : <Copy size={15} />} {isCopied ? "Zkopírováno" : "Zkopírovat odkaz"}
            </button>
          </div>
        </div>
      </details>
    </section>
  );
}

function PersonalRow({ item, onLeave }: { item: PersonalItem; onLeave: (() => void) | null }) {
  const Icon = kindIcons[item.kind];
  const title = item.link ? (
    item.link.startsWith("/") ? (
      <Link className="hover:underline" href={item.link}>
        {item.title}
      </Link>
    ) : (
      <a className="hover:underline" href={item.link} rel="noreferrer" target="_blank">
        {item.title}
      </a>
    )
  ) : (
    item.title
  );

  return (
    <div className="flex items-start gap-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-mine text-white">
        <Icon size={17} />
      </span>
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold text-ink">{title}</p>
        <p className="text-ink-muted">{item.start ? `${item.start}–${item.end}` : item.dateFrom === item.dateTo ? "celý den" : formatDays(item)}</p>
        {item.place ? (
          <p className="flex items-center gap-1 text-xs text-ink-muted">
            <MapPin size={12} /> {item.place}
          </p>
        ) : null}
        {item.people.length > 0 ? <p className="text-xs text-ink-muted">{item.people.join(", ")}</p> : null}
      </div>
      {onLeave ? (
        <button
          aria-label={`Odebrat z kalendáře: ${item.title}`}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-muted transition hover:bg-subtle hover:text-ink"
          onClick={onLeave}
          title="Odebrat z mého kalendáře"
          type="button"
        >
          <X size={16} />
        </button>
      ) : null}
    </div>
  );
}

// Going to an event somebody added already, or adding another one.
export function PersonalEventForm({ calendar, date, onDone }: { calendar: PersonalCalendar; date: string; onDone: (message: string) => void }) {
  const [draft, setDraft] = useState<NewEvent>({ dateFrom: date, dateTo: date, end: "", place: "", start: "", title: "" });
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const { loadEvents } = calendar;
  const others = (calendar.events ?? []).filter((event) => !event.mine);
  const isOneDay = draft.dateFrom === draft.dateTo;
  const set = (change: Partial<NewEvent>) => setDraft((current) => ({ ...current, ...change }));

  useEffect(() => {
    void loadEvents();
    // Once, when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function send(change: NewEvent | { eventId: number }) {
    setIsSaving(true);
    setError("");

    const result = await calendar.changeEvent("POST", change);

    setIsSaving(false);

    if (result.error) {
      setError(result.error);
    } else {
      onDone(result.message);
    }
  }

  return (
    <div className="grid gap-5">
      {others.length > 0 ? (
        <div className="grid gap-2">
          <p className="text-sm font-semibold text-ink">Už někdo přidal</p>
          <ul className="grid max-h-64 gap-2 overflow-y-auto">
            {others.map((event) => (
              <li className="flex items-center justify-between gap-3 rounded-lg border border-line bg-subtle p-3 text-sm" key={event.id}>
                <span className="min-w-0">
                  <span className="block font-semibold text-ink">{event.title}</span>
                  <span className="block text-ink-muted">{[formatDays(event), event.start, event.place].filter(Boolean).join(" · ")}</span>
                  <span className="block text-xs text-ink-muted">{event.people.join(", ")}</span>
                </span>
                <button className={`${buttonSecondary} shrink-0`} disabled={isSaving} onClick={() => void send({ eventId: event.id })} type="button">
                  Jdu taky
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <form
        className="grid gap-3"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          void send(isOneDay ? draft : { ...draft, end: "", start: "" });
        }}
      >
        <p className="text-sm text-ink-muted">
          Soutěž, workshop nebo cokoli mimo sál. Akci i to, kdo na ni jde, uvidí členové klubu, aby se mohli přidat. Soutěže z ČSTS
          přidáš jedním klepnutím v Info → Soutěže.
        </p>
        <label className="field-label">
          Název
          <input className="field-input mt-1" maxLength={80} onChange={(event) => set({ title: event.target.value })} required value={draft.title} />
        </label>
        <label className="field-label">
          Místo (nepovinné)
          <input className="field-input mt-1" maxLength={80} onChange={(event) => set({ place: event.target.value })} value={draft.place} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="field-label">
            Od
            <input
              className="field-input mt-1"
              onChange={(event) => set({ dateFrom: event.target.value, ...(isOneDay || draft.dateTo < event.target.value ? { dateTo: event.target.value } : {}) })}
              required
              type="date"
              value={draft.dateFrom}
            />
          </label>
          <label className="field-label">
            Do
            <input
              className="field-input mt-1"
              min={draft.dateFrom}
              onChange={(event) => set({ dateTo: event.target.value })}
              required
              type="date"
              value={draft.dateTo}
            />
          </label>
          {isOneDay ? (
            <>
              <label className="field-label">
                Začátek (nepovinné)
                <input className="field-input mt-1" onChange={(event) => set({ start: event.target.value })} type="time" value={draft.start} />
              </label>
              <label className="field-label">
                Konec
                <input
                  className="field-input mt-1"
                  onChange={(event) => set({ end: event.target.value })}
                  required={Boolean(draft.start)}
                  type="time"
                  value={draft.end}
                />
              </label>
            </>
          ) : null}
        </div>
        {error ? <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${noticeTone.error}`}>{error}</p> : null}
        <button className={`${buttonPrimary} h-11`} disabled={isSaving || !draft.title.trim()} type="submit">
          {isSaving ? "Ukládám…" : "Přidat do mého kalendáře"}
        </button>
      </form>
    </div>
  );
}
