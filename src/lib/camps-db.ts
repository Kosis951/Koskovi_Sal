import { randomBytes, randomUUID } from "node:crypto";
import { isDateKey } from "@/lib/booking-validation";
import {
  campAmount,
  campStyles,
  isCampActive,
  maxCampDays,
  maxCampTextLength,
  maxCampTitleLength,
  maxCampTrainers,
  sortedDays,
  toIban,
  trainerLessons,
  type Camp,
  type CampDay,
  type CampLesson,
  type CampRegistration,
  type CampTrainer,
  type PublicCamp,
} from "@/lib/camps";
import { getDb } from "@/lib/db";

const pragueDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" });

export function campTodayKey() {
  return pragueDate.format(new Date());
}

type CampRow = { data: string; id: string; is_open: number };

function fromRow(row: CampRow): Camp {
  return { ...(JSON.parse(row.data) as Omit<Camp, "id" | "isOpen">), id: row.id, isOpen: row.is_open === 1 };
}

export function toPublicCamp(camp: Camp): PublicCamp {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- left out on purpose
  const { account, ...rest } = camp;

  return rest;
}

// The nearest first.
export function getCamps() {
  return (getDb().prepare("SELECT id, data, is_open FROM camps").all() as CampRow[])
    .map(fromRow)
    .sort((left, right) => (sortedDays(left)[0]?.date ?? "").localeCompare(sortedDays(right)[0]?.date ?? ""));
}

export function getActiveCamps() {
  const today = campTodayKey();

  return getCamps()
    .filter((camp) => isCampActive(camp, today))
    .map(toPublicCamp);
}

export function getCamp(id: string) {
  const row = getDb().prepare("SELECT id, data, is_open FROM camps WHERE id = ?").get(id) as CampRow | undefined;

  return row ? fromRow(row) : null;
}

// The sent camp, checked; a string says what is wrong with it.
export function parseCamp(value: unknown): Omit<Camp, "id"> | string {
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
      name,
      price: toCount(trainer.price, 100000),
    });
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

  const isOpen = input.isOpen === true;
  const pricePerDay = toCount(input.pricePerDay, 100000);

  if (account && !toIban(account)) {
    return "Číslo účtu není správně (např. 19-2000145399/0800 nebo IBAN).";
  }

  if (isOpen && pricePerDay > 0 && !account) {
    return "Pro spuštění přihlášek vyplň číslo účtu, na který se bude platit.";
  }

  return {
    account,
    days,
    deadline: isDateKey(input.deadline) ? input.deadline : undefined,
    description: text("description", maxCampTextLength),
    isOpen,
    place: text("place", 120),
    pricePer: input.pricePer === "couple" ? "couple" : "person",
    pricePerDay,
    style: campStyles.find((style) => style.value === input.style)?.value ?? "ten",
    title,
    trainers,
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

    return db.prepare("DELETE FROM camps WHERE id = ?").run(id).changes > 0;
  })();
}

// --- Registrations ---

type RegistrationRow = {
  amount: number;
  camp_id: string;
  cancelled_at: string | null;
  club: string;
  created_at: string;
  days: string;
  email: string;
  first_name: string;
  id: number;
  is_couple: number;
  last_name: string;
  lessons: string;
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
    amount: row.amount,
    cancelledAt: row.cancelled_at ?? undefined,
    club: row.club,
    createdAt: row.created_at,
    days: JSON.parse(row.days) as string[],
    email: row.email,
    firstName: row.first_name,
    id: row.id,
    isCouple: row.is_couple === 1,
    lastName: row.last_name,
    lessons: JSON.parse(row.lessons) as CampLesson[],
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
  "club" | "days" | "email" | "firstName" | "isCouple" | "lastName" | "lessons" | "note" | "partnerName" | "phone"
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

  if (isCouple && !partnerName) {
    return "Vyplň jméno partnera nebo partnerky.";
  }

  if (days.length === 0) {
    return "Vyber aspoň jeden den.";
  }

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

    if (count > trainerLessons(camp, trainer, days)) {
      return `${trainer.name} ve vybraných dnech tolik lekcí neučí.`;
    }

    lessons.push({ count, name: trainer.name, price: trainer.price, trainerId: trainer.id });
  }

  return {
    club: text("club", 80),
    days,
    email,
    firstName,
    isCouple,
    lastName,
    lessons,
    note: typeof input.note === "string" ? input.note.trim().slice(0, 600) : "",
    partnerName,
    phone: text("phone", 30),
  };
}

// Returns the secret address of the registration, or null when the same
// person is already registered.
export function addRegistration(camp: Camp, input: RegistrationInput, username?: string) {
  const db = getDb();

  return db.transaction(() => {
    const same = db
      .prepare(
        `SELECT 1 FROM camp_registrations WHERE camp_id = ? AND cancelled_at IS NULL AND email = ?
         AND lower(first_name) = lower(?) AND lower(last_name) = lower(?)`,
      )
      .get(camp.id, input.email, input.firstName, input.lastName);

    if (same) {
      return null;
    }

    const token = randomBytes(24).toString("base64url");
    db.prepare(
        `INSERT INTO camp_registrations (camp_id, token, username, first_name, last_name, email, phone, club,
           partner_name, is_couple, days, lessons, note, amount, variable_symbol, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?)`,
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
        campAmount(camp, input.days.length, input.isCouple),
        new Date().toISOString(),
      );

    // The payment's own number: the year and the registration.
    const { id } = db.prepare("SELECT id FROM camp_registrations WHERE token = ?").get(token) as { id: number };

    db.prepare("UPDATE camp_registrations SET variable_symbol = ? WHERE id = ?").run(
      `${campTodayKey().slice(2, 4)}${String(id).padStart(6, "0")}`,
      id,
    );

    return token;
  })();
}

export function getRegistrationByToken(token: string) {
  const row = getDb().prepare("SELECT * FROM camp_registrations WHERE token = ?").get(token) as
    | RegistrationRow
    | undefined;
  const camp = row ? getCamp(row.camp_id) : null;

  return row && camp ? { camp, registration: toRegistration(row) } : null;
}

export function getRegistrations(campId: string) {
  return (
    getDb().prepare("SELECT * FROM camp_registrations WHERE camp_id = ? ORDER BY id").all(campId) as RegistrationRow[]
  ).map(toRegistration);
}

// { paid } or { cancelled }; what is left out stays.
export function updateRegistration(campId: string, id: number, change: { cancelled?: boolean; paid?: boolean }) {
  const db = getDb();
  const now = new Date().toISOString();

  if (change.paid !== undefined) {
    db.prepare("UPDATE camp_registrations SET paid_at = ? WHERE id = ? AND camp_id = ?").run(
      change.paid ? now : null,
      id,
      campId,
    );
  }

  if (change.cancelled !== undefined) {
    db.prepare("UPDATE camp_registrations SET cancelled_at = ? WHERE id = ? AND camp_id = ?").run(
      change.cancelled ? now : null,
      id,
      campId,
    );
  }

  return getRegistrations(campId).find((registration) => registration.id === id) ?? null;
}

export function deleteRegistration(campId: string, id: number) {
  return getDb().prepare("DELETE FROM camp_registrations WHERE id = ? AND camp_id = ?").run(id, campId).changes > 0;
}
