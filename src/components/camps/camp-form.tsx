"use client";

import { AlertTriangle, BedDouble, Check, ChevronDown, Minus, Plus } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { buttonPrimary, chipClass, noticeTone } from "@/components/ui/styles";
import {
  accommodationChoices,
  campAmount,
  campArrivals,
  campDepartures,
  campHealthChoices,
  cancelFeeText,
  dayProgram,
  formatCampDay,
  formatCzk,
  formatPrice,
  freeForDays,
  lessonLimit,
  lessonsTotal,
  plural,
  priceUnit,
  sortedDays,
  type Accommodation,
  type FreePlaces,
  type PublicCamp,
} from "@/lib/camps";

export type CampPerson = { club: string; email: string; firstName: string; lastName: string; partnerName: string };

// What the camp offers and the registration for it; on the web and on the
// camps' own site (nas/push-relay/camps-src).
export function CampForm({
  apiBase = "",
  camp,
  freePlaces,
  isClosed,
  isSignedIn,
  onFull,
  onSent,
  profile,
}: {
  // The web's address, when the form is elsewhere.
  apiBase?: string;
  camp: PublicCamp;
  freePlaces: FreePlaces;
  // Only to look at.
  isClosed: boolean;
  // Nobody signed in chooses a login for the timetable.
  isSignedIn: boolean;
  // The places changed meanwhile.
  onFull: () => void;
  // With the secret address of the payment.
  onSent: (token: string) => void;
  profile: CampPerson;
}) {
  const days = sortedDays(camp);
  const [person, setPerson] = useState({ ...profile, diet: "", note: "", phone: "", website: "" });
  const [isCouple, setIsCouple] = useState(false);
  const [chosen, setChosen] = useState(() => new Set(days.map((day) => day.date)));
  const [lessons, setLessons] = useState<Record<string, number>>({});
  const [wanted, setWanted] = useState<Accommodation>("camp");
  const [meals, setMeals] = useState(() => new Set(camp.meals.map((meal) => meal.id)));
  const [arrival, setArrival] = useState<string>("day");
  const [departure, setDeparture] = useState<string>("day");
  const [health, setHealth] = useState("");
  const [consent, setConsent] = useState(false);
  const [login, setLogin] = useState({ again: "", password: "", username: "" });
  const asksLogin = !isSignedIn && camp.takesLogin === true;
  const [error, setError] = useState("");
  const [isSending, setIsSending] = useState(false);
  const chosenDays = days.map((day) => day.date).filter((date) => chosen.has(date));
  const trainers = camp.trainers.map((trainer) => {
    const max = lessonLimit(camp, trainer, chosenDays);

    return { ...trainer, count: Math.min(lessons[trainer.id] ?? 0, max), max };
  });
  const people = isCouple ? 2 : 1;
  const left = freeForDays(freePlaces, chosenDays);
  const choices = accommodationChoices(camp, freePlaces, chosenDays, people);
  const accommodation = choices.includes(wanted) ? wanted : choices[0];
  const isOwn = accommodation === "own";
  // Nobody fits into the camp's accommodation any more (or not both of them).
  const isFull = left !== null && left < people && chosenDays.length > 0;
  const pricePerDay = isOwn ? camp.ownPricePerDay : camp.pricePerDay;
  const amount = campAmount(camp, {
    accommodation,
    days: chosenDays.length,
    isCouple,
    meals: [...meals],
  });
  const lessonsText = lessonsTotal(trainers, camp.eurRate);
  const set = (change: Partial<typeof person>) => setPerson((current) => ({ ...current, ...change }));

  function toggleDay(date: string) {
    setChosen((current) => {
      const next = new Set(current);

      if (!next.delete(date)) {
        next.add(date);
      }

      return next;
    });
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (asksLogin && login.password !== login.again) {
      setError("Hesla do aplikace se neshodují.");
      return;
    }

    setError("");
    setIsSending(true);

    try {
      const response = await fetch(`${apiBase}/api/soustredeni/${camp.id}/prihlasky`, {
        body: JSON.stringify({
          ...person,
          accommodation,
          arrival,
          consent,
          days: chosenDays,
          departure,
          health,
          isCouple,
          lessons: Object.fromEntries(trainers.map((trainer) => [trainer.id, trainer.count])),
          meals: camp.meals.map((meal) => meal.id).filter((id) => meals.has(id)),
          ...(asksLogin && { password: login.password, username: login.username.trim() }),
        }),
        credentials: apiBase ? "include" : "same-origin",
        headers: { "Content-Type": "application/json" },
        method: "POST",
      });
      const data = (await response.json().catch(() => ({}))) as { message?: string; reason?: string; token?: string };

      if (response.ok && data.token) {
        onSent(data.token);
        return;
      }

      setError(data.message ?? "Přihlášku se nepodařilo odeslat.");

      if (data.reason === "full") {
        // The numbers of places from the server.
        onFull();
      }
    } catch {
      setError("Nepodařilo se spojit se serverem.");
    }

    setIsSending(false);
  }

  return (
    <form className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]" onSubmit={send}>
      <div className="grid grid-cols-1 gap-5">
        {camp.notice ? (
          <p
            className={`flex items-start gap-3 whitespace-pre-line rounded-xl border-2 p-4 text-sm font-semibold ${noticeTone.warning}`}
          >
            <AlertTriangle className="mt-0.5 shrink-0" size={20} />
            <span className="min-w-0 [overflow-wrap:anywhere]">{camp.notice}</span>
          </p>
        ) : null}

        {camp.description || camp.arrivalInfo || camp.departureInfo ? (
          <Card title="O soustředění">
            {camp.description ? (
              <p className="whitespace-pre-line text-sm leading-relaxed text-ink-muted [overflow-wrap:anywhere]">
                {camp.description}
              </p>
            ) : null}
            {camp.arrivalInfo ? <InfoRow label="Příjezd" value={camp.arrivalInfo} /> : null}
            {camp.departureInfo ? <InfoRow label="Odjezd" value={camp.departureInfo} /> : null}
          </Card>
        ) : null}

        {camp.sections.length > 0 ? (
          <section className="overflow-hidden rounded-xl border border-line bg-surface">
            {camp.sections.map((section) => (
              <details className="group border-b border-line last:border-b-0" key={section.id}>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-semibold sm:px-5 [&::-webkit-details-marker]:hidden">
                  {section.title}
                  <ChevronDown className="shrink-0 text-ink-soft transition group-open:rotate-180" size={17} />
                </summary>
                <p className="whitespace-pre-line px-4 pb-4 text-sm leading-relaxed text-ink-muted [overflow-wrap:anywhere] sm:px-5">
                  {section.text}
                </p>
              </details>
            ))}
          </section>
        ) : null}

        {isFull ? (
          <FullNotice camp={camp} left={left ?? 0} />
        ) : null}

        <Card
          note={
            pricePerDay === undefined
              ? "cena bez ubytování dohodou"
              : `${formatCzk(pricePerDay)} ${priceUnit(camp)}`
          }
          title="Které dny přijedeš"
        >
          <div className="grid gap-2 sm:grid-cols-2">
            {days.map((day) => {
              const isOn = chosen.has(day.date);

              return (
                <button
                  aria-pressed={isOn}
                  className={`flex items-center gap-3 rounded-lg border p-3 text-left transition ${
                    isOn ? "border-accent bg-training" : "border-line bg-subtle hover:border-accent"
                  }`}
                  key={day.date}
                  disabled={camp.wholeOnly}
                  onClick={() => toggleDay(day.date)}
                  type="button"
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                      isOn ? "border-accent bg-accent text-white" : "border-line-strong"
                    }`}
                  >
                    {isOn ? <Check size={15} /> : null}
                  </span>
                  <span className="min-w-0">
                    <span className="block font-semibold capitalize">{formatCampDay(day.date)}</span>
                    <span className="block text-xs text-ink-muted">
                      {[dayProgram(day), day.note].filter(Boolean).join(" · ")}
                    </span>
                    {freePlaces[day.date] !== undefined ? (
                      <span
                        className={`block text-xs font-semibold ${freePlaces[day.date] > 0 ? "text-free-ink" : "text-busy-ink"}`}
                      >
                        {freePlaces[day.date] > 0
                          ? `ubytování: ${freePlaces[day.date]} ${plural(freePlaces[day.date], "volné místo", "volná místa", "volných míst")}`
                          : "ubytování je obsazené"}
                      </span>
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>
          {camp.wholeOnly ? (
            <p className="text-sm text-ink-muted">Soustředění jde jen celé.</p>
          ) : camp.pricePeriod === "camp" && chosenDays.length > 0 && chosenDays.length < days.length ? (
            <p className="text-sm text-ink-muted">
              Cena je poměrná podle počtu dní ({chosenDays.length} z {days.length}).
            </p>
          ) : null}
          {chosenDays.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="field-label">
                Příjezd {formatCampDay(chosenDays[0])}
                <select className="field-input mt-1" onChange={(event) => setArrival(event.target.value)} value={arrival}>
                  {campArrivals.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-label">
                Odjezd {formatCampDay(chosenDays[chosenDays.length - 1])}
                <select className="field-input mt-1" onChange={(event) => setDeparture(event.target.value)} value={departure}>
                  {campDepartures.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : null}
        </Card>

        {choices.length > 1 ? (
          <Card title="Ubytování">
            <div className="flex flex-wrap gap-2">
              {choices.map((choice) => (
                <button
                  aria-pressed={accommodation === choice}
                  className={chipClass(accommodation === choice)}
                  key={choice}
                  onClick={() => setWanted(choice)}
                  type="button"
                >
                  {choice === "own" ? "Vlastní ubytování" : "S ubytováním"}
                </button>
              ))}
            </div>
            <p className="text-sm text-ink-muted">
              {isOwn
                ? camp.ownPricePerDay === undefined
                  ? "Částku bez ubytování s tebou domluví organizátor."
                  : `Bez ubytování je to ${formatCzk(camp.ownPricePerDay)} ${priceUnit(camp)}.`
                : "Ubytování je v ceně."}
              {camp.places > 0 ? ` Kapacita ubytování je ${camp.places} míst.` : ""}
            </p>
          </Card>
        ) : null}

        {camp.meals.length > 0 ? (
          <Card note="v ceně" title="Jídlo a další">
            <p className="text-sm text-ink-muted">
              Všechno je v ceně. Odškrtni, co nechceš
              {camp.meals.some((meal) => meal.discount) ? ", cena se o to sníží (částka je za osobu)." : ", ať víme, kolik toho objednat."}
            </p>
            <div className="flex flex-wrap gap-2">
              {camp.meals.map((meal) => {
                const isOn = meals.has(meal.id);

                return (
                  <button
                    aria-pressed={isOn}
                    className={`${chipClass(isOn)} gap-1.5`}
                    key={meal.id}
                    onClick={() =>
                      setMeals((current) => {
                        const next = new Set(current);

                        if (!next.delete(meal.id)) {
                          next.add(meal.id);
                        }

                        return next;
                      })
                    }
                    type="button"
                  >
                    {isOn ? <Check size={15} /> : null}
                    {meal.name}
                    {meal.discount ? ` (${isOn ? "" : "−"}${formatCzk(meal.discount)})` : ""}
                  </button>
                );
              })}
            </div>
          </Card>
        ) : null}

        {trainers.length > 0 ? (
          <Card note="platí se na místě" title="Lekce s trenéry">
            <p className="text-sm text-ink-muted">
              Kolik lekcí bys u koho chtěl/a{camp.maxLessons > 0 ? `, nejvýš ${camp.maxLessons} u jednoho trenéra` : ""}. Je
              to předběžné, organizátor je potvrdí podle počtu přihlášek.
            </p>
            <ul className="divide-y divide-line">
              {trainers.map((trainer) => (
                <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3" key={trainer.id}>
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="font-semibold">{trainer.name}</p>
                    <p className="text-xs text-ink-muted">
                      {formatPrice(trainer.price, trainer.currency)}
                      {trainer.currency === "EUR" && camp.eurRate
                        ? ` (asi ${formatCzk(Math.round(trainer.price * camp.eurRate))})`
                        : ""}{" "}
                      za lekci · učí{" "}
                      {trainer.days.map((date) => formatCampDay(date)).join(", ") || "zatím neurčeno"}
                    </p>
                  </div>
                  {trainer.max > 0 ? (
                    <Stepper
                      label={trainer.name}
                      max={trainer.max}
                      onChange={(count) => setLessons((current) => ({ ...current, [trainer.id]: count }))}
                      value={trainer.count}
                    />
                  ) : (
                    <span className="text-xs font-semibold text-ink-soft">ve vybraných dnech neučí</span>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        <Card title="Kdo se hlásí">
          <div className="flex flex-wrap gap-2">
            {[false, true].map((couple) => (
              <button
                aria-pressed={isCouple === couple}
                className={chipClass(isCouple === couple)}
                key={String(couple)}
                onClick={() => setIsCouple(couple)}
                type="button"
              >
                {couple ? "Pár" : "Jednotlivec"}
              </button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Jméno" maxLength={60} onChange={(firstName) => set({ firstName })} required value={person.firstName} />
            <Field label="Příjmení" maxLength={60} onChange={(lastName) => set({ lastName })} required value={person.lastName} />
            {isCouple ? (
              <Field
                label="Partner/ka (jméno a příjmení)"
                maxLength={80}
                onChange={(partnerName) => set({ partnerName })}
                required
                value={person.partnerName}
              />
            ) : null}
            <Field label="E-mail" maxLength={120} onChange={(email) => set({ email })} required type="email" value={person.email} />
            <Field
              label={camp.phoneRequired ? "Telefon" : "Telefon (nepovinné)"}
              maxLength={30}
              onChange={(phone) => set({ phone })}
              required={camp.phoneRequired}
              type="tel"
              value={person.phone}
            />
            <Field label="Klub (nepovinné)" maxLength={80} onChange={(club) => set({ club })} value={person.club} />
          </div>
          {camp.meals.length > 0 ? (
            <Field
              label="Alergie a dieta (nepovinné)"
              maxLength={300}
              onChange={(diet) => set({ diet })}
              value={person.diet}
            />
          ) : null}
          {camp.asksHealth ? (
            <div className="grid gap-1.5">
              <p className="field-label">Zdravotní způsobilost{isCouple ? " (oba)" : ""}</p>
              <div className="flex flex-wrap gap-2">
                {campHealthChoices.map((choice) => (
                  <button
                    aria-pressed={health === choice.value}
                    className={chipClass(health === choice.value)}
                    key={choice.value}
                    onClick={() => setHealth(choice.value)}
                    type="button"
                  >
                    {choice.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <label className="field-label">
            Poznámka (nepovinné)
            <textarea
              className="field-input mt-1"
              maxLength={600}
              onChange={(event) => set({ note: event.target.value })}
              placeholder="např. s kým chceš na pokoj"
              rows={3}
              value={person.note}
            />
          </label>
          {/* Only robots fill this in. */}
          <input
            aria-hidden="true"
            autoComplete="off"
            className="hidden"
            name="website"
            onChange={(event) => set({ website: event.target.value })}
            tabIndex={-1}
            value={person.website}
          />
        </Card>

        {asksLogin ? (
          <Card title="Přihlášení do aplikace">
            <p className="text-sm text-ink-muted">
              Zvol si jméno a heslo. V aplikaci TK Koškovi i na webu pod nimi pak uvidíš rozpis soustředění a svoje lekce
              {isCouple ? ", stačí jeden účet pro oba" : ""}. Účet je jen na tohle soustředění, po jeho skončení (
              {formatCampDay(days[days.length - 1].date)}) se sám smaže.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                autoComplete="username"
                label="Přihlašovací jméno"
                maxLength={40}
                minLength={3}
                onChange={(username) => setLogin((current) => ({ ...current, username }))}
                required
                value={login.username}
              />
              <span className="max-sm:hidden" />
              <Field
                autoComplete="new-password"
                label="Heslo (aspoň 8 znaků)"
                maxLength={200}
                minLength={8}
                onChange={(password) => setLogin((current) => ({ ...current, password }))}
                required
                type="password"
                value={login.password}
              />
              <Field
                autoComplete="new-password"
                label="Heslo znovu"
                maxLength={200}
                minLength={8}
                onChange={(again) => setLogin((current) => ({ ...current, again }))}
                required
                type="password"
                value={login.again}
              />
            </div>
          </Card>
        ) : null}
      </div>

      <aside className="grid gap-4 rounded-xl border border-line bg-surface p-5 lg:sticky lg:top-[calc(var(--app-header-h)+1rem)]">
        <h2 className="text-lg font-black">Souhrn</h2>
        <dl className="grid gap-2 text-sm">
          <Row
            label={`Soustředění, ${chosenDays.length} ${plural(chosenDays.length, "den", "dny", "dní")}${
              isCouple && camp.pricePer === "person" ? " × 2 osoby" : ""
            }`}
            value={amount === null ? "dohodou" : formatCzk(amount)}
          />
          {camp.places > 0 || isOwn ? (
            <Row label="Ubytování" value={isOwn ? "vlastní" : accommodation ? "v ceně" : "obsazené"} />
          ) : null}
          {camp.meals.length > 0 ? (
            <Row
              label="Jídlo"
              value={
                camp.meals
                  .filter((meal) => meals.has(meal.id))
                  .map((meal) => meal.name)
                  .join(", ") || "bez jídla"
              }
            />
          ) : null}
          {lessonsText ? <Row label="Lekce (na místě)" muted value={lessonsText} /> : null}
        </dl>
        <div className="flex items-baseline justify-between gap-3 border-t border-line pt-3">
          <span className="font-semibold">{amount === null ? "Cena" : "Zaplatíš teď"}</span>
          <span className="text-2xl font-black">{amount === null ? "dohodou" : formatCzk(amount)}</span>
        </div>
        <p className="text-xs text-ink-muted">
          {amount === null
            ? "Částku bez ubytování s tebou domluví organizátor. QR kód k platbě pak najdeš na stránce své přihlášky."
            : "Po odeslání uvidíš QR kód k platbě."}{" "}
          Lekce se doplácejí na místě.
        </p>
        {camp.cancelFees.length > 0 ? (
          <p className="text-xs text-ink-muted">
            Storno: {camp.cancelFees.map(cancelFeeText).join(", ")} z ceny. Přihlášku můžeš zrušit na její stránce.
          </p>
        ) : null}
        <label className="flex items-start gap-2.5 text-xs text-ink-muted">
          <input
            checked={consent}
            className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--k-brand)]"
            onChange={(event) => setConsent(event.target.checked)}
            type="checkbox"
          />
          <span>
            Souhlasím{camp.sections.length > 0 || camp.cancelFees.length > 0 ? " s podmínkami soustředění a s tím" : ""}, aby klub
            použil tyhle údaje k pořádání soustředění.
          </span>
        </label>
        {error ? <p className={`rounded-lg border px-3 py-2 text-sm ${noticeTone.error}`}>{error}</p> : null}
        <button
          className={buttonPrimary}
          disabled={isSending || chosenDays.length === 0 || !consent || (camp.asksHealth && !health) || !accommodation || isClosed}
          type="submit"
        >
          {isSending ? "Odesílám…" : !accommodation ? "Obsazeno" : isOwn ? "Odeslat (vlastní ubytování)" : "Odeslat přihlášku"}
        </button>
        {camp.payBy ? <p className="text-xs text-ink-soft">Zaplať do {formatCampDay(camp.payBy)}</p> : null}
        {camp.deadline ? (
          <p className="text-xs text-ink-soft">Přihlášky do {formatCampDay(camp.deadline)}</p>
        ) : null}
      </aside>
    </form>
  );
}

// In red: the accommodation is taken, and what is still possible.
function FullNotice({ camp, left }: { camp: PublicCamp; left: number }) {
  const canComeOwn = camp.ownAccommodation !== "never";

  return (
    <section className={`flex items-start gap-3 rounded-xl border-2 p-4 ${noticeTone.error}`} role="status">
      {canComeOwn ? <BedDouble className="mt-0.5 shrink-0" size={22} /> : <AlertTriangle className="mt-0.5 shrink-0" size={22} />}
      <div className="min-w-0">
        <p className="text-base font-black">
          {left > 0
            ? `Ubytování: zbývá už jen ${left} ${plural(left, "místo", "místa", "míst")}, pro pár nestačí.`
            : "Ubytování na tyhle dny je obsazené."}
        </p>
        <p className="mt-1 text-sm font-semibold">
          {canComeOwn
            ? `Na soustředění můžeš přijet s vlastním ubytováním${
                camp.ownPricePerDay === undefined
                  ? " – upravenou částku bez ubytování s tebou domluvíme."
                  : `, cena bez ubytování je ${formatCzk(camp.ownPricePerDay)} ${priceUnit(camp)}.`
              }`
            : "Zkus vybrat jiné dny, nebo se ozvi organizátorovi, kdyby se nějaké místo uvolnilo."}
        </p>
      </div>
    </section>
  );
}

function Card({ children, note, title }: { children: ReactNode; note?: string; title: string }) {
  return (
    <section className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="text-lg font-black">{title}</h2>
        {note ? <span className="text-sm font-semibold text-accent">{note}</span> : null}
      </div>
      {children}
    </section>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <p className="text-sm">
      <span className="font-semibold">{label}:</span> <span className="text-ink-muted">{value}</span>
    </p>
  );
}

function Row({ label, muted = false, value }: { label: string; muted?: boolean; value: string }) {
  return (
    <div className={`flex justify-between gap-3 ${muted ? "text-ink-soft" : "text-ink-muted"}`}>
      <dt>{label}</dt>
      <dd className="text-right font-semibold">{value}</dd>
    </div>
  );
}

function Field({
  autoComplete,
  label,
  maxLength,
  minLength,
  onChange,
  required = false,
  type = "text",
  value,
}: {
  autoComplete?: string;
  label: string;
  maxLength: number;
  minLength?: number;
  onChange: (value: string) => void;
  required?: boolean;
  type?: string;
  value: string;
}) {
  return (
    <label className="field-label">
      {label}
      <input
        autoComplete={autoComplete}
        className="field-input mt-1"
        maxLength={maxLength}
        minLength={minLength}
        onChange={(event) => onChange(event.target.value)}
        required={required}
        type={type}
        value={value}
      />
    </label>
  );
}

// A number with minus and plus.
function Stepper({
  label,
  max,
  onChange,
  value,
}: {
  label: string;
  max: number;
  onChange: (value: number) => void;
  value: number;
}) {
  const button =
    "flex h-10 w-10 items-center justify-center rounded-full border border-line-strong text-ink transition hover:border-accent hover:bg-subtle disabled:opacity-40";

  return (
    <div className="flex items-center gap-2">
      <button aria-label={`Méně lekcí: ${label}`} className={button} disabled={value === 0} onClick={() => onChange(value - 1)} type="button">
        <Minus size={16} />
      </button>
      <span aria-live="polite" className="w-8 text-center text-lg font-bold tabular-nums">
        {value}
      </span>
      <button aria-label={`Více lekcí: ${label}`} className={button} disabled={value >= max} onClick={() => onChange(value + 1)} type="button">
        <Plus size={16} />
      </button>
    </div>
  );
}
