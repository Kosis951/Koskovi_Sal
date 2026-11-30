"use client";

import { Copy, Download, ExternalLink, Pencil, Plus, Trash2, Users } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CampPlanEditor } from "@/components/admin/camp-plan-editor";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { buttonDanger, buttonPrimary, buttonSecondary, chipClass, noticeTone } from "@/components/ui/styles";
import {
  arrivalText,
  audienceText,
  campAudiences,
  campHealthChoices,
  campStyles,
  externalModes,
  formatPrice,
  lessonsTotal,
  dayProgram,
  formatCampDay,
  formatCampRange,
  formatCzk,
  maxCampCancelFees,
  maxCampDays,
  maxCampMeals,
  maxCampSections,
  maxCampTextLength,
  maxCampTitleLength,
  ownAccommodationModes,
  plural,
  priceUnit,
  sortedDays,
  trainerLessons,
  type Camp,
  type CampRegistration,
  type CampTrainer,
  type FreePlaces,
} from "@/lib/camps";

type ListedCamp = Camp & { freePlaces: FreePlaces; paidCount: number; registrationCount: number };
type Notice = { ok: boolean; text: string } | null;

function todayKey() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" }).format(new Date());
}

function addDaysTo(key: string, days: number) {
  return Array.from({ length: days }).reduce<string>((current) => nextDay(current), key);
}

function emptyCamp(): Camp {
  return {
    // The one all camps share.
    account: "",
    arrivalInfo: "",
    asksHealth: false,
    departureInfo: "",
    externalMode: "none",
    maxLessons: 5,
    notice: "",
    payNote: "",
    phoneRequired: true,
    pricePeriod: "camp",
    sections: [],
    wholeOnly: false,
    // First the club, others when the manager says so.
    audience: "club",
    cancelFees: [],
    days: [],
    description: "",
    id: "",
    isOpen: false,
    isPlanned: true,
    meals: [
      { id: "obedy", name: "Obědy" },
      { id: "svaciny", name: "Svačiny" },
    ],
    ownAccommodation: "full",
    place: "",
    places: 0,
    pricePer: "person",
    pricePerDay: 0,
    style: "ten",
    title: "",
    trainers: [],
    vsPrefix: "",
  };
}

function nextDay(key: string) {
  const date = new Date(`${key}T12:00:00Z`);

  date.setUTCDate(date.getUTCDate() + 1);

  return date.toISOString().slice(0, 10);
}

// Správa → Soustředění: the camps, their settings and who is registered.
export function AdminCamps() {
  const [camps, setCamps] = useState<ListedCamp[] | null>(null);
  const [editing, setEditing] = useState<Camp | null>(null);
  const [openId, setOpenId] = useState("");
  const [notice, setNotice] = useState<Notice>(null);
  const [account, setAccount] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/soustredeni?vse=1", { cache: "no-store" });
      const data = (await response.json()) as {
        camps?: ListedCamp[];
        defaultAccount?: string;
        message?: string;
      };

      if (response.ok) {
        setCamps(data.camps ?? []);
        setAccount(data.defaultAccount ?? "");
      } else {
        setNotice({ ok: false, text: data.message ?? "Soustředění se nepodařilo načíst." });
      }
    } catch {
      setNotice({ ok: false, text: "Soustředění se nepodařilo načíst." });
    }
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => void load(), 0);

    return () => window.clearTimeout(timeout);
  }, [load]);

  if (editing) {
    return (
      <CampEditor
        defaultAccount={account}
        initial={editing}
        onClose={() => setEditing(null)}
        onSaved={(text) => {
          setEditing(null);
          setNotice({ ok: true, text });
          void load();
        }}
      />
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      {notice ? (
        <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${notice.ok ? noticeTone.success : noticeTone.error}`}>
          {notice.text}
        </p>
      ) : null}
      <div>
        <button
          className={buttonPrimary}
          onClick={() => setEditing(emptyCamp())}
          type="button"
        >
          <Plus size={16} />
          Nové soustředění
        </button>
      </div>
      <form
        className="flex flex-wrap items-end gap-3 rounded-xl border border-line bg-surface p-4"
        onSubmit={async (event) => {
          event.preventDefault();

          const response = await fetch("/api/soustredeni/nastaveni", {
            body: JSON.stringify({ account }),
            headers: { "Content-Type": "application/json" },
            method: "PUT",
          });
          const data = (await response.json().catch(() => ({}))) as { message?: string };

          setNotice({ ok: response.ok, text: data.message ?? "Uložení se nepodařilo." });
        }}
      >
        <label className="field-label min-w-56 flex-1">
          Číslo účtu pro všechna soustředění
          <input
            className="field-input mt-1"
            maxLength={40}
            onChange={(event) => setAccount(event.target.value)}
            placeholder="123456789/0100"
            value={account}
          />
        </label>
        <button className={buttonSecondary} type="submit">
          Uložit účet
        </button>
      </form>
      {!camps ? (
        <p className="text-sm text-ink-muted">Načítám…</p>
      ) : camps.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line-strong px-4 py-8 text-center text-sm text-ink-muted">
          Zatím žádné soustředění.
        </p>
      ) : (
        camps.map((camp) => (
          <section className="rounded-xl border border-line bg-surface p-4 sm:p-5" key={camp.id}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-lg font-black">{camp.title}</h2>
                <p className="text-sm text-ink-muted">
                  {formatCampRange(camp)} · {campStyles.find((style) => style.value === camp.style)?.label}
                  {camp.place ? ` · ${camp.place}` : ""}
                </p>
                <p className="mt-1 text-sm font-semibold">
                  {camp.registrationCount} {plural(camp.registrationCount, "přihláška", "přihlášky", "přihlášek")}, zaplaceno{" "}
                  {camp.paidCount}
                  <FreeSummary camp={camp} />
                </p>
              </div>
              <span
                className={`rounded-full border px-3 py-1 text-xs font-semibold ${camp.isOpen ? noticeTone.success : noticeTone.info}`}
              >
                {camp.isOpen
                  ? `Spuštěné · ${audienceText(camp, todayKey())}`
                  : camp.isPlanned
                    ? `V plánovaných akcích · ${audienceText(camp, todayKey())}`
                    : "Přihlášky vypnuté"}
              </span>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                className={buttonSecondary}
                onClick={() => setOpenId((current) => (current === camp.id ? "" : camp.id))}
                type="button"
              >
                <Users size={15} />
                Přihlášky
              </button>
              <button className={buttonSecondary} onClick={() => setEditing(camp)} type="button">
                <Pencil size={15} />
                Upravit
              </button>
              <button
                className={buttonSecondary}
                onClick={() =>
                  setEditing({
                    ...camp,
                    // Its own dates and symbol.
                    days: [],
                    deadline: undefined,
                    id: "",
                    isOpen: false,
                    payBy: undefined,
                    publicFrom: undefined,
                    title: `${camp.title} (kopie)`,
                    trainers: camp.trainers.map((trainer) => ({ ...trainer, days: [] })),
                    vsPrefix: "",
                  })
                }
                type="button"
              >
                <Copy size={15} />
                Kopírovat
              </button>
              <Link className={buttonSecondary} href={`/soustredeni/${camp.id}`}>
                <ExternalLink size={15} />
                Stránka přihlášky
              </Link>
            </div>
            {openId === camp.id ? <CampRegistrations camp={camp} onChange={() => void load()} /> : null}
          </section>
        ))
      )}
    </div>
  );
}

// " · volno 12 z 40 míst", in red when some day is full.
function FreeSummary({ camp }: { camp: ListedCamp }) {
  const free = Object.values(camp.freePlaces);

  if (free.length === 0) {
    return null;
  }

  const left = Math.min(...free);

  return (
    <span className={left > 0 ? "text-ink-muted" : "text-busy-ink"}>
      {" · "}
      {left > 0
        ? `volno ${left} z ${camp.places} míst`
        : left === 0
          ? `ubytování plné (${camp.places} míst)`
          : `ubytování přeplněné o ${-left} (${camp.places} míst)`}
    </span>
  );
}

// --- Settings of a camp ---

function CampEditor({
  defaultAccount,
  initial,
  onClose,
  onSaved,
}: {
  defaultAccount: string;
  initial: Camp;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [camp, setCamp] = useState(initial);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const set = (change: Partial<Camp>) => setCamp((current) => ({ ...current, ...change }));
  const days = sortedDays(camp);

  function addDays() {
    const last = to && to >= from ? to : from;
    const added: string[] = [];

    for (let key = from; key && key <= last && added.length < maxCampDays; key = nextDay(key)) {
      if (!camp.days.some((day) => day.date === key)) {
        added.push(key);
      }
    }

    // New days start like the last one.
    const pattern = days.at(-1);

    set({
      days: [
        ...camp.days,
        ...added.map((date) => ({ date, lessons: pattern?.lessons ?? 6, seminars: pattern?.seminars ?? 2 })),
      ],
      // Trainers teach the new days too, unless said otherwise.
      trainers: camp.trainers.map((trainer) => ({ ...trainer, days: [...trainer.days, ...added] })),
    });
    setFrom("");
    setTo("");
  }

  function setTrainer(id: string, change: Partial<CampTrainer>) {
    set({ trainers: camp.trainers.map((trainer) => (trainer.id === id ? { ...trainer, ...change } : trainer)) });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    setError("");

    try {
      const response = await fetch(camp.id ? `/api/soustredeni/${camp.id}` : "/api/soustredeni", {
        body: JSON.stringify({
          ...camp,
          // Said, so that the server does not keep the saved ones.
          eurRate: camp.eurRate ?? null,
          externalDay: camp.externalDay ?? null,
          externalLesson: camp.externalLesson ?? null,
          externalOwnDay: camp.externalOwnDay ?? null,
          meals: camp.meals.map((meal) => ({ ...meal, discount: meal.discount ?? null })),
          payBy: camp.payBy ?? null,
          publicFrom: camp.publicFrom ?? null,
          trainers: camp.trainers.map((trainer) => ({ ...trainer, externalPrice: trainer.externalPrice ?? null })),
        }),
        headers: { "Content-Type": "application/json" },
        method: camp.id ? "PUT" : "POST",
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

  async function remove() {
    const response = await fetch(`/api/soustredeni/${camp.id}`, { method: "DELETE" });
    const data = (await response.json().catch(() => ({}))) as { message?: string };

    setIsDeleting(false);

    if (response.ok) {
      onSaved(data.message ?? "Smazáno.");
    } else {
      setError(data.message ?? "Smazání se nepodařilo.");
    }
  }

  const cardClass = "grid gap-3 rounded-xl border border-line bg-surface p-4 sm:p-5";

  return (
    <form className="grid max-w-3xl grid-cols-1 gap-4" onSubmit={save}>
      <section className={cardClass}>
        <h2 className="text-lg font-black">{initial.id ? "Upravit soustředění" : "Nové soustředění"}</h2>
        <label className="field-label">
          Název
          <input
            className="field-input mt-1"
            maxLength={maxCampTitleLength}
            onChange={(event) => set({ title: event.target.value })}
            placeholder="Zimní soustředění"
            required
            value={camp.title}
          />
        </label>
        <div className="flex flex-wrap gap-2">
          {campStyles.map((style) => (
            <button
              aria-pressed={camp.style === style.value}
              className={chipClass(camp.style === style.value)}
              key={style.value}
              onClick={() => set({ style: style.value })}
              type="button"
            >
              {style.label}
            </button>
          ))}
        </div>
        <label className="field-label">
          Místo (nepovinné)
          <input
            className="field-input mt-1"
            maxLength={120}
            onChange={(event) => set({ place: event.target.value })}
            placeholder="Taneční sál Koškovi"
            value={camp.place}
          />
        </label>
        <label className="field-label">
          Popis (nepovinné)
          <textarea
            className="field-input mt-1"
            maxLength={maxCampTextLength}
            onChange={(event) => set({ description: event.target.value })}
            rows={4}
            value={camp.description}
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="field-label">
            Příjezd (nepovinné)
            <input
              className="field-input mt-1"
              maxLength={200}
              onChange={(event) => set({ arrivalInfo: event.target.value })}
              placeholder="v pátek do 14:15, seminář od 14:45"
              value={camp.arrivalInfo}
            />
          </label>
          <label className="field-label">
            Odjezd (nepovinné)
            <input
              className="field-input mt-1"
              maxLength={200}
              onChange={(event) => set({ departureInfo: event.target.value })}
              placeholder="v neděli asi v 18:30"
              value={camp.departureInfo}
            />
          </label>
        </div>
        <label className="field-label">
          Důležité upozornění (nepovinné, ukáže se výrazně)
          <textarea
            className="field-input mt-1"
            maxLength={600}
            onChange={(event) => set({ notice: event.target.value })}
            placeholder="Vstup do haly je povolen pouze po přezutí!"
            rows={2}
            value={camp.notice}
          />
        </label>
      </section>

      <section className={cardClass}>
        <h2 className="text-lg font-black">Informace pro účastníky</h2>
        <p className="text-xs text-ink-muted">
          Oddíly, které si lidé v přihlášce rozkliknou: co s sebou, zdravotní způsobilost, podmínky účasti…
        </p>
        {camp.sections.map((section) => {
          const setSection = (change: Partial<typeof section>) =>
            set({ sections: camp.sections.map((other) => (other.id === section.id ? { ...other, ...change } : other)) });

          return (
            <div className="grid gap-2 rounded-lg border border-line p-3" key={section.id}>
              <div className="flex items-center gap-2">
                <input
                  aria-label="Nadpis oddílu"
                  className="field-input"
                  maxLength={80}
                  onChange={(event) => setSection({ title: event.target.value })}
                  placeholder="Nadpis"
                  value={section.title}
                />
                <button
                  aria-label={`Odebrat ${section.title || "oddíl"}`}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-muted transition hover:bg-busy hover:text-busy-ink"
                  onClick={() => set({ sections: camp.sections.filter((other) => other.id !== section.id) })}
                  type="button"
                >
                  <Trash2 size={16} />
                </button>
              </div>
              <textarea
                aria-label="Text oddílu"
                className="field-input"
                maxLength={maxCampTextLength}
                onChange={(event) => setSection({ text: event.target.value })}
                rows={5}
                value={section.text}
              />
            </div>
          );
        })}
        {camp.sections.length < maxCampSections ? (
          <div className="flex flex-wrap gap-2">
            {["Co s sebou", "Zdravotní způsobilost", "Podmínky účasti", "Jiný oddíl"]
              .filter((title) => !camp.sections.some((section) => section.title === title))
              .map((title) => (
                <button
                  className={chipClass(false)}
                  key={title}
                  onClick={() =>
                    set({
                      sections: [
                        ...camp.sections,
                        { id: `s${Date.now().toString(36)}`, text: "", title: title === "Jiný oddíl" ? "" : title },
                      ],
                    })
                  }
                  type="button"
                >
                  <Plus className="mr-1" size={14} />
                  {title}
                </button>
              ))}
          </div>
        ) : null}
        <label className="flex items-center gap-3 text-sm font-semibold">
          <input
            checked={camp.phoneRequired}
            className="h-4 w-4 accent-[var(--k-brand)]"
            onChange={(event) => set({ phoneRequired: event.target.checked })}
            type="checkbox"
          />
          Telefon je povinný
        </label>
        <label className="flex items-start gap-3 text-sm font-semibold">
          <input
            checked={camp.asksHealth}
            className="mt-0.5 h-4 w-4 accent-[var(--k-brand)]"
            onChange={(event) => set({ asksHealth: event.target.checked })}
            type="checkbox"
          />
          <span>
            Ptát se na zdravotní způsobilost
            <span className="mt-0.5 block text-xs font-normal text-ink-muted">
              V přihlášce si vyberou: mám v evidenci ČSTS, nebo doložím na místě. Uvidíš to v tabulce lidí.
            </span>
          </span>
        </label>
      </section>

      <section className={cardClass}>
        <h2 className="text-lg font-black">Dny a harmonogram</h2>
        <div className="flex flex-wrap items-end gap-3">
          <label className="field-label">
            Od
            <input className="field-input mt-1" onChange={(event) => setFrom(event.target.value)} type="date" value={from} />
          </label>
          <label className="field-label">
            Do
            <input className="field-input mt-1" min={from} onChange={(event) => setTo(event.target.value)} type="date" value={to} />
          </label>
          <button className={buttonSecondary} disabled={!from} onClick={addDays} type="button">
            <Plus size={15} />
            Přidat dny
          </button>
        </div>
        {days.length === 0 ? (
          <p className="text-sm text-ink-muted">Zatím žádné dny.</p>
        ) : (
          <ul className="divide-y divide-line">
            {days.map((day) => {
              const setDay = (change: Partial<typeof day>) =>
                set({ days: camp.days.map((other) => (other.date === day.date ? { ...other, ...change } : other)) });

              return (
                <li className="grid gap-2 py-3" key={day.date}>
                  <div className="flex flex-wrap items-end gap-3">
                    <p className="min-w-20 flex-1 self-center font-semibold capitalize">{formatCampDay(day.date)}</p>
                    <NumberField label="Semináře" max={20} onChange={(seminars) => setDay({ seminars })} value={day.seminars} />
                    <NumberField label="Lekce na trenéra" max={30} onChange={(lessons) => setDay({ lessons })} value={day.lessons} />
                    <button
                      aria-label={`Odebrat ${formatCampDay(day.date)}`}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-full text-ink-muted transition hover:bg-busy hover:text-busy-ink"
                      onClick={() =>
                        set({
                          days: camp.days.filter((other) => other.date !== day.date),
                          trainers: camp.trainers.map((trainer) => ({
                            ...trainer,
                            days: trainer.days.filter((date) => date !== day.date),
                          })),
                        })
                      }
                      type="button"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                  <input
                    aria-label={`Poznámka ke dni ${formatCampDay(day.date)}`}
                    className="field-input text-sm"
                    maxLength={200}
                    onChange={(event) => setDay({ note: event.target.value })}
                    placeholder="poznámka, např. začátek v 10:00"
                    value={day.note ?? ""}
                  />
                </li>
              );
            })}
          </ul>
        )}
        {days.length > 1 ? (
          <button
            className={`${buttonSecondary} justify-self-start`}
            onClick={() => set({ days: camp.days.map((day) => ({ ...day, lessons: days[0].lessons, seminars: days[0].seminars })) })}
            type="button"
          >
            Všem dnům stejně jako prvnímu
          </button>
        ) : null}
      </section>

      <section className={cardClass}>
        <h2 className="text-lg font-black">Trenéři</h2>
        {camp.trainers.map((trainer) => (
          <div className="grid gap-3 rounded-lg border border-line p-3" key={trainer.id}>
            <div className="flex flex-wrap items-end gap-3">
              <label className="field-label min-w-40 flex-1">
                Jméno
                <input
                  className="field-input mt-1"
                  maxLength={80}
                  onChange={(event) => setTrainer(trainer.id, { name: event.target.value })}
                  required
                  value={trainer.name}
                />
              </label>
              <NumberField
                label={`Lekce (${trainer.currency === "EUR" ? "€" : "Kč"})`}
                max={100000}
                onChange={(price) => setTrainer(trainer.id, { price })}
                value={trainer.price}
              />
              {camp.externalMode === "price" ? (
                <NumberField
                  label="Pro externí"
                  max={100000}
                  onChange={(price) => setTrainer(trainer.id, { externalPrice: price || undefined })}
                  placeholder="stejně"
                  value={trainer.externalPrice ?? 0}
                />
              ) : null}
              <label className="field-label w-24">
                Měna
                <select
                  className="field-input mt-1"
                  onChange={(event) => setTrainer(trainer.id, { currency: event.target.value === "EUR" ? "EUR" : "CZK" })}
                  value={trainer.currency}
                >
                  <option value="CZK">Kč</option>
                  <option value="EUR">€</option>
                </select>
              </label>
              <button
                aria-label={`Odebrat ${trainer.name}`}
                className="inline-flex h-11 w-11 items-center justify-center rounded-full text-ink-muted transition hover:bg-busy hover:text-busy-ink"
                onClick={() => set({ trainers: camp.trainers.filter((other) => other.id !== trainer.id) })}
                type="button"
              >
                <Trash2 size={16} />
              </button>
            </div>
            <div className="grid gap-1.5">
              <p className="field-label">Učí ve dnech</p>
              <div className="flex flex-wrap gap-2">
                {days.map((day) => {
                  const isOn = trainer.days.includes(day.date);

                  return (
                    <button
                      aria-pressed={isOn}
                      className={chipClass(isOn)}
                      key={day.date}
                      onClick={() =>
                        setTrainer(trainer.id, {
                          days: isOn ? trainer.days.filter((date) => date !== day.date) : [...trainer.days, day.date],
                        })
                      }
                      type="button"
                    >
                      {formatCampDay(day.date)}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-ink-soft">Celkem {trainerLessons(camp, trainer)} lekcí za soustředění.</p>
            </div>
          </div>
        ))}
        <button
          className={`${buttonSecondary} justify-self-start`}
          onClick={() =>
            set({
              trainers: [
                ...camp.trainers,
                {
                  currency: "CZK",
                  days: days.map((day) => day.date),
                  id: `t${Date.now().toString(36)}`,
                  name: "",
                  price: camp.trainers.at(-1)?.price ?? 0,
                },
              ],
            })
          }
          type="button"
        >
          <Plus size={15} />
          Přidat trenéra
        </button>
        <div className="flex flex-wrap items-end gap-3">
          <NumberField
            label="Nejvíc lekcí u trenéra"
            max={100}
            onChange={(maxLessons) => set({ maxLessons })}
            placeholder="bez limitu"
            value={camp.maxLessons}
            wide
          />
          {camp.trainers.some((trainer) => trainer.currency === "EUR") ? (
            <label className="field-label w-36">
              Kurz (Kč za 1 €)
              <input
                className="field-input mt-1"
                inputMode="decimal"
                min={0}
                onChange={(event) => set({ eurRate: Number(event.target.value) || undefined })}
                placeholder="např. 25"
                step="0.01"
                type="number"
                value={camp.eurRate ?? ""}
              />
            </label>
          ) : null}
        </div>
        <p className="text-xs text-ink-muted">
          Limit platí pro jednu přihlášku u jednoho trenéra (0 = bez limitu).
          {camp.trainers.some((trainer) => trainer.currency === "EUR")
            ? " S kurzem se u lekcí v eurech ukáže i přibližná cena v korunách."
            : ""}
        </p>
      </section>

      <section className={cardClass}>
        <h2 className="text-lg font-black">Ubytování</h2>
        <div className="flex flex-wrap items-end gap-3">
          <NumberField label="Počet míst (osob)" max={10000} onChange={(places) => set({ places })} value={camp.places} wide />
          <p className="max-w-xs flex-1 basis-56 pb-2 text-xs text-ink-muted">
            0 = bez omezení. Pár zabere dvě místa, počítá se každý den zvlášť.
          </p>
        </div>
        <div className="grid gap-1.5">
          <p className="field-label">Jde přijet s vlastním ubytováním?</p>
          <div className="flex flex-wrap gap-2">
            {ownAccommodationModes.map((mode) => (
              <button
                aria-pressed={camp.ownAccommodation === mode.value}
                className={chipClass(camp.ownAccommodation === mode.value)}
                key={mode.value}
                onClick={() => set({ ownAccommodation: mode.value })}
                type="button"
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>
        {camp.ownAccommodation === "never" ? null : (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex flex-wrap gap-2 pb-1">
                <button
                  aria-pressed={camp.ownPricePerDay === undefined}
                  className={chipClass(camp.ownPricePerDay === undefined)}
                  onClick={() => set({ ownPricePerDay: undefined })}
                  type="button"
                >
                  Částka dohodou
                </button>
                <button
                  aria-pressed={camp.ownPricePerDay !== undefined}
                  className={chipClass(camp.ownPricePerDay !== undefined)}
                  onClick={() => set({ ownPricePerDay: camp.ownPricePerDay ?? camp.pricePerDay })}
                  type="button"
                >
                  Pevná cena
                </button>
              </div>
              {camp.ownPricePerDay === undefined ? null : (
                <NumberField
                  label="Bez ubytování (Kč)"
                  max={100000}
                  onChange={(ownPricePerDay) => set({ ownPricePerDay })}
                  value={camp.ownPricePerDay}
                  wide
                />
              )}
            </div>
            <p className="text-xs text-ink-muted">
              Když místa dojdou, v přihlášce se červeně ukáže možnost vlastního ubytování. Částku dohodou doplníš v
              přihlášce a QR kód se pak danému člověku objeví.
            </p>
          </>
        )}
      </section>

      <section className={cardClass}>
        <h2 className="text-lg font-black">Jídlo a další v ceně</h2>
        <p className="text-xs text-ink-muted">
          Lidé mají všechno zaškrtnuté a můžou odebrat, co nechtějí. Vyplň slevu, o kolik pak zaplatí méně (za osobu a celé
          soustředění); bez slevy se cena nemění a jen víš, kolik toho objednat.
        </p>
        {camp.meals.map((meal, index) => (
          <div className="flex items-center gap-2" key={meal.id}>
            <input
              aria-label={`Položka ${index + 1}`}
              className="field-input text-sm"
              maxLength={60}
              onChange={(event) =>
                set({ meals: camp.meals.map((other) => (other.id === meal.id ? { ...other, name: event.target.value } : other)) })
              }
              placeholder="např. Večeře"
              value={meal.name}
            />
            <input
              aria-label={`Sleva bez: ${meal.name}`}
              className="field-input w-28 shrink-0"
              inputMode="numeric"
              min={0}
              onChange={(event) =>
                set({
                  meals: camp.meals.map((other) =>
                    other.id === meal.id ? { ...other, discount: Math.round(Number(event.target.value)) || undefined } : other,
                  ),
                })
              }
              placeholder="sleva Kč"
              title="O kolik méně zaplatí, kdo to nechce (za osobu a celé soustředění)"
              type="number"
              value={meal.discount ?? ""}
            />
            <button
              aria-label={`Odebrat ${meal.name || `položku ${index + 1}`}`}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-muted transition hover:bg-busy hover:text-busy-ink"
              onClick={() => set({ meals: camp.meals.filter((other) => other.id !== meal.id) })}
              type="button"
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
        {camp.meals.length < maxCampMeals ? (
          <button
            className={`${buttonSecondary} justify-self-start`}
            onClick={() => set({ meals: [...camp.meals, { id: `m${Date.now().toString(36)}`, name: "" }] })}
            type="button"
          >
            <Plus size={15} />
            Přidat položku
          </button>
        ) : null}
      </section>

      <section className={cardClass}>
        <h2 className="text-lg font-black">Cena a platba</h2>
        <div className="flex flex-wrap items-end gap-3">
          <NumberField label="Cena (Kč)" max={100000} onChange={(pricePerDay) => set({ pricePerDay })} value={camp.pricePerDay} wide />
          <div className="flex flex-wrap gap-2 pb-1">
            {(["camp", "day"] as const).map((period) => (
              <button
                aria-pressed={camp.pricePeriod === period}
                className={chipClass(camp.pricePeriod === period)}
                key={period}
                onClick={() => set({ pricePeriod: period })}
                type="button"
              >
                {period === "camp" ? "za celé soustředění" : "za den"}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 pb-1">
            {(["person", "couple"] as const).map((per) => (
              <button
                aria-pressed={camp.pricePer === per}
                className={chipClass(camp.pricePer === per)}
                key={per}
                onClick={() => set({ pricePer: per })}
                type="button"
              >
                {per === "person" ? "za osobu" : "za pár"}
              </button>
            ))}
          </div>
        </div>
        <p className="text-xs text-ink-muted">
          {camp.pricePerDay > 0 ? `${formatCzk(camp.pricePerDay)} ${priceUnit(camp)}. ` : ""}
          {camp.pricePeriod === "camp" ? "Kdo přijede jen na některé dny, zaplatí poměrnou část." : ""}
        </p>
        <label className="flex items-center gap-3 text-sm font-semibold">
          <input
            checked={camp.wholeOnly}
            className="h-4 w-4 accent-[var(--k-brand)]"
            onChange={(event) => set({ wholeOnly: event.target.checked })}
            type="checkbox"
          />
          Jen na celé soustředění (dny nejdou vybírat)
        </label>
        <div className="grid gap-1.5">
          <p className="field-label">Ceny pro externí tanečníky (bez označení TK Koškovi)</p>
          <div className="flex flex-wrap gap-2">
            {externalModes.map((mode) => (
              <button
                aria-pressed={camp.externalMode === mode.value}
                className={chipClass(camp.externalMode === mode.value)}
                key={mode.value}
                onClick={() => set({ externalMode: mode.value })}
                type="button"
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>
        {camp.externalMode === "price" ? (
          <>
            <div className="flex flex-wrap gap-3">
              <NumberField
                label="Externí cena (Kč)"
                max={100000}
                onChange={(price) => set({ externalDay: price || undefined })}
                placeholder="stejně"
                value={camp.externalDay ?? 0}
                wide
              />
              {camp.ownAccommodation === "never" || camp.ownPricePerDay === undefined ? null : (
                <NumberField
                  label="Bez ubytování (Kč)"
                  max={100000}
                  onChange={(price) => set({ externalOwnDay: price || undefined })}
                  placeholder="stejně"
                  value={camp.externalOwnDay ?? 0}
                  wide
                />
              )}
            </div>
            <p className="text-xs text-ink-muted">Cenu lekce pro externí vyplníš u každého trenéra.</p>
          </>
        ) : camp.externalMode === "surcharge" ? (
          <div className="flex flex-wrap gap-3">
            <NumberField
              label="Přirážka k ceně (Kč)"
              max={100000}
              onChange={(price) => set({ externalDay: price || undefined })}
              value={camp.externalDay ?? 0}
              wide
            />
            <NumberField
              label="Přirážka za lekci"
              max={100000}
              onChange={(price) => set({ externalLesson: price || undefined })}
              value={camp.externalLesson ?? 0}
              wide
            />
          </div>
        ) : null}
        {camp.externalMode === "none" ? null : (
          <p className="text-xs text-ink-muted">
            Členové uvidí svoje ceny po přihlášení (na webu, v aplikaci i na webu soustředění), ostatní externí.
          </p>
        )}
        <p className="text-xs text-ink-muted">
          QR kód je jen na soustředění. Lekce se doplácejí na místě, v přihlášce se ukážou informativně.
        </p>
        <div className="flex flex-wrap gap-3">
          <label className="field-label">
            Zaplatit do (nepovinné)
            <input
              className="field-input mt-1"
              onChange={(event) => set({ payBy: event.target.value || undefined })}
              type="date"
              value={camp.payBy ?? ""}
            />
          </label>
          <label className="field-label min-w-56 flex-1">
            Poznámka k platbě (nepovinné)
            <input
              className="field-input mt-1"
              maxLength={200}
              onChange={(event) => set({ payNote: event.target.value })}
              placeholder="nebo v hotovosti Š. Burešové"
              value={camp.payNote}
            />
          </label>
        </div>
        <label className="field-label">
          Jiné číslo účtu (nepovinné)
          <input
            className="field-input mt-1"
            maxLength={40}
            onChange={(event) => set({ account: event.target.value })}
            placeholder={defaultAccount ? `${defaultAccount} (společný účet)` : "123456789/0100"}
            value={camp.account}
          />
        </label>
        <label className="field-label">
          Variabilní symbol soustředění (nepovinné)
          <input
            className="field-input mt-1"
            inputMode="numeric"
            maxLength={7}
            onChange={(event) => set({ vsPrefix: event.target.value.replace(/\D/g, "") })}
            placeholder="např. 2601"
            value={camp.vsPrefix}
          />
        </label>
        <p className="text-xs text-ink-muted">
          Každá přihláška dostane svůj variabilní symbol, který jím začíná
          {camp.vsPrefix ? `: ${camp.vsPrefix}001, ${camp.vsPrefix}002…` : " (2601 → 2601001, 2601002…)"}. Platby různých
          soustředění se tak nepletou.
        </p>
      </section>

      <section className={cardClass}>
        <h2 className="text-lg font-black">Storno</h2>
        <p className="text-xs text-ink-muted">
          Lidé můžou přihlášku sami zrušit až do dne začátku. Kolik z ceny přitom zaplatí podle toho, kolik dní předem:
          např. 14 dní = 50 %, 1 den = 100 %. Bez pravidel je zrušení zdarma.
        </p>
        {camp.cancelFees.map((fee, index) => {
          const setFee = (change: Partial<typeof fee>) =>
            set({ cancelFees: camp.cancelFees.map((other, position) => (position === index ? { ...other, ...change } : other)) });

          return (
            <div className="flex flex-wrap items-end gap-3" key={index}>
              <NumberField label="Dní předem" max={365} onChange={(daysBefore) => setFee({ daysBefore })} value={fee.daysBefore} />
              <NumberField label="Storno (%)" max={100} onChange={(percent) => setFee({ percent })} value={fee.percent} />
              <button
                aria-label="Odebrat pravidlo"
                className="inline-flex h-11 w-11 items-center justify-center rounded-full text-ink-muted transition hover:bg-busy hover:text-busy-ink"
                onClick={() => set({ cancelFees: camp.cancelFees.filter((_, position) => position !== index) })}
                type="button"
              >
                <Trash2 size={16} />
              </button>
            </div>
          );
        })}
        {camp.cancelFees.length < maxCampCancelFees ? (
          <button
            className={`${buttonSecondary} justify-self-start`}
            onClick={() => set({ cancelFees: [...camp.cancelFees, camp.cancelFees.length === 0 ? { daysBefore: 14, percent: 50 } : { daysBefore: 1, percent: 100 }] })}
            type="button"
          >
            <Plus size={15} />
            Přidat pravidlo
          </button>
        ) : null}
      </section>

      <section className={cardClass}>
        <h2 className="text-lg font-black">Přihlášky</h2>
        <label className="field-label max-w-xs">
          Uzávěrka (nepovinné)
          <input
            className="field-input mt-1"
            onChange={(event) => set({ deadline: event.target.value || undefined })}
            type="date"
            value={camp.deadline ?? ""}
          />
        </label>
        <div className="grid gap-1.5">
          <p className="field-label">Kdo soustředění uvidí a může se přihlásit</p>
          <div className="flex flex-wrap gap-2">
            {campAudiences.map((audience) => (
              <button
                aria-pressed={camp.audience === audience.value}
                className={chipClass(camp.audience === audience.value)}
                key={audience.value}
                onClick={() => set({ audience: audience.value })}
                type="button"
              >
                {audience.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-ink-muted">
            {camp.audience === "club"
              ? "Jen účty s označením TK Koškovi (dává se v Uživatelích). Později to tady přepneš na všechny."
              : camp.audience === "members"
                ? "Každý, kdo má účet a je přihlášený."
                : "I lidé bez účtu."}
          </p>
        </div>
        {camp.audience === "all" ? null : (
          <div className="grid gap-1.5">
            <label className="field-label max-w-xs">
              Pro všechny zveřejnit od (nepovinné)
              <input
                className="field-input mt-1"
                onChange={(event) => set({ publicFrom: event.target.value || undefined })}
                type="date"
                value={camp.publicFrom ?? ""}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                className={chipClass(false)}
                onClick={() => set({ publicFrom: addDaysTo(todayKey(), 7) })}
                type="button"
              >
                Za týden
              </button>
              <button
                className={chipClass(false)}
                onClick={() => set({ publicFrom: addDaysTo(todayKey(), 14) })}
                type="button"
              >
                Za 14 dní
              </button>
              {camp.publicFrom ? (
                <button className={chipClass(false)} onClick={() => set({ publicFrom: undefined })} type="button">
                  Nezveřejňovat samo
                </button>
              ) : null}
            </div>
            <p className="text-xs text-ink-muted">
              Od toho dne ho sami uvidí všichni, i na webu soustředění. Ručně ho zveřejníš volbou Úplně všichni.
            </p>
          </div>
        )}
        <label className="flex items-start gap-3 rounded-lg border border-line bg-subtle p-3 text-sm font-semibold">
          <input
            checked={camp.isPlanned || camp.isOpen}
            className="mt-0.5 h-4 w-4 accent-[var(--k-brand)]"
            disabled={camp.isOpen}
            onChange={(event) => set({ isPlanned: event.target.checked })}
            type="checkbox"
          />
          <span>
            Ukázat v plánovaných akcích
            <span className="mt-0.5 block text-xs font-normal text-ink-muted">
              Vybraní lidé ho uvidí v Info už předem, ještě než spustíš přihlášky.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3 rounded-lg border border-line bg-subtle p-3 text-sm font-semibold">
          <input
            checked={camp.isOpen}
            className="mt-0.5 h-4 w-4 accent-[var(--k-brand)]"
            onChange={(event) => set({ isOpen: event.target.checked })}
            type="checkbox"
          />
          <span>
            Spustit přihlášky
            <span className="mt-0.5 block text-xs font-normal text-ink-muted">
              Soustředění se vybraným lidem ukáže v Info a otevře se jim přihláška. Po uzávěrce a po skončení zmizí samo.
            </span>
          </span>
        </label>
      </section>

      {error ? <p className={`rounded-lg border px-3 py-2 text-sm ${noticeTone.error}`}>{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button className={buttonPrimary} disabled={isSaving} type="submit">
          {isSaving ? "Ukládám…" : "Uložit"}
        </button>
        <button className={buttonSecondary} onClick={onClose} type="button">
          Zpět
        </button>
        {initial.id ? (
          <button className={`${buttonDanger} ml-auto`} onClick={() => setIsDeleting(true)} type="button">
            <Trash2 size={15} />
            Smazat soustředění
          </button>
        ) : null}
      </div>
      <ConfirmDialog
        confirmLabel="Smazat"
        onCancel={() => setIsDeleting(false)}
        onConfirm={() => void remove()}
        open={isDeleting}
        title="Smazat soustředění?"
      >
        Smažou se i všechny přihlášky. Nejde to vrátit.
      </ConfirmDialog>
    </form>
  );
}

function NumberField({
  label,
  max,
  onChange,
  placeholder = "0",
  value,
  wide = false,
}: {
  label: string;
  max: number;
  onChange: (value: number) => void;
  placeholder?: string;
  value: number;
  wide?: boolean;
}) {
  return (
    <label className={`field-label ${wide ? "w-36" : "w-28"}`}>
      {label}
      <input
        className="field-input mt-1"
        inputMode="numeric"
        max={max}
        min={0}
        onChange={(event) => onChange(Math.min(Math.max(Math.round(Number(event.target.value)) || 0, 0), max))}
        type="number"
        value={value === 0 ? "" : value}
        placeholder={placeholder}
      />
    </label>
  );
}

// --- Who is registered ---

function CampRegistrations({ camp, onChange }: { camp: ListedCamp; onChange: () => void }) {
  const [registrations, setRegistrations] = useState<CampRegistration[] | null>(null);
  const [deleting, setDeleting] = useState<CampRegistration | null>(null);
  const [error, setError] = useState("");
  const [view, setView] = useState<"lessons" | "list" | "people" | "plan">("list");
  const [filter, setFilter] = useState<RegistrationFilter>("all");

  const load = useCallback(async () => {
    const response = await fetch(`/api/soustredeni/${camp.id}/prihlasky`, { cache: "no-store" });
    const data = (await response.json().catch(() => ({}))) as { registrations?: CampRegistration[] };

    if (response.ok) {
      setRegistrations(data.registrations ?? []);
    } else {
      setError("Přihlášky se nepodařilo načíst.");
    }
  }, [camp.id]);

  useEffect(() => {
    const timeout = window.setTimeout(() => void load(), 0);

    return () => window.clearTimeout(timeout);
  }, [load]);

  // The agreed amount; its QR code then shows on the person's page.
  function askAmount(registration: CampRegistration) {
    const answer = window.prompt(
      `Částka pro ${registration.firstName} ${registration.lastName} (Kč):`,
      registration.isAmountOpen ? "" : String(registration.amount),
    );
    const text = answer?.replace(/\s|Kč/g, "") ?? "";

    if (/^\d{1,7}$/.test(text)) {
      void send(registration, "PATCH", { amount: Number(text) });
    } else if (answer !== null) {
      setError("Částku zadej jako celé číslo v korunách.");
    }
  }

  async function send(registration: CampRegistration, method: "DELETE" | "PATCH", body?: object) {
    const response = await fetch(`/api/soustredeni/${camp.id}/prihlasky/${registration.id}`, {
      body: body ? JSON.stringify(body) : undefined,
      headers: { "Content-Type": "application/json" },
      method,
    });

    setError(response.ok ? "" : "Změna se neuložila.");
    setDeleting(null);
    await load();
    onChange();
  }

  if (!registrations) {
    return <p className="mt-4 text-sm text-ink-muted">{error || "Načítám…"}</p>;
  }

  const active = registrations.filter((registration) => !registration.cancelledAt);
  const total = active.reduce((sum, registration) => sum + registration.amount, 0);
  const isOpenAmount = active.filter((registration) => registration.isAmountOpen).length;
  const paid = active.filter((registration) => registration.paidAt).reduce((sum, registration) => sum + registration.amount, 0);

  const unpaid = registrations.filter((registration) => owes(registration) !== null);
  const owed = unpaid.reduce((sum, registration) => sum + (owes(registration) ?? 0), 0);
  const planned = clubFirst(active);
  const listed = clubFirst(registrations.filter((registration) => matchesFilter(registration, filter)));

  return (
    <div className="mt-4 grid gap-4 border-t border-line pt-4">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["list", "Přihlášky"],
            ["people", "Lidé a ubytování"],
            ["lessons", "Lekce"],
            ["plan", "Rozpis lekcí"],
          ] as const
        ).map(([value, label]) => (
          <button
            aria-pressed={view === value}
            className={chipClass(view === value)}
            key={value}
            onClick={() => setView(value)}
            type="button"
          >
            {label}
          </button>
        ))}
      </div>
      {view === "people" ? <PeopleTable camp={camp} registrations={active} /> : null}
      {view === "plan" ? <CampPlanEditor camp={camp} onDownload={downloadTable} registrations={planned} /> : null}
      {view === "lessons" ? <LessonsTable camp={camp} registrations={active} /> : null}
      {view !== "list" ? null : (
        <>
      {error ? <p className={`rounded-lg border px-3 py-2 text-sm ${noticeTone.error}`}>{error}</p> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm">
          Zaplaceno <strong>{formatCzk(paid)}</strong> z {formatCzk(total)}
          {isOpenAmount > 0 ? <span className="text-busy-ink"> · {isOpenAmount}× částka k domluvení</span> : null}
        </p>
        <button
          className={buttonSecondary}
          disabled={registrations.length === 0}
          onClick={() => downloadCsv(camp, clubFirst(registrations))}
          type="button"
        >
          <Download size={15} />
          Stáhnout vše
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-line p-3">
          <p className="text-sm font-semibold">Kolik lidí který den</p>
          <ul className="mt-1 text-sm text-ink-muted">
            {sortedDays(camp).map((day) => {
              const people = active
                .filter((registration) => registration.days.includes(day.date))
                .reduce((sum, registration) => sum + (registration.isCouple ? 2 : 1), 0);
              const free = camp.freePlaces[day.date];

              return (
                <li className="flex justify-between gap-3" key={day.date}>
                  <span>
                    <span className="inline-block capitalize">{formatCampDay(day.date)}</span>{" "}
                    <span className="text-ink-soft">{dayProgram(day)}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <strong className="text-ink">{people}</strong>
                    {free === undefined ? null : (
                      <span className={`block text-xs ${free > 0 ? "text-ink-soft" : "text-busy-ink"}`}>
                        ubytování {camp.places - free} z {camp.places}
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="rounded-lg border border-line p-3">
          <p className="text-sm font-semibold">Zájem o lekce</p>
          <ul className="mt-1 text-sm text-ink-muted">
            {camp.trainers.map((trainer) => {
              const wanted = active.reduce(
                (sum, registration) => sum + (registration.lessons.find((lesson) => lesson.trainerId === trainer.id)?.count ?? 0),
                0,
              );
              const capacity = trainerLessons(camp, trainer);

              return (
                <li className="flex justify-between gap-3" key={trainer.id}>
                  <span>{trainer.name}</span>
                  <strong className={wanted > capacity ? "text-busy-ink" : "text-ink"}>
                    {wanted} z {capacity}
                  </strong>
                </li>
              );
            })}
            {camp.trainers.length === 0 ? <li>Žádní trenéři.</li> : null}
          </ul>
        </div>
        {camp.meals.length > 0 ? (
          <div className="rounded-lg border border-line p-3 sm:col-span-2">
            <p className="text-sm font-semibold">Jídlo a další (kolik lidí který den)</p>
            <div className="overflow-x-auto">
              <table className="mt-1 w-full text-sm text-ink-muted">
                <thead>
                  <tr>
                    <th aria-label="Položka" />
                    {sortedDays(camp).map((day) => (
                      <th className="px-2 py-1 text-right text-xs font-semibold capitalize" key={day.date}>
                        {formatCampDay(day.date)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {camp.meals.map((meal) => (
                    <tr key={meal.id}>
                      <td className="py-1 pr-3">{meal.name}</td>
                      {sortedDays(camp).map((day) => (
                        <td className="px-2 py-1 text-right font-bold text-ink" key={day.date}>
                          {active
                            .filter(
                              (registration) =>
                                registration.days.includes(day.date) &&
                                registration.meals.some((chosen) => chosen.id === meal.id),
                            )
                            .reduce((sum, registration) => sum + (registration.isCouple ? 2 : 1), 0)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {registrationFilters.map((item) => (
          <button
            aria-pressed={filter === item.value}
            className={chipClass(filter === item.value)}
            key={item.value}
            onClick={() => setFilter(item.value)}
            type="button"
          >
            {item.label} ({registrations.filter((registration) => matchesFilter(registration, item.value)).length})
          </button>
        ))}
        {filter === "unpaid" && unpaid.length > 0 ? (
          <>
            <span className="text-sm font-semibold text-busy-ink">chybí {formatCzk(owed)}</span>
            <button
              className={chipClass(false)}
              onClick={() =>
                void navigator.clipboard?.writeText([...new Set(unpaid.map((item) => item.email))].join(", "))
              }
              type="button"
            >
              Kopírovat e-maily
            </button>
          </>
        ) : null}
      </div>
      {listed.length === 0 ? (
        <p className="text-sm text-ink-muted">
          {registrations.length === 0 ? "Zatím se nikdo nepřihlásil." : "Žádná taková přihláška."}
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {listed.map((registration) => (
            <li className={`grid gap-2 py-3 ${registration.cancelledAt ? "opacity-50" : ""}`} key={registration.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {registration.firstName} {registration.lastName}
                    {registration.isCouple ? ` a ${registration.partnerName}` : ""}
                    {registration.isClub ? (
                      <span className="ml-2 rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-white">TK</span>
                    ) : registration.club ? (
                      <span className="font-normal text-ink-muted"> · {registration.club}</span>
                    ) : null}
                    {registration.isExternal ? (
                      <span className="ml-2 rounded-full bg-cleanup px-2 py-0.5 text-[11px] font-semibold text-cleanup-ink">
                        externí cena
                      </span>
                    ) : null}
                  </p>
                  <p className="text-sm text-ink-muted [overflow-wrap:anywhere]">
                    {registration.email}
                    {registration.phone ? ` · ${registration.phone}` : ""}
                  </p>
                  <p className="text-sm text-ink-muted">
                    {registration.days.map((date) => formatCampDay(date)).join(", ")}
                    {registration.lessons.length > 0
                      ? ` · ${registration.lessons.map((lesson) => `${lesson.name} ${lesson.count}×`).join(", ")}`
                      : ""}
                  </p>
                  {arrivalText(registration) ? (
                    <p className="text-sm font-semibold text-ink-muted">{arrivalText(registration)}</p>
                  ) : null}
                  {registration.accommodation === "own" || camp.meals.length > 0 ? (
                    <p className="text-sm text-ink-muted">
                      {registration.accommodation === "own" ? (
                        <span className="font-semibold text-busy-ink">vlastní ubytování</span>
                      ) : null}
                      {registration.accommodation === "own" && camp.meals.length > 0 ? " · " : ""}
                      {camp.meals.length > 0
                        ? `jídlo: ${registration.meals.map((meal) => meal.name).join(", ") || "nic"}`
                        : ""}
                    </p>
                  ) : null}
                  {registration.diet ? (
                    <p className="text-sm font-semibold text-cleanup-ink">alergie a dieta: {registration.diet}</p>
                  ) : null}
                  {registration.health ? <p className="text-sm text-ink-muted">způsobilost: {healthText(registration)}</p> : null}
                  {registration.note ? <p className="text-sm text-ink-muted">„{registration.note}“</p> : null}
                </div>
                <div className="text-right">
                  <p className={`font-bold ${registration.isAmountOpen ? "text-busy-ink" : ""}`}>
                    {registration.isAmountOpen ? "dohodou" : formatCzk(registration.amount)}
                  </p>
                  {registration.cancelPercent !== undefined ? (
                    <p className="text-xs font-semibold text-busy-ink">
                      storno {registration.cancelPercent} % = {formatCzk(registration.cancelFee)}
                      {registration.paidAt ? `, vrátit ${formatCzk(registration.amount - registration.cancelFee)}` : ""}
                    </p>
                  ) : null}
                  {camp.payBy && camp.payBy < todayKey() && !registration.cancelledAt && owes(registration) !== null ? (
                    <p className="text-xs font-semibold text-busy-ink">po splatnosti</p>
                  ) : null}
                  <p className="text-xs text-ink-soft">VS {registration.variableSymbol}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {registration.cancelledAt || registration.paidAt ? null : (
                  <button className={chipClass(false)} onClick={() => askAmount(registration)} type="button">
                    {registration.isAmountOpen ? "Zadat částku" : "Změnit částku"}
                  </button>
                )}
                {camp.externalMode === "none" || registration.cancelledAt || registration.paidAt ? null : (
                  <button
                    className={chipClass(false)}
                    onClick={() => void send(registration, "PATCH", { isExternal: !registration.isExternal })}
                    type="button"
                  >
                    {registration.isExternal ? "Dát cenu TK" : "Dát externí cenu"}
                  </button>
                )}
                {registration.cancelledAt || registration.paidAt || (camp.places === 0 && registration.accommodation === "camp") ? null : (
                  <button
                    className={chipClass(false)}
                    onClick={() =>
                      void send(registration, "PATCH", { accommodation: registration.accommodation === "own" ? "camp" : "own" })
                    }
                    type="button"
                  >
                    {registration.accommodation === "own" ? "Dát s ubytováním" : "Dát bez ubytování"}
                  </button>
                )}
                {(registration.cancelledAt && registration.cancelFee === 0) || registration.isAmountOpen ? null : (
                  <button
                    aria-pressed={Boolean(registration.paidAt)}
                    className={chipClass(Boolean(registration.paidAt))}
                    onClick={() => void send(registration, "PATCH", { paid: !registration.paidAt })}
                    type="button"
                  >
                    {registration.paidAt ? "Zaplaceno" : "Označit zaplacené"}
                  </button>
                )}
                <button
                  className={chipClass(false)}
                  onClick={() => void send(registration, "PATCH", { cancelled: !registration.cancelledAt })}
                  type="button"
                >
                  {registration.cancelledAt ? "Obnovit" : "Zrušit přihlášku"}
                </button>
                {registration.cancelledAt ? (
                  <button className={chipClass(false)} onClick={() => setDeleting(registration)} type="button">
                    Smazat
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        confirmLabel="Smazat"
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && void send(deleting, "DELETE")}
        open={deleting !== null}
        title="Smazat přihlášku?"
      >
        {deleting ? `${deleting.firstName} ${deleting.lastName} – smažou se i údaje. Nejde to vrátit.` : null}
      </ConfirmDialog>
        </>
      )}
    </div>
  );
}

// --- Lists of registrations ---

type RegistrationFilter = "all" | "cancelled" | "paid" | "unpaid";

const registrationFilters: Array<{ label: string; value: RegistrationFilter }> = [
  { label: "Všechny", value: "all" },
  { label: "Nezaplacené", value: "unpaid" },
  { label: "Zaplacené", value: "paid" },
  { label: "Zrušené", value: "cancelled" },
];

// What is still to be paid (0: to be agreed); null: nothing.
function owes(registration: CampRegistration) {
  if (registration.paidAt) {
    return null;
  }

  if (registration.cancelledAt) {
    return registration.cancelFee > 0 ? registration.cancelFee : null;
  }

  return registration.isAmountOpen || registration.amount > 0 ? registration.amount : null;
}

function matchesFilter(registration: CampRegistration, filter: RegistrationFilter) {
  return filter === "all"
    ? true
    : filter === "unpaid"
      ? owes(registration) !== null
      : filter === "paid"
        ? Boolean(registration.paidAt)
        : Boolean(registration.cancelledAt);
}

function healthText(registration: CampRegistration) {
  return campHealthChoices.find((choice) => choice.value === registration.health)?.label ?? "";
}

// The club's members first, then the others, by surname.
function clubFirst(registrations: CampRegistration[]) {
  return [...registrations].sort(
    (left, right) =>
      Number(right.isClub ?? false) - Number(left.isClub ?? false) ||
      left.lastName.localeCompare(right.lastName, "cs") ||
      left.firstName.localeCompare(right.firstName, "cs"),
  );
}

type Cell = number | string;

// A table on the page, the club's members above the others, also to download.
function GroupedTable({
  camp,
  foot,
  head,
  name,
  rows,
}: {
  camp: Camp;
  foot?: Cell[];
  head: string[];
  // What the downloaded file is called.
  name: string;
  rows: Array<{ cells: Cell[]; isClub: boolean }>;
}) {
  const groups = [
    { rows: rows.filter((row) => row.isClub), title: "TK Koškovi" },
    { rows: rows.filter((row) => !row.isClub), title: "Ostatní" },
  ].filter((group) => group.rows.length > 0);

  return (
    <div className="grid grid-cols-1 gap-3">
      <div className="flex justify-end">
        <button
          className={buttonSecondary}
          disabled={rows.length === 0}
          onClick={() =>
            downloadTable(`${camp.title} ${name}`, [
              ["", ...head],
              ...groups.flatMap((group) => [
                [`${group.title} (${group.rows.length})`],
                ...group.rows.map((row) => ["", ...row.cells]),
              ]),
              ...(foot ? [["", ...foot]] : []),
            ])
          }
          type="button"
        >
          <Download size={15} />
          Stáhnout tabulku
        </button>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-ink-muted">Zatím nic.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full text-sm">
            <thead className="bg-subtle text-left text-xs text-ink-muted">
              <tr>
                {head.map((label, index) => (
                  <th className="whitespace-nowrap px-3 py-2 font-semibold" key={index}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            {groups.map((group) => (
              <tbody className="divide-y divide-line" key={group.title}>
                <tr className="bg-brand-soft">
                  <td className="px-3 py-1.5 text-xs font-bold uppercase text-brand" colSpan={head.length}>
                    {group.title} ({group.rows.length})
                  </td>
                </tr>
                {group.rows.map((row, index) => (
                  <tr key={index}>
                    {row.cells.map((value, column) => (
                      <td
                        className={`px-3 py-2 align-top ${column === 0 ? "font-semibold" : "text-ink-muted"} ${
                          column === 0 || String(value).length <= 24 ? "whitespace-nowrap" : "min-w-44"
                        }`}
                        key={column}
                      >
                        {value}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            ))}
            {foot ? (
              <tfoot className="border-t-2 border-line font-bold">
                <tr>
                  {foot.map((value, index) => (
                    <td className="px-3 py-2" key={index}>
                      {value}
                    </td>
                  ))}
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      )}
    </div>
  );
}

// Everybody who comes (a couple is two rows) and where they sleep.
function PeopleTable({ camp, registrations }: { camp: Camp; registrations: CampRegistration[] }) {
  const days = sortedDays(camp);
  const people = clubFirst(registrations).flatMap((registration) =>
    [
      `${registration.lastName} ${registration.firstName}`,
      ...(registration.isCouple ? [registration.partnerName] : []),
    ].map((name, index) => ({
      cells: [
        name,
        registration.isCouple ? (index === 0 ? registration.partnerName : `${registration.firstName} ${registration.lastName}`) : "",
        registration.club,
        registration.accommodation === "own" ? "vlastní" : "ano",
        ...days.map((day) => (registration.days.includes(day.date) ? "✓" : "")),
        arrivalText(registration),
        ...camp.meals.map((meal) => (registration.meals.some((chosen) => chosen.id === meal.id) ? "✓" : "")),
        index === 0 || !registration.diet ? registration.diet : `viz ${registration.lastName}`,
        ...(camp.asksHealth ? [healthText(registration)] : []),
        registration.phone,
        registration.email,
        registration.note,
      ],
      isClub: registration.isClub ?? false,
    })),
  );
  const count = (test: (registration: CampRegistration) => boolean) =>
    registrations.filter(test).reduce((sum, registration) => sum + (registration.isCouple ? 2 : 1), 0);

  return (
    <GroupedTable
      camp={camp}
      foot={[
        `Celkem ${people.length}`,
        "",
        "",
        `${count((registration) => registration.accommodation === "camp")}${camp.places > 0 ? ` z ${camp.places}` : ""}`,
        ...days.map((day) => count((registration) => registration.days.includes(day.date))),
        "",
        ...camp.meals.map((meal) => count((registration) => registration.meals.some((chosen) => chosen.id === meal.id))),
        "",
        ...(camp.asksHealth ? [""] : []),
        "",
        "",
        "",
      ]}
      head={[
        "Jméno",
        "Partner/ka",
        "Klub",
        "Ubytování",
        ...days.map((day) => formatCampDay(day.date)),
        "Příjezd a odjezd",
        ...camp.meals.map((meal) => meal.name),
        "Alergie a dieta",
        ...(camp.asksHealth ? ["Způsobilost"] : []),
        "Telefon",
        "E-mail",
        "Poznámka",
      ]}
      name="lidé a ubytování"
      rows={people}
    />
  );
}

// Who wants how many lessons with whom.
function LessonsTable({ camp, registrations }: { camp: Camp; registrations: CampRegistration[] }) {
  const wanting = clubFirst(registrations).filter((registration) => registration.lessons.length > 0);
  const countOf = (registration: CampRegistration, id: string) =>
    registration.lessons.find((lesson) => lesson.trainerId === id)?.count ?? 0;

  return (
    <GroupedTable
      camp={camp}
      foot={[
        "Celkem",
        ...camp.trainers.map(
          (trainer) =>
            `${wanting.reduce((sum, registration) => sum + countOf(registration, trainer.id), 0)} z ${trainerLessons(camp, trainer)}`,
        ),
        wanting.reduce((sum, registration) => sum + registration.lessons.reduce((total, lesson) => total + lesson.count, 0), 0),
        "",
        "",
        "",
      ]}
      head={[
        "Kdo",
        ...camp.trainers.map((trainer) => `${trainer.name} (${formatPrice(trainer.price, trainer.currency)})`),
        "Lekcí",
        "Cena lekcí",
        "Dny",
        "Poznámka",
      ]}
      name="lekce"
      rows={wanting.map((registration) => ({
        cells: [
          `${registration.lastName} ${registration.firstName}${registration.isCouple ? ` a ${registration.partnerName}` : ""}`,
          ...camp.trainers.map((trainer) => countOf(registration, trainer.id) || ""),
          registration.lessons.reduce((total, lesson) => total + lesson.count, 0),
          lessonsTotal(registration.lessons, camp.eurRate),
          [registration.days.map((date) => formatCampDay(date)).join(", "), arrivalText(registration)].filter(Boolean).join(" · "),
          registration.note,
        ],
        isClub: registration.isClub ?? false,
      }))}
    />
  );
}

// A table for Excel (semicolons, UTF-8 with a mark).
function downloadCsv(camp: Camp, registrations: CampRegistration[]) {
  const rows: Array<Array<number | string>> = [
    [
      "Jméno",
      "Příjmení",
      "Partner/ka",
      "TK Koškovi",
      "Klub",
      "E-mail",
      "Telefon",
      ...sortedDays(camp).map((day) => formatCampDay(day.date)),
      ...camp.trainers.map((trainer) => `Lekce ${trainer.name}`),
      "Příjezd a odjezd",
      "Ubytování",
      ...camp.meals.map((meal) => meal.name),
      "Částka",
      "VS",
      "Zaplaceno",
      "Zrušeno",
      "Storno",
      "Alergie a dieta",
      "Poznámka",
    ],
    ...registrations.map((registration) => [
      registration.firstName,
      registration.lastName,
      registration.isCouple ? registration.partnerName : "",
      registration.isClub ? "ano" : "",
      registration.club,
      registration.email,
      registration.phone,
      ...sortedDays(camp).map((day) => (registration.days.includes(day.date) ? "ano" : "")),
      ...camp.trainers.map(
        (trainer) => registration.lessons.find((lesson) => lesson.trainerId === trainer.id)?.count ?? "",
      ),
      arrivalText(registration),
      registration.accommodation === "own" ? "vlastní" : "ano",
      ...camp.meals.map((meal) => (registration.meals.some((chosen) => chosen.id === meal.id) ? "ano" : "")),
      registration.isAmountOpen ? "dohodou" : registration.amount,
      registration.variableSymbol,
      registration.paidAt ? "ano" : "",
      registration.cancelledAt ? "ano" : "",
      registration.cancelPercent === undefined ? "" : registration.cancelFee,
      registration.diet,
      registration.note,
    ]),
  ];

  downloadTable(camp.title, rows);
}

function downloadTable(title: string, rows: Cell[][]) {
  // A cell starting like a formula would be run by Excel.
  const cell = (value: Cell) => `"${String(value).replace(/^([=+\-@\t])/, "'$1").replaceAll('"', '""')}"`;
  const url = URL.createObjectURL(
    new Blob([`﻿${rows.map((row) => row.map(cell).join(";")).join("\r\n")}`], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");

  link.href = url;
  link.download = `${title.replace(/[^\p{L}\p{N} -]+/gu, "").trim() || "soustredeni"}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
