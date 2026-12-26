import { randomBytes, randomUUID } from "node:crypto";
import { isDateKey } from "@/lib/booking-validation";
import {
  amountAfter,
  accommodationChoices,
  campAmount,
  campArrivals,
  campAudiences,
  campDepartures,
  campHealthChoices,
  campStyles,
  externalModes,
  lessonLimit,
  pricedCamp,
  cancellationOf,
  isCampActive,
  isCampVisible,
  maxCampCancelFees,
  maxCampDays,
  maxCampMeals,
  maxCampSections,
  maxCampTextLength,
  maxCampTitleLength,
  maxCampTrainers,
  ownAccommodationModes,
  sortedDays,
  toIban,
  type Accommodation,
  type Camp,
  type CampCancelFee,
  type CampDay,
  type CampLesson,
  type CampMeal,
  type CampRegistration,
  type CampSection,
  type CampTrainer,
  type CampViewer,
  type FreePlaces,
  type MyCamp,
  type PublicCamp,
} from "@/lib/camps";
import { isClubMember, normalizeUsername, type AdminAccess } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { can } from "@/lib/permissions";

const pragueDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" });

export function campTodayKey() {
  return pragueDate.format(new Date());
}

// The account all camps share, unless they have their own.
export function getDefaultAccount() {
  const row = getDb().prepare("SELECT data FROM camp_settings WHERE id = 1").get() as { data: string } | undefined;
  const account = row ? (JSON.parse(row.data) as { account?: unknown }).account : "";

  return typeof account === "string" ? account : "";
}

// Returns what is wrong, or null when it is saved.
export function saveDefaultAccount(value: unknown) {
  const account = typeof value === "string" ? value.replace(/\s+/g, "").slice(0, 40) : "";

  if (account && !toIban(account)) {
    return wrongAccount;
  }

  getDb()
    .prepare("INSERT INTO camp_settings (id, data) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data")
    .run(JSON.stringify({ account }));

  return null;
}

const wrongAccount = "Číslo účtu není správně (např. 19-2000145399/0800 nebo IBAN).";

type CampRow = { data: string; id: string; is_open: number };

function fromRow(row: CampRow): Camp {
  const data = JSON.parse(row.data) as Partial<Camp> &
    Omit<
      Camp,
      | "arrivalInfo"
      | "asksHealth"
      | "audience"
      | "cancelFees"
      | "departureInfo"
      | "externalMode"
      | "id"
      | "isOpen"
      | "isPlanned"
      | "maxLessons"
      | "meals"
      | "notice"
      | "ownAccommodation"
      | "payNote"
      | "phoneRequired"
      | "places"
      | "pricePeriod"
      | "sections"
      | "vsPrefix"
      | "wholeOnly"
    >;

  return {
    // What camps saved before these existed lack.
    arrivalInfo: "",
    asksHealth: false,
    audience: "all",
    cancelFees: [],
    departureInfo: "",
    externalMode: "none",
    isPlanned: false,
    maxLessons: 5,
    meals: [],
    notice: "",
    ownAccommodation: "full",
    payNote: "",
    places: 0,
    pricePeriod: "day",
    sections: [],
    vsPrefix: "",
    wholeOnly: false,
    ...data,
    // Everybody has one.
    phoneRequired: true,
    id: row.id,
    isOpen: row.is_open === 1,
    trainers: data.trainers.map((trainer) => ({ ...trainer, currency: trainer.currency ?? "CZK" })),
  };
}

// The camp as that person sees it, with their prices.
export function toPublicCamp(camp: Camp, isExternal: boolean): PublicCamp {
  const priced = pricedCamp(camp, isExternal);
  /* eslint-disable @typescript-eslint/no-unused-vars -- left out on purpose */
  const { account, externalDay, externalLesson, externalMode, externalOwnDay, vsPrefix, ...rest } = priced;

  return {
    ...rest,
    isExternal: isExternal && externalMode !== "none",
    takesLogin: true,
    trainers: rest.trainers.map(({ externalPrice, ...trainer }) => trainer),
  };
  /* eslint-enable @typescript-eslint/no-unused-vars */
}

// The nearest first.
export function getCamps() {
  return (getDb().prepare("SELECT id, data, is_open FROM camps").all() as CampRow[])
    .map(fromRow)
    .sort((left, right) => (sortedDays(left)[0]?.date ?? "").localeCompare(sortedDays(right)[0]?.date ?? ""));
}

export function campViewer(access: AdminAccess | null): CampViewer {
  return {
    isClubMember: isClubMember(access?.username),
    isManager: can.manageCamps(access),
    isSignedIn: access !== null,
  };
}

// The camps this person may register for now.
export function getActiveCamps(viewer: CampViewer) {
  const today = campTodayKey();

  return getCamps()
    .filter((camp) => isCampActive(camp, today) && isCampVisible(camp, viewer, today))
    .map((camp) => toPublicCamp(camp, !viewer.isClubMember));
}

// The camps this person may know about that are not over yet: announced ones,
// open ones and those after the deadline.
export function getPlannedCamps(viewer: CampViewer) {
  const today = campTodayKey();

  return getCamps()
    .filter(
      (camp) =>
        (camp.isOpen || camp.isPlanned) && (sortedDays(camp).at(-1)?.date ?? "") >= today && isCampVisible(camp, viewer, today),
    )
    .map((camp) => ({ ...toPublicCamp(camp, !viewer.isClubMember), isActive: isCampActive(camp, today) }));
}

export function getCamp(id: string) {
  const row = getDb().prepare("SELECT id, data, is_open FROM camps WHERE id = ?").get(id) as CampRow | undefined;

  return row ? fromRow(row) : null;
}

// The sent camp, checked (`id` of the one it changes); a string says what is
// wrong with it.
export function parseCamp(value: unknown, id?: string): Omit<Camp, "id"> | string {
  const input = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const text = (field: string, max: number) =>
    typeof input[field] === "string" ? (input[field] as string).replace(/\r\n?/g, "\n").trim().slice(0, max) : "";
  const title = text("title", maxCampTitleLength).replace(/\s+/g, " ");
  const account = text("account", 40).replace(/\s+/g, "");
  const days: CampDay[] = [];

  for (const item of Array.isArray(input.days) ? input.days.slice(0, maxCampDays) : []) {
    const day = (item ?? {}) as Record<string, unknown>;

    if (!isDateKey(day.date) || days.some((other) => other.date === day.date)) {
      return "Některý den soustředění není platný.";
    }

    days.push({
      date: day.date,
      lessons: toCount(day.lessons, 30),
      note: typeof day.note === "string" ? day.note.trim().slice(0, 200) || undefined : undefined,
      seminars: toCount(day.seminars, 20),
    });
  }

  days.sort((left, right) => left.date.localeCompare(right.date));

  const trainers: CampTrainer[] = [];

  for (const item of Array.isArray(input.trainers) ? input.trainers.slice(0, maxCampTrainers) : []) {
    const trainer = (item ?? {}) as Record<string, unknown>;
    const name = typeof trainer.name === "string" ? trainer.name.replace(/\s+/g, " ").trim().slice(0, 80) : "";

    if (!name) {
      return "Vyplň jméno každého trenéra.";
    }

    trainers.push({
      days: days
        .map((day) => day.date)
        .filter((date) => Array.isArray(trainer.days) && trainer.days.includes(date)),
      id: typeof trainer.id === "string" && /^[\w-]{1,40}$/.test(trainer.id) ? trainer.id : randomUUID(),
      currency: trainer.currency === "EUR" ? "EUR" : "CZK",
      externalPrice: typeof trainer.externalPrice === "number" ? toCount(trainer.externalPrice, 100000) : undefined,
      name,
      price: toCount(trainer.price, 100000),
    });
  }

  const cancelFees: CampCancelFee[] = [];

  for (const item of Array.isArray(input.cancelFees) ? input.cancelFees.slice(0, maxCampCancelFees) : []) {
    const fee = (item ?? {}) as Record<string, unknown>;

    cancelFees.push({ daysBefore: toCount(fee.daysBefore, 365), percent: toCount(fee.percent, 100) });
  }

  cancelFees.sort((left, right) => right.daysBefore - left.daysBefore);

  const meals: CampMeal[] = [];

  for (const item of Array.isArray(input.meals) ? input.meals.slice(0, maxCampMeals) : []) {
    const meal = (item ?? {}) as Record<string, unknown>;
    const name = typeof meal.name === "string" ? meal.name.replace(/\s+/g, " ").trim().slice(0, 60) : "";

    if (name) {
      meals.push({
        discount: typeof meal.discount === "number" && meal.discount > 0 ? toCount(meal.discount, 100000) : undefined,
        id: typeof meal.id === "string" && /^[\w-]{1,40}$/.test(meal.id) ? meal.id : randomUUID(),
        name,
      });
    }
  }

  const sections: CampSection[] = [];

  for (const item of Array.isArray(input.sections) ? input.sections.slice(0, maxCampSections) : []) {
    const section = (item ?? {}) as Record<string, unknown>;
    const name = typeof section.title === "string" ? section.title.replace(/\s+/g, " ").trim().slice(0, 80) : "";
    const body = typeof section.text === "string" ? section.text.replace(/\r\n?/g, "\n").trim().slice(0, maxCampTextLength) : "";

    if (name && body) {
      sections.push({
        id: typeof section.id === "string" && /^[\w-]{1,40}$/.test(section.id) ? section.id : randomUUID(),
        text: body,
        title: name,
      });
    }
  }

  if (input.payBy && !isDateKey(input.payBy)) {
    return "Den splatnosti není platné datum.";
  }

  if (!title) {
    return "Vyplň název soustředění.";
  }

  if (days.length === 0) {
    return "Přidej aspoň jeden den.";
  }

  if (input.deadline && !isDateKey(input.deadline)) {
    return "Uzávěrka přihlášek není platné datum.";
  }

  if (input.publicFrom && !isDateKey(input.publicFrom)) {
    return "Den zveřejnění pro všechny není platné datum.";
  }

  const vsPrefix = text("vsPrefix", 20).replace(/\s+/g, "");

  if (vsPrefix && !/^[1-9]\d{0,6}$/.test(vsPrefix)) {
    return "Variabilní symbol soustředění může mít nejvýš 7 číslic a nesmí začínat nulou.";
  }

  const sameSymbol = vsPrefix ? getCamps().find((camp) => camp.id !== id && camp.vsPrefix === vsPrefix) : undefined;

  if (sameSymbol) {
    return `Variabilní symbol ${vsPrefix} už má soustředění ${sameSymbol.title}.`;
  }

  const isOpen = input.isOpen === true;
  const pricePerDay = toCount(input.pricePerDay, 100000);

  if (account && !toIban(account)) {
    return wrongAccount;
  }

  const hasOwnPrice = typeof input.ownPricePerDay === "number";
  const optionalCount = (value: unknown) => (typeof value === "number" ? toCount(value, 100000) : undefined);
  const externalMode = externalModes.find((mode) => mode.value === input.externalMode)?.value ?? "none";
  const eurRate = typeof input.eurRate === "number" && input.eurRate > 0 ? Math.min(input.eurRate, 1000) : undefined;

  if (isOpen && (pricePerDay > 0 || (hasOwnPrice && toCount(input.ownPricePerDay, 100000) > 0)) && !account && !getDefaultAccount()) {
    return "Pro spuštění přihlášek vyplň číslo účtu, na který se bude platit.";
  }

  return {
    account,
    arrivalInfo: text("arrivalInfo", 200),
    asksHealth: input.asksHealth === true,
    // Unsaid, nobody but the club sees it.
    audience: campAudiences.find((audience) => audience.value === input.audience)?.value ?? "club",
    cancelFees,
    days,
    deadline: isDateKey(input.deadline) ? input.deadline : undefined,
    departureInfo: text("departureInfo", 200),
    description: text("description", maxCampTextLength),
    eurRate,
    externalDay: optionalCount(input.externalDay),
    externalLesson: optionalCount(input.externalLesson),
    externalMode,
    externalOwnDay: optionalCount(input.externalOwnDay),
    isOpen,
    isPlanned: input.isPlanned === true,
    maxLessons: typeof input.maxLessons === "number" ? toCount(input.maxLessons, 100) : 5,
    meals,
    notice: text("notice", 600),
    ownAccommodation: ownAccommodationModes.find((mode) => mode.value === input.ownAccommodation)?.value ?? "full",
    ownPricePerDay: hasOwnPrice ? toCount(input.ownPricePerDay, 100000) : undefined,
    payBy: isDateKey(input.payBy) ? input.payBy : undefined,
    payNote: text("payNote", 200),
    phoneRequired: true,
    place: text("place", 120),
    places: toCount(input.places, 10000),
    pricePer: input.pricePer === "couple" ? "couple" : "person",
    pricePerDay,
    pricePeriod: input.pricePeriod === "camp" ? "camp" : "day",
    publicFrom: isDateKey(input.publicFrom) ? input.publicFrom : undefined,
    sections,
    style: campStyles.find((style) => style.value === input.style)?.value ?? "ten",
    title,
    trainers,
    vsPrefix,
    wholeOnly: input.wholeOnly === true,
  };
}

function toCount(value: unknown, max: number) {
  const count = Math.round(Number(value));

  return Number.isFinite(count) ? Math.min(Math.max(count, 0), max) : 0;
}

export function saveCamp(id: string | null, input: Omit<Camp, "id">, actor: string): Camp | null {
  const { isOpen, ...data } = input;
  const now = new Date().toISOString();
  const campId = id ?? randomUUID();

  if (id && !getCamp(id)) {
    return null;
  }

  getDb()
    .prepare(
      `INSERT INTO camps (id, data, is_open, created_at, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET data = excluded.data, is_open = excluded.is_open,
         updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
    )
    .run(campId, JSON.stringify(data), isOpen ? 1 : 0, now, now, actor);

  return getCamp(campId);
}

// With everything people sent for it.
export function deleteCamp(id: string) {
  const db = getDb();

  return db.transaction(() => {
    db.prepare("DELETE FROM camp_registrations WHERE camp_id = ?").run(id);
    db.prepare("DELETE FROM camp_plans WHERE camp_id = ?").run(id);
    db.prepare("DELETE FROM camp_trainer_links WHERE camp_id = ?").run(id);

    return db.prepare("DELETE FROM camps WHERE id = ?").run(id).changes > 0;
  })();
}

// --- Registrations ---

type RegistrationRow = {
  accommodation: string;
  amount: number;
  amount_open: number;
  is_hidden: number;
  arrival: string;
  camp_id: string;
  cancel_fee: number;
  cancel_percent: number | null;
  cancelled_at: string | null;
  club: string;
  created_at: string;
  days: string;
  departure: string;
  diet: string;
  email: string;
  first_name: string;
  health: string;
  id: number;
  is_couple: number;
  is_external: number;
  last_name: string;
  lessons: string;
  meals: string;
  note: string;
  paid_at: string | null;
  partner_name: string;
  phone: string;
  token: string;
  username: string | null;
  variable_symbol: string;
};

function toRegistration(row: RegistrationRow): CampRegistration {
  return {
    accommodation: row.accommodation === "own" ? "own" : "camp",
    amount: row.amount,
    arrival: campArrivals.find((item) => item.value === row.arrival)?.value ?? "day",
    cancelFee: row.cancel_fee,
    cancelPercent: row.cancel_percent ?? undefined,
    cancelledAt: row.cancelled_at ?? undefined,
    club: row.club,
    createdAt: row.created_at,
    days: JSON.parse(row.days) as string[],
    departure: campDepartures.find((item) => item.value === row.departure)?.value ?? "day",
    diet: row.diet,
    email: row.email,
    firstName: row.first_name,
    health: campHealthChoices.find((choice) => choice.value === row.health)?.value,
    id: row.id,
    isAmountOpen: row.amount_open === 1,
    isCouple: row.is_couple === 1,
    isExternal: row.is_external === 1,
    lastName: row.last_name,
    lessons: (JSON.parse(row.lessons) as CampLesson[]).map((lesson) => ({
      ...lesson,
      currency: lesson.currency ?? "CZK",
    })),
    meals: JSON.parse(row.meals) as CampMeal[],
    note: row.note,
    paidAt: row.paid_at ?? undefined,
    partnerName: row.partner_name,
    phone: row.phone,
    username: row.username ?? undefined,
    variableSymbol: row.variable_symbol,
  };
}

type RegistrationInput = Pick<
  CampRegistration,
  | "accommodation"
  | "arrival"
  | "club"
  | "days"
  | "departure"
  | "diet"
  | "email"
  | "firstName"
  | "health"
  | "isCouple"
  | "lastName"
  | "lessons"
  | "meals"
  | "note"
  | "partnerName"
  | "phone"
>;

// The sent registration, checked against the camp; a string says what is wrong.
export function parseRegistration(camp: Camp, value: unknown): RegistrationInput | string {
  const input = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const text = (field: string, max: number) =>
    typeof input[field] === "string" ? (input[field] as string).replace(/\s+/g, " ").trim().slice(0, max) : "";
  const isCouple = input.isCouple === true;
  const firstName = text("firstName", 60);
  const lastName = text("lastName", 60);
  const partnerName = text("partnerName", 80);
  const email = text("email", 120).toLowerCase();
  const days = camp.days
    .map((day) => day.date)
    .filter((date) => Array.isArray(input.days) && input.days.includes(date));

  if (!firstName || !lastName) {
    return "Vyplň jméno a příjmení.";
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return "Vyplň platný e-mail.";
  }

  if (camp.phoneRequired && text("phone", 30).replace(/\D/g, "").length < 9) {
    return "Vyplň telefon.";
  }

  if (isCouple && !partnerName) {
    return "Vyplň jméno partnera nebo partnerky.";
  }

  if (days.length === 0) {
    return "Vyber aspoň jeden den.";
  }

  if (camp.wholeOnly && days.length < camp.days.length) {
    return "Tohle soustředění jde jen celé.";
  }

  const health = campHealthChoices.find((choice) => choice.value === input.health)?.value;

  if (input.consent !== true) {
    return "Bez souhlasu se zpracováním údajů přihlášku přijmout nejde.";
  }

  const wanted = (input.lessons && typeof input.lessons === "object" ? input.lessons : {}) as Record<string, unknown>;
  const lessons: CampLesson[] = [];

  for (const trainer of camp.trainers) {
    const count = toCount(wanted[trainer.id], 100);

    if (count === 0) {
      continue;
    }

    if (count > lessonLimit(camp, trainer, days)) {
      return camp.maxLessons > 0 && count > camp.maxLessons
        ? `U jednoho trenéra si můžeš přát nejvýš ${camp.maxLessons} lekcí.`
        : `${trainer.name} ve vybraných dnech tolik lekcí neučí.`;
    }

    lessons.push({
      count,
      currency: trainer.currency,
      name: trainer.name,
      price: trainer.price,
      trainerId: trainer.id,
    });
  }

  return {
    accommodation: input.accommodation === "own" ? "own" : "camp",
    arrival: campArrivals.find((item) => item.value === input.arrival)?.value ?? "day",
    club: text("club", 80),
    days,
    departure: campDepartures.find((item) => item.value === input.departure)?.value ?? "day",
    diet: text("diet", 300),
    email,
    firstName,
    health: camp.asksHealth ? health : undefined,
    isCouple,
    lastName,
    lessons,
    // All of them, unless said otherwise (they are included in the price).
    meals: camp.meals.filter((meal) => !Array.isArray(input.meals) || input.meals.includes(meal.id)),
    note: typeof input.note === "string" ? input.note.trim().slice(0, 600) : "",
    partnerName,
    phone: text("phone", 30),
  };
}

// Places to sleep left on each day of the camp (below zero when it is overfull).
export function getFreePlaces(camp: Pick<Camp, "days" | "id" | "places">): FreePlaces {
  if (camp.places === 0) {
    return {};
  }

  const free: FreePlaces = Object.fromEntries(camp.days.map((day) => [day.date, camp.places]));

  for (const registration of getRegistrations(camp.id)) {
    if (registration.cancelledAt || registration.accommodation === "own") {
      continue;
    }

    for (const date of registration.days) {
      if (free[date] !== undefined) {
        free[date] -= registration.isCouple ? 2 : 1;
      }
    }
  }

  return free;
}

// Returns the secret address of the registration; "twice" when the same person
// is already registered, "full" when that accommodation is not possible. The
// camp has the prices the person pays (pricedCamp).
export function addRegistration(camp: Camp, input: RegistrationInput, isExternal: boolean, username?: string) {
  const db = getDb();

  return db.transaction((): { token: string } | "full" | "twice" => {
    const same = db
      .prepare(
        `SELECT 1 FROM camp_registrations WHERE camp_id = ? AND cancelled_at IS NULL AND email = ?
         AND lower(first_name) = lower(?) AND lower(last_name) = lower(?)`,
      )
      .get(camp.id, input.email, input.firstName, input.lastName);

    if (same) {
      return "twice";
    }

    // The places are counted here, together with taking one.
    if (
      !accommodationChoices(camp, getFreePlaces(camp), input.days, input.isCouple ? 2 : 1).includes(input.accommodation)
    ) {
      return "full";
    }

    const amount = campAmount(camp, {
      accommodation: input.accommodation,
      days: input.days.length,
      isCouple: input.isCouple,
      meals: input.meals.map((meal) => meal.id),
    });
    const token = randomBytes(24).toString("base64url");
    db.prepare(
        `INSERT INTO camp_registrations (camp_id, token, username, first_name, last_name, email, phone, club,
           partner_name, is_couple, days, lessons, note, accommodation, meals, amount, amount_open, arrival, departure,
           is_external, health, diet, variable_symbol, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?)`,
      ).run(
        camp.id,
        token,
        username ?? null,
        input.firstName,
        input.lastName,
        input.email,
        input.phone,
        input.club,
        input.partnerName,
        input.isCouple ? 1 : 0,
        JSON.stringify(input.days),
        JSON.stringify(input.lessons),
        input.note,
        input.accommodation,
        JSON.stringify(input.meals),
        amount ?? 0,
        amount === null ? 1 : 0,
        input.arrival,
        input.departure,
        isExternal && camp.externalMode !== "none" ? 1 : 0,
        input.health ?? "",
        input.diet,
        new Date().toISOString(),
      );

    const { id } = db.prepare("SELECT id FROM camp_registrations WHERE token = ?").get(token) as { id: number };

    db.prepare("UPDATE camp_registrations SET variable_symbol = ? WHERE id = ?").run(nextVariableSymbol(camp, id), id);

    return { token };
  })();
}

// The payment's own number: the camp's symbol and the number of the
// registration for it, or the year and the number of the registration.
function nextVariableSymbol(camp: Camp, id: number) {
  const db = getDb();
  const isTaken = db.prepare("SELECT 1 FROM camp_registrations WHERE variable_symbol = ?");

  if (camp.vsPrefix) {
    for (let number = 1; number < 1000; number += 1) {
      const symbol = `${camp.vsPrefix}${String(number).padStart(3, "0")}`;

      if (!isTaken.get(symbol)) {
        return symbol;
      }
    }
  }

  const symbol = `${campTodayKey().slice(2, 4)}${String(id).padStart(6, "0")}`;

  // Only when somebody's camp symbol looks the same.
  return isTaken.get(symbol) ? `9${symbol}` : symbol;
}

export function getRegistrationByToken(token: string) {
  const row = getDb().prepare("SELECT * FROM camp_registrations WHERE token = ?").get(token) as
    | RegistrationRow
    | undefined;
  const camp = row ? getCamp(row.camp_id) : null;

  return row && camp
    ? { camp: { ...camp, account: camp.account || getDefaultAccount() }, registration: toRegistration(row) }
    : null;
}

// Hides the account's own registration (without a token all of them) from its
// Moje přihlášky, or shows it again; how many there are.
export function hideMyCamps(username: string, isHidden: boolean, token?: string) {
  const key = normalizeUsername(username);
  const db = getDb();
  const rows = (
    db.prepare("SELECT id, token, username FROM camp_registrations WHERE username IS NOT NULL").all() as Array<
      Pick<RegistrationRow, "id" | "token" | "username">
    >
  ).filter((row) => normalizeUsername(row.username ?? "") === key && (token === undefined || row.token === token));
  const update = db.prepare("UPDATE camp_registrations SET is_hidden = ? WHERE id = ?");

  db.transaction(() => rows.forEach((row) => update.run(isHidden ? 1 : 0, row.id)))();

  return rows.length;
}

// The account's own registrations for camps that are not over yet, without
// those it has hidden (or only those).
export function getMyCamps(username: string, isHidden = false): MyCamp[] {
  const key = normalizeUsername(username);
  const today = campTodayKey();
  const rows = getDb()
    .prepare("SELECT * FROM camp_registrations WHERE username IS NOT NULL ORDER BY id DESC")
    .all() as RegistrationRow[];

  return rows
    .filter((row) => normalizeUsername(row.username ?? "") === key && (row.is_hidden === 1) === isHidden)
    .flatMap((row) => {
      const camp = getCamp(row.camp_id);
      const days = camp ? sortedDays(camp) : [];
      const to = days.at(-1)?.date ?? "";

      return camp && to >= today
        ? {
            amount: row.amount,
            campId: camp.id,
            cancelledAt: row.cancelled_at ?? undefined,
            from: days[0].date,
            isAmountOpen: row.amount_open === 1,
            name: [`${row.first_name} ${row.last_name}`, row.partner_name].filter(Boolean).join(" a "),
            paidAt: row.paid_at ?? undefined,
            title: camp.title,
            to,
            token: row.token,
          }
        : [];
    });
}

export function getRegistrations(campId: string) {
  return (
    getDb().prepare("SELECT * FROM camp_registrations WHERE camp_id = ? ORDER BY id").all(campId) as RegistrationRow[]
  ).map(toRegistration);
}

// The secret addresses of the camp's payments, by registration (for reminders
// sent to each person; never given to the camps' managers).
export function getPaymentTokens(campId: string) {
  const rows = getDb().prepare("SELECT id, token FROM camp_registrations WHERE camp_id = ?").all(campId) as Array<{
    id: number;
    token: string;
  }>;

  return new Map(rows.map((row) => [row.id, row.token]));
}

// Whether they are the club's members: by the label of their account, or the
// club they wrote.
export function withClub(registrations: CampRegistration[]): CampRegistration[] {
  return registrations.map((registration) => ({
    ...registration,
    isClub:
      isClubMember(registration.username) ||
      /^(tk|tanecni klub)?\s*koskovi\b/.test(
        registration.club
          .normalize("NFD")
          .replace(/\p{M}+/gu, "")
          .trim()
          .toLowerCase(),
      ),
  }));
}

// The names of a registration from the organizer; a text: what is wrong.
export function parseRegistrationNames(value: unknown, isCouple: boolean) {
  const input = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const text = (field: string, max: number) =>
    typeof input[field] === "string" ? (input[field] as string).replace(/\s+/g, " ").trim().slice(0, max) : "";
  const names = { firstName: text("firstName", 60), lastName: text("lastName", 60), partnerName: isCouple ? text("partnerName", 80) : "" };

  if (!names.firstName || !names.lastName) {
    return "Vyplň jméno a příjmení.";
  }

  return isCouple && !names.partnerName ? "Vyplň jméno partnera nebo partnerky." : names;
}

// The active registration that already has this person ("Nováková Jana" too).
export function registrationOf(registrations: CampRegistration[], name: string) {
  const key = (text: string) =>
    text.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase().split(/\s+/).filter(Boolean).sort().join(" ");

  return registrations.find(
    (item) =>
      !item.cancelledAt &&
      (key(`${item.firstName} ${item.lastName}`) === key(name) || (item.isCouple && key(item.partnerName) === key(name))),
  );
}

// The days of a registration from the organizer; a text: what is wrong.
export function parseRegistrationStay(camp: Camp, value: unknown) {
  const input = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const days = sortedDays(camp)
    .map((day) => day.date)
    .filter((date) => Array.isArray(input.days) && input.days.includes(date));

  return days.length === 0
    ? "Vyber aspoň jeden den."
    : {
        arrival: campArrivals.find((item) => item.value === input.arrival)?.value ?? "day",
        days,
        departure: campDepartures.find((item) => item.value === input.departure)?.value ?? "day",
      };
}

// { paid }, { cancelled }, { amount } (as agreed), { names }, { stay } (with the
// amount for the new number of days), { partner } (for
// somebody registered alone, with the amount for two), { accommodation } or
// { isExternal } (with the amount that belongs to it, unless it is paid); what
// is left out stays.
export function updateRegistration(
  camp: Camp,
  id: number,
  change: {
    accommodation?: Accommodation;
    amount?: number;
    cancelled?: boolean;
    isExternal?: boolean;
    names?: { firstName: string; lastName: string; partnerName: string };
    paid?: boolean;
    partner?: string;
    stay?: Pick<CampRegistration, "arrival" | "days" | "departure">;
  },
) {
  const db = getDb();
  const now = new Date().toISOString();
  const registration = getRegistrations(camp.id).find((item) => item.id === id);
  const set = (column: string, value: number | string | null) =>
    db.prepare(`UPDATE camp_registrations SET ${column} = ? WHERE id = ? AND camp_id = ?`).run(value, id, camp.id);

  if (!registration) {
    return null;
  }

  if (change.names) {
    set("first_name", change.names.firstName);
    set("last_name", change.names.lastName);

    if (registration.isCouple) {
      set("partner_name", change.names.partnerName);
    }
  }

  if (change.partner && !registration.isCouple) {
    const amount = amountAfter(camp, registration, { isCouple: true });

    set("partner_name", change.partner);
    set("is_couple", 1);

    if (amount !== null) {
      set("amount", amount);
    }
  }

  if (change.stay) {
    const amount = amountAfter(camp, registration, { days: change.stay.days.length });

    set("days", JSON.stringify(change.stay.days));
    set("arrival", change.stay.arrival);
    set("departure", change.stay.departure);

    if (amount !== null) {
      set("amount", amount);
    }
  }

  if (change.paid !== undefined) {
    set("paid_at", change.paid ? now : null);
  }

  if (change.cancelled !== undefined) {
    set("cancelled_at", change.cancelled ? now : null);
    // The organizer cancels it without a fee.
    set("cancel_percent", null);
    set("cancel_fee", 0);
  }

  const accommodation = change.accommodation ?? registration.accommodation;
  const isExternal = change.isExternal ?? registration.isExternal;
  const priced = pricedCamp(camp, isExternal);

  if (isExternal !== registration.isExternal) {
    set("is_external", isExternal ? 1 : 0);
    set(
      "lessons",
      JSON.stringify(
        registration.lessons.map((lesson) => ({
          ...lesson,
          price: priced.trainers.find((trainer) => trainer.id === lesson.trainerId)?.price ?? lesson.price,
        })),
      ),
    );
  }

  if (accommodation !== registration.accommodation || isExternal !== registration.isExternal) {
    set("accommodation", accommodation);

    if (!registration.paidAt) {
      const amount = campAmount(priced, {
        accommodation,
        days: (change.stay ?? registration).days.length,
        isCouple: registration.isCouple || Boolean(change.partner),
        meals: registration.meals.map((meal) => meal.id),
      });

      set("amount", amount ?? 0);
      set("amount_open", amount === null ? 1 : 0);
    }
  }

  if (change.amount !== undefined) {
    set("amount", toCount(change.amount, 1000000));
    set("amount_open", 0);
  }

  return getRegistrations(camp.id).find((item) => item.id === id) ?? null;
}

// The person cancels it themselves, for the fee they were shown. "changed": it
// is another one meanwhile.
export function cancelOwnRegistration(token: string, shownFee: number) {
  const db = getDb();

  return db.transaction((): "cancelled" | "changed" | "impossible" => {
    const found = getRegistrationByToken(token);
    const cancellation = found ? cancellationOf(found.camp, found.registration, campTodayKey()) : null;

    if (!found || !cancellation) {
      return "impossible";
    }

    if (cancellation.fee !== shownFee) {
      return "changed";
    }

    db.prepare("UPDATE camp_registrations SET cancelled_at = ?, cancel_percent = ?, cancel_fee = ? WHERE id = ?").run(
      new Date().toISOString(),
      cancellation.percent,
      cancellation.fee,
      found.registration.id,
    );

    return "cancelled";
  })();
}

export function deleteRegistration(campId: string, id: number) {
  return getDb().prepare("DELETE FROM camp_registrations WHERE id = ? AND camp_id = ?").run(id, campId).changes > 0;
}
