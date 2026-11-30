"use client";

import {
  BedDouble,
  CalendarDays,
  ChevronDown,
  CircleX,
  GraduationCap,
  Info,
  Megaphone,
  Plus,
  Tag,
  Tent,
  Trash2,
  Utensils,
  type LucideIcon,
} from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { buttonDanger, buttonPrimary, buttonSecondary, chipClass, noticeTone } from "@/components/ui/styles";
import {
  audienceText,
  campAudiences,
  campStyles,
  externalModes,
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
  type CampTrainer,
} from "@/lib/camps";

function todayKey() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" }).format(new Date());
}

function nextDay(key: string) {
  const date = new Date(`${key}T12:00:00Z`);

  date.setUTCDate(date.getUTCDate() + 1);

  return date.toISOString().slice(0, 10);
}

function addDaysTo(key: string, days: number) {
  return Array.from({ length: days }).reduce<string>((current) => nextDay(current), key);
}

export function emptyCamp(): Camp {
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

type Part = "basics" | "cancel" | "days" | "info" | "meals" | "open" | "places" | "price" | "trainers";

// What a closed part says about its settings.
function summaries(camp: Camp): Record<Part, string> {
  const count = (number: number, one: string, few: string, many: string) => `${number} ${plural(number, one, few, many)}`;
  const own = ownAccommodationModes.find((mode) => mode.value === camp.ownAccommodation)?.label.toLowerCase() ?? "";
  const meals = camp.meals.filter((meal) => meal.name.trim());
  const isPaid = camp.pricePerDay > 0;

  return {
    basics: [camp.title, camp.title && campStyles.find((style) => style.value === camp.style)?.label, camp.place]
      .filter(Boolean)
      .join(" · "),
    cancel:
      camp.cancelFees.length === 0
        ? "Zrušení zdarma"
        : [...camp.cancelFees]
            .sort((a, b) => b.daysBefore - a.daysBefore)
            .map((fee) => `${count(fee.daysBefore, "den", "dny", "dní")} předem ${fee.percent} %`)
            .join(", "),
    days: camp.days.length === 0 ? "Zatím žádné dny" : `${formatCampRange(camp)} · ${count(camp.days.length, "den", "dny", "dní")}`,
    info:
      [
        camp.arrivalInfo || camp.departureInfo ? "Příjezd a odjezd" : "",
        camp.notice ? "Upozornění" : "",
        ...camp.sections.map((section) => section.title.trim()),
        camp.asksHealth ? "Zdravotní způsobilost" : "",
      ]
        .filter((text, index, all) => text && all.indexOf(text) === index)
        .join(", ") || "Zatím nic",
    meals:
      meals.length === 0
        ? "Nic"
        : meals.map((meal) => (meal.discount ? `${meal.name} (sleva ${formatCzk(meal.discount)})` : meal.name)).join(", "),
    open: camp.isOpen
      ? `Spuštěné · ${audienceText(camp, todayKey())}`
      : `${camp.isPlanned ? "Jen v plánovaných akcích" : "Vypnuté"} · ${audienceText(camp, todayKey())}`,
    places: `${camp.places ? count(camp.places, "místo", "místa", "míst") : "Bez omezení"} · vlastní: ${own}`,
    price: [
      isPaid ? `${formatCzk(camp.pricePerDay)} ${priceUnit(camp)}` : "Cena není vyplněná",
      camp.externalMode === "none" ? "" : "externí jinak",
      camp.payBy ? `zaplatit do ${formatCampDay(camp.payBy)}` : "",
    ]
      .filter(Boolean)
      .join(" · "),
    trainers:
      camp.trainers
        .map((trainer) => trainer.name.trim())
        .filter(Boolean)
        .join(", ") || "Zatím žádní",
  };
}

// The settings of a camp, in parts that open and close; a closed one says what
// is in it.
export function CampEditor({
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
  const [open, setOpen] = useState<Part[]>(initial.id ? [] : ["basics"]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const set = (change: Partial<Camp>) => setCamp((current) => ({ ...current, ...change }));
  const days = sortedDays(camp);
  const said = summaries(camp);
  const part = (id: Part) => ({
    isOpen: open.includes(id),
    onToggle: () => setOpen((current) => (current.includes(id) ? current.filter((other) => other !== id) : [...current, id])),
    summary: said[id],
  });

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

  // A field missing in a closed part could not be pointed at, so it opens.
  function refuse(id: Part, text: string) {
    setOpen((current) => (current.includes(id) ? current : [...current, id]));
    setError(text);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!camp.title.trim()) {
      refuse("basics", "Vyplň název soustředění.");
      return;
    }

    if (camp.trainers.some((trainer) => !trainer.name.trim())) {
      refuse("trainers", "Vyplň jméno každého trenéra.");
      return;
    }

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

  return (
    <form className="grid max-w-3xl grid-cols-1 gap-3" noValidate onSubmit={save}>
      <h2 className="text-xl font-black">{initial.id ? initial.title : "Nové soustředění"}</h2>

      <EditorPart icon={Tent} title="Základní údaje" {...part("basics")}>
        <label className="field-label">
          Název
          <input
            className="field-input mt-1"
            maxLength={maxCampTitleLength}
            onChange={(event) => set({ title: event.target.value })}
            placeholder="Zimní soustředění"
            value={camp.title}
          />
        </label>
        <Choice label="Zaměření" onChange={(style) => set({ style })} options={campStyles} value={camp.style} />
        <label className="field-label">
          Místo
          <input
            className="field-input mt-1"
            maxLength={120}
            onChange={(event) => set({ place: event.target.value })}
            placeholder="Taneční sál Koškovi"
            value={camp.place}
          />
        </label>
        <label className="field-label">
          Popis
          <textarea
            className="field-input mt-1"
            maxLength={maxCampTextLength}
            onChange={(event) => set({ description: event.target.value })}
            rows={4}
            value={camp.description}
          />
        </label>
      </EditorPart>

      <EditorPart icon={CalendarDays} title="Dny a program" {...part("days")}>
        {days.map((day) => {
          const setDay = (change: Partial<typeof day>) =>
            set({ days: camp.days.map((other) => (other.date === day.date ? { ...other, ...change } : other)) });

          return (
            <div className="grid gap-2 rounded-lg border border-line p-3" key={day.date}>
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold capitalize">{formatCampDay(day.date)}</p>
                <RemoveButton
                  label={`Odebrat ${formatCampDay(day.date)}`}
                  onClick={() =>
                    set({
                      days: camp.days.filter((other) => other.date !== day.date),
                      trainers: camp.trainers.map((trainer) => ({
                        ...trainer,
                        days: trainer.days.filter((date) => date !== day.date),
                      })),
                    })
                  }
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <NumberField label="Seminářů" max={20} onChange={(seminars) => setDay({ seminars })} value={day.seminars} />
                <NumberField label="Lekcí na trenéra" max={30} onChange={(lessons) => setDay({ lessons })} value={day.lessons} />
              </div>
              <input
                aria-label={`Poznámka ke dni ${formatCampDay(day.date)}`}
                className="field-input text-sm"
                maxLength={200}
                onChange={(event) => setDay({ note: event.target.value })}
                placeholder="Poznámka, např. začátek v 10:00"
                value={day.note ?? ""}
              />
            </div>
          );
        })}
        {days.length > 1 ? (
          <button
            className={`${buttonSecondary} justify-self-start`}
            onClick={() => set({ days: camp.days.map((day) => ({ ...day, lessons: days[0].lessons, seminars: days[0].seminars })) })}
            type="button"
          >
            Všechny dny jako první
          </button>
        ) : null}
        <div className="grid gap-2 rounded-lg border border-dashed border-line-strong p-3">
          <div className="grid grid-cols-2 gap-2">
            <label className="field-label">
              Od
              <input className="field-input mt-1" onChange={(event) => setFrom(event.target.value)} type="date" value={from} />
            </label>
            <label className="field-label">
              Do
              <input className="field-input mt-1" min={from} onChange={(event) => setTo(event.target.value)} type="date" value={to} />
            </label>
          </div>
          <button className={`${buttonSecondary} justify-self-start`} disabled={!from} onClick={addDays} type="button">
            <Plus size={15} />
            Přidat dny
          </button>
        </div>
      </EditorPart>

      <EditorPart icon={GraduationCap} title="Trenéři a lekce" {...part("trainers")}>
        {camp.trainers.map((trainer) => (
          <div className="grid gap-3 rounded-lg border border-line p-3" key={trainer.id}>
            <div className="flex items-end gap-1">
              <label className="field-label flex-1">
                Jméno
                <input
                  className="field-input mt-1"
                  maxLength={80}
                  onChange={(event) => setTrainer(trainer.id, { name: event.target.value })}
                  value={trainer.name}
                />
              </label>
              <RemoveButton
                label={`Odebrat ${trainer.name || "trenéra"}`}
                onClick={() => set({ trainers: camp.trainers.filter((other) => other.id !== trainer.id) })}
              />
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <NumberField
                label="Cena lekce"
                max={100000}
                onChange={(price) => setTrainer(trainer.id, { price })}
                unit={trainer.currency === "EUR" ? "€" : "Kč"}
                value={trainer.price}
              />
              <label className="field-label">
                Měna
                <select
                  className="field-input mt-1"
                  onChange={(event) => setTrainer(trainer.id, { currency: event.target.value === "EUR" ? "EUR" : "CZK" })}
                  value={trainer.currency}
                >
                  <option value="CZK">Koruny</option>
                  <option value="EUR">Eura</option>
                </select>
              </label>
              {camp.externalMode === "price" ? (
                <NumberField
                  label="Cena pro externí"
                  max={100000}
                  onChange={(price) => setTrainer(trainer.id, { externalPrice: price || undefined })}
                  placeholder="stejná"
                  unit={trainer.currency === "EUR" ? "€" : "Kč"}
                  value={trainer.externalPrice ?? 0}
                />
              ) : null}
            </div>
            <div className="grid gap-1.5">
              <p className="field-label">Učí ve dnech</p>
              {days.length === 0 ? (
                <Hint>Nejdřív přidej dny.</Hint>
              ) : (
                <>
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
                  <Hint>
                    Celkem {trainerLessons(camp, trainer)}{" "}
                    {plural(trainerLessons(camp, trainer), "lekce", "lekce", "lekcí")} za soustředění.
                  </Hint>
                </>
              )}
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
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            label="Nejvíc lekcí u trenéra"
            max={100}
            onChange={(maxLessons) => set({ maxLessons })}
            placeholder="bez limitu"
            value={camp.maxLessons}
          />
          {camp.trainers.some((trainer) => trainer.currency === "EUR") ? (
            <label className="field-label">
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
        <Hint>
          Limit platí pro jednu přihlášku a jednoho trenéra.
          {camp.trainers.some((trainer) => trainer.currency === "EUR")
            ? " S kurzem se u lekcí v eurech ukáže i přibližná cena v korunách."
            : ""}
        </Hint>
      </EditorPart>

      <EditorPart icon={Tag} title="Cena a platba" {...part("price")}>
        <div className="max-w-52">
          <NumberField label="Cena" max={100000} onChange={(pricePerDay) => set({ pricePerDay })} unit="Kč" value={camp.pricePerDay} />
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          <Choice
            label="Za dobu"
            onChange={(pricePeriod) => set({ pricePeriod })}
            options={[
              { label: "Celé soustředění", value: "camp" },
              { label: "Den", value: "day" },
            ]}
            value={camp.pricePeriod}
          />
          <Choice
            label="Platí"
            onChange={(pricePer) => set({ pricePer })}
            options={[
              { label: "Osoba", value: "person" },
              { label: "Pár", value: "couple" },
            ]}
            value={camp.pricePer}
          />
        </div>
        <Toggle
          isOn={camp.wholeOnly}
          note={camp.wholeOnly ? "Dny nejdou vybírat." : "Teď si lidé můžou vybrat dny a zaplatí poměrnou část."}
          onChange={(wholeOnly) => set({ wholeOnly })}
          title="Jen na celé soustředění"
        />

        <Block title="Externí tanečníci (bez označení TK Koškovi)">
          <Choice onChange={(externalMode) => set({ externalMode })} options={externalModes} value={camp.externalMode} />
          {camp.externalMode === "price" ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <NumberField
                  label="Cena pro externí"
                  max={100000}
                  onChange={(price) => set({ externalDay: price || undefined })}
                  placeholder="stejná"
                  unit="Kč"
                  value={camp.externalDay ?? 0}
                />
                {camp.ownAccommodation === "never" || camp.ownPricePerDay === undefined ? null : (
                  <NumberField
                    label="Bez ubytování"
                    max={100000}
                    onChange={(price) => set({ externalOwnDay: price || undefined })}
                    placeholder="stejná"
                    unit="Kč"
                    value={camp.externalOwnDay ?? 0}
                  />
                )}
              </div>
              <Hint>Cenu lekce pro externí vyplníš u každého trenéra.</Hint>
            </>
          ) : camp.externalMode === "surcharge" ? (
            <div className="grid grid-cols-2 gap-2">
              <NumberField
                label="Přirážka k ceně"
                max={100000}
                onChange={(price) => set({ externalDay: price || undefined })}
                unit="Kč"
                value={camp.externalDay ?? 0}
              />
              <NumberField
                label="Přirážka za lekci"
                max={100000}
                onChange={(price) => set({ externalLesson: price || undefined })}
                value={camp.externalLesson ?? 0}
              />
            </div>
          ) : null}
          {camp.externalMode === "none" ? null : <Hint>Členové uvidí svoje ceny po přihlášení, ostatní externí.</Hint>}
        </Block>

        <Block title="Platba">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="field-label">
              Zaplatit do
              <input
                className="field-input mt-1"
                onChange={(event) => set({ payBy: event.target.value || undefined })}
                type="date"
                value={camp.payBy ?? ""}
              />
            </label>
            <label className="field-label">
              Variabilní symbol začíná
              <input
                className="field-input mt-1"
                inputMode="numeric"
                maxLength={7}
                onChange={(event) => set({ vsPrefix: event.target.value.replace(/\D/g, "") })}
                placeholder="např. 2601"
                value={camp.vsPrefix}
              />
            </label>
          </div>
          <Hint>
            {camp.vsPrefix
              ? `Přihlášky dostanou ${camp.vsPrefix}001, ${camp.vsPrefix}002… `
              : "2601 = přihlášky dostanou 2601001, 2601002… "}
            Platby různých soustředění se tak nepletou.
          </Hint>
          <label className="field-label">
            Poznámka k platbě
            <input
              className="field-input mt-1"
              maxLength={200}
              onChange={(event) => set({ payNote: event.target.value })}
              placeholder="nebo v hotovosti Š. Burešové"
              value={camp.payNote}
            />
          </label>
          <label className="field-label">
            Jiné číslo účtu
            <input
              className="field-input mt-1"
              maxLength={40}
              onChange={(event) => set({ account: event.target.value })}
              placeholder={defaultAccount ? `${defaultAccount} (společný)` : "123456789/0100"}
              value={camp.account}
            />
          </label>
          <Hint>QR kód je jen na soustředění, lekce se doplácejí na místě.</Hint>
        </Block>
      </EditorPart>

      <EditorPart icon={BedDouble} title="Ubytování" {...part("places")}>
        <div className="max-w-52">
          <NumberField
            label="Počet míst"
            max={10000}
            onChange={(places) => set({ places })}
            placeholder="bez omezení"
            value={camp.places}
          />
        </div>
        <Hint>Pár zabere dvě místa, počítá se každý den zvlášť.</Hint>
        <Choice
          label="Jde přijet s vlastním ubytováním?"
          onChange={(ownAccommodation) => set({ ownAccommodation })}
          options={ownAccommodationModes}
          value={camp.ownAccommodation}
        />
        {camp.ownAccommodation === "never" ? null : (
          <>
            <Choice
              label="Cena s vlastním ubytováním"
              onChange={(kind) => set({ ownPricePerDay: kind === "fixed" ? (camp.ownPricePerDay ?? camp.pricePerDay) : undefined })}
              options={[
                { label: "Dohodou", value: "agreed" },
                { label: "Pevná cena", value: "fixed" },
              ]}
              value={camp.ownPricePerDay === undefined ? "agreed" : "fixed"}
            />
            {camp.ownPricePerDay === undefined ? (
              <Hint>Částku doplníš u přihlášky a člověku se pak objeví QR kód.</Hint>
            ) : (
              <div className="max-w-52">
                <NumberField
                  label="Cena bez ubytování"
                  max={100000}
                  onChange={(ownPricePerDay) => set({ ownPricePerDay })}
                  unit="Kč"
                  value={camp.ownPricePerDay}
                />
              </div>
            )}
          </>
        )}
      </EditorPart>

      <EditorPart icon={Utensils} title="Jídlo a další v ceně" {...part("meals")}>
        <Hint>Lidé mají vše zaškrtnuté a můžou odebrat, co nechtějí. Se slevou pak zaplatí méně (za osobu a celé soustředění).</Hint>
        {camp.meals.length > 0 ? (
          <div className="grid gap-2">
            <div className="grid grid-cols-[minmax(0,1fr)_7rem_2.75rem] gap-2">
              <p className="field-label">Položka</p>
              <p className="field-label">Sleva</p>
            </div>
            {camp.meals.map((meal, index) => {
              const setMeal = (change: Partial<typeof meal>) =>
                set({ meals: camp.meals.map((other) => (other.id === meal.id ? { ...other, ...change } : other)) });

              return (
                <div className="grid grid-cols-[minmax(0,1fr)_7rem_2.75rem] items-center gap-2" key={meal.id}>
                  <input
                    aria-label={`Položka ${index + 1}`}
                    className="field-input"
                    maxLength={60}
                    onChange={(event) => setMeal({ name: event.target.value })}
                    placeholder="např. Večeře"
                    value={meal.name}
                  />
                  <span className="relative block">
                    <input
                      aria-label={`Sleva bez: ${meal.name}`}
                      className="field-input" style={{ paddingRight: "2.25rem" }}
                      inputMode="numeric"
                      min={0}
                      onChange={(event) => setMeal({ discount: Math.round(Number(event.target.value)) || undefined })}
                      placeholder="0"
                      type="number"
                      value={meal.discount ?? ""}
                    />
                    <Unit>Kč</Unit>
                  </span>
                  <RemoveButton
                    label={`Odebrat ${meal.name || `položku ${index + 1}`}`}
                    onClick={() => set({ meals: camp.meals.filter((other) => other.id !== meal.id) })}
                  />
                </div>
              );
            })}
          </div>
        ) : null}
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
      </EditorPart>

      <EditorPart icon={Info} title="Informace pro účastníky" {...part("info")}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="field-label">
            Příjezd
            <input
              className="field-input mt-1"
              maxLength={200}
              onChange={(event) => set({ arrivalInfo: event.target.value })}
              placeholder="v pátek do 14:15"
              value={camp.arrivalInfo}
            />
          </label>
          <label className="field-label">
            Odjezd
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
          Důležité upozornění (ukáže se výrazně)
          <textarea
            className="field-input mt-1"
            maxLength={600}
            onChange={(event) => set({ notice: event.target.value })}
            placeholder="Vstup do haly jen po přezutí!"
            rows={2}
            value={camp.notice}
          />
        </label>
        <Toggle
          isOn={camp.asksHealth}
          note="V přihlášce vyberou: mám v evidenci ČSTS, nebo doložím na místě."
          onChange={(asksHealth) => set({ asksHealth })}
          title="Ptát se na zdravotní způsobilost"
        />
        <Block title="Oddíly, které si lidé rozkliknou">
          {camp.sections.map((section) => {
            const setSection = (change: Partial<typeof section>) =>
              set({ sections: camp.sections.map((other) => (other.id === section.id ? { ...other, ...change } : other)) });

            return (
              <div className="grid gap-2 rounded-lg border border-line p-3" key={section.id}>
                <div className="flex items-center gap-1">
                  <input
                    aria-label="Nadpis oddílu"
                    className="field-input"
                    maxLength={80}
                    onChange={(event) => setSection({ title: event.target.value })}
                    placeholder="Nadpis"
                    value={section.title}
                  />
                  <RemoveButton
                    label={`Odebrat ${section.title || "oddíl"}`}
                    onClick={() => set({ sections: camp.sections.filter((other) => other.id !== section.id) })}
                  />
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
        </Block>
      </EditorPart>

      <EditorPart icon={CircleX} title="Storno" {...part("cancel")}>
        <Hint>Lidé můžou přihlášku zrušit až do dne začátku. Kolik z ceny přitom zaplatí, podle toho, kolik dní předem:</Hint>
        {camp.cancelFees.map((fee, index) => {
          const setFee = (change: Partial<typeof fee>) =>
            set({ cancelFees: camp.cancelFees.map((other, position) => (position === index ? { ...other, ...change } : other)) });

          return (
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.75rem] items-end gap-2" key={index}>
              <NumberField label="Dní předem" max={365} onChange={(daysBefore) => setFee({ daysBefore })} value={fee.daysBefore} />
              <NumberField label="Zaplatí" max={100} onChange={(percent) => setFee({ percent })} unit="%" value={fee.percent} />
              <RemoveButton
                label="Odebrat pravidlo"
                onClick={() => set({ cancelFees: camp.cancelFees.filter((_, position) => position !== index) })}
              />
            </div>
          );
        })}
        {camp.cancelFees.length < maxCampCancelFees ? (
          <button
            className={`${buttonSecondary} justify-self-start`}
            onClick={() =>
              set({
                cancelFees: [
                  ...camp.cancelFees,
                  camp.cancelFees.length === 0 ? { daysBefore: 14, percent: 50 } : { daysBefore: 1, percent: 100 },
                ],
              })
            }
            type="button"
          >
            <Plus size={15} />
            Přidat pravidlo
          </button>
        ) : null}
      </EditorPart>

      <EditorPart icon={Megaphone} title="Zveřejnění a přihlášky" {...part("open")}>
        <Toggle
          isDisabled={camp.isOpen}
          isOn={camp.isPlanned || camp.isOpen}
          note="Lidé ho uvidí v Info už předem, bez přihlášky."
          onChange={(isPlanned) => set({ isPlanned })}
          title="Ukázat v plánovaných akcích"
        />
        <Toggle
          isOn={camp.isOpen}
          note="V Info se otevře přihláška. Po uzávěrce a po skončení zmizí sama."
          onChange={(isOpen) => set({ isOpen })}
          title="Spustit přihlášky"
        />
        <div className="grid gap-1.5">
          <Choice label="Kdo ho uvidí" onChange={(audience) => set({ audience })} options={campAudiences} value={camp.audience} />
          <Hint>
            {camp.audience === "club"
              ? "Jen účty s označením TK Koškovi (dává se v Uživatelích)."
              : camp.audience === "members"
                ? "Každý, kdo má účet a je přihlášený."
                : "I lidé bez účtu."}
          </Hint>
        </div>
        {camp.audience === "all" ? null : (
          <div className="grid gap-1.5">
            <label className="field-label max-w-xs">
              Pro všechny zveřejnit od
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
            <Hint>Od toho dne ho uvidí všichni, i na webu soustředění.</Hint>
          </div>
        )}
        <label className="field-label max-w-xs">
          Uzávěrka přihlášek
          <input
            className="field-input mt-1"
            onChange={(event) => set({ deadline: event.target.value || undefined })}
            type="date"
            value={camp.deadline ?? ""}
          />
        </label>
      </EditorPart>

      {initial.id ? (
        <button className={`${buttonDanger} justify-self-start`} onClick={() => setIsDeleting(true)} type="button">
          <Trash2 size={15} />
          Smazat soustředění
        </button>
      ) : null}

      {/* Always at hand, however much is open. */}
      <div className="sticky bottom-0 z-20 -mx-4 grid gap-2 border-t border-line bg-page px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        {error ? <p className={`rounded-lg border px-3 py-2 text-sm ${noticeTone.error}`}>{error}</p> : null}
        <div className="flex gap-2">
          <button className={`${buttonPrimary} max-sm:flex-1`} disabled={isSaving} type="submit">
            {isSaving ? "Ukládám…" : "Uložit"}
          </button>
          <button className={buttonSecondary} onClick={onClose} type="button">
            Zpět
          </button>
        </div>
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

// --- Pieces of the editor ---

function EditorPart({
  children,
  icon: Icon,
  isOpen,
  onToggle,
  summary,
  title,
}: {
  children: ReactNode;
  icon: LucideIcon;
  isOpen: boolean;
  onToggle: () => void;
  summary: string;
  title: string;
}) {
  return (
    <section className="rounded-xl border border-line bg-surface">
      <h3>
        <button
          aria-expanded={isOpen}
          className="flex w-full items-center gap-3 rounded-xl px-4 py-3.5 text-left transition hover:bg-subtle sm:px-5"
          onClick={onToggle}
          type="button"
        >
          <Icon className="shrink-0 text-accent" size={20} />
          <span className="min-w-0 flex-1">
            <span className="block font-black">{title}</span>
            {!isOpen && summary ? <span className="block truncate text-xs text-ink-muted">{summary}</span> : null}
          </span>
          <ChevronDown className={`shrink-0 text-ink-muted transition ${isOpen ? "rotate-180" : ""}`} size={18} />
        </button>
      </h3>
      {isOpen ? <div className="grid grid-cols-1 gap-4 border-t border-line p-4 sm:p-5">{children}</div> : null}
    </section>
  );
}

// A group of settings inside a part.
function Block({ children, title }: { children: ReactNode; title: string }) {
  return (
    <div className="grid grid-cols-1 gap-3 border-t border-line pt-4">
      <h4 className="text-sm font-bold">{title}</h4>
      {children}
    </div>
  );
}

function Hint({ children }: { children: ReactNode }) {
  return <p className="text-xs text-ink-muted">{children}</p>;
}

function Unit({ children }: { children: ReactNode }) {
  return (
    <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-ink-muted">{children}</span>
  );
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      aria-label={label}
      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-muted transition hover:bg-busy hover:text-busy-ink"
      onClick={onClick}
      type="button"
    >
      <Trash2 size={16} />
    </button>
  );
}

function Choice<Value extends string>({
  label,
  onChange,
  options,
  value,
}: {
  label?: string;
  onChange: (value: Value) => void;
  options: ReadonlyArray<{ label: string; value: Value }>;
  value: Value;
}) {
  return (
    <div className="grid gap-1.5">
      {label ? <p className="field-label">{label}</p> : null}
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <button
            aria-pressed={value === option.value}
            className={chipClass(value === option.value)}
            key={option.value}
            onClick={() => onChange(option.value)}
            type="button"
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Toggle({
  isDisabled = false,
  isOn,
  note,
  onChange,
  title,
}: {
  isDisabled?: boolean;
  isOn: boolean;
  note?: string;
  onChange: (isOn: boolean) => void;
  title: string;
}) {
  return (
    <label className={`flex items-center gap-4 text-sm font-semibold ${isDisabled ? "opacity-60" : "cursor-pointer"}`}>
      <span className="min-w-0 flex-1">
        {title}
        {note ? <span className="mt-0.5 block text-xs font-normal text-ink-muted">{note}</span> : null}
      </span>
      <input
        checked={isOn}
        className="peer sr-only"
        disabled={isDisabled}
        onChange={(event) => onChange(event.target.checked)}
        role="switch"
        type="checkbox"
      />
      <span
        aria-hidden
        className="relative h-7 w-12 shrink-0 rounded-full bg-line-strong transition after:absolute after:left-0.5 after:top-0.5 after:h-6 after:w-6 after:rounded-full after:bg-white after:shadow after:transition peer-checked:bg-accent peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-accent peer-focus-visible:ring-offset-2"
      />
    </label>
  );
}

function NumberField({
  label,
  max,
  onChange,
  placeholder = "0",
  unit,
  value,
}: {
  label: string;
  max: number;
  onChange: (value: number) => void;
  placeholder?: string;
  unit?: string;
  value: number;
}) {
  return (
    <label className="field-label">
      {label}
      <span className="relative mt-1 block">
        <input
          className="field-input"
          inputMode="numeric"
          max={max}
          min={0}
          onChange={(event) => onChange(Math.min(Math.max(Math.round(Number(event.target.value)) || 0, 0), max))}
          placeholder={placeholder}
          style={unit ? { paddingRight: "2.25rem" } : undefined}
          type="number"
          value={value === 0 ? "" : value}
        />
        {unit ? <Unit>{unit}</Unit> : null}
      </span>
    </label>
  );
}
