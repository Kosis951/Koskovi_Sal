// Training camps ("soustředění") and registrations for them, shared by the
// server and the pages.

export const campStyles = [
  { label: "Latina", value: "lat" },
  { label: "Standard", value: "stt" },
  { label: "10 tanců", value: "ten" },
] as const;

export type CampStyle = (typeof campStyles)[number]["value"];

// One day's timetable: how many seminars, and how many lessons each trainer
// gives that day.
export type CampDay = { date: string; lessons: number; note?: string; seminars: number };

export type CampTrainer = {
  // The days the trainer teaches.
  days: string[];
  id: string;
  name: string;
  // One lesson, paid on the spot.
  price: number;
};

export type Camp = {
  // The club's account for the payments ("19-2000145399/0800" or an IBAN).
  account: string;
  days: CampDay[];
  // The last day to register.
  deadline?: string;
  description: string;
  id: string;
  isOpen: boolean;
  place: string;
  pricePer: "couple" | "person";
  pricePerDay: number;
  style: CampStyle;
  title: string;
  trainers: CampTrainer[];
};

// What everybody sees (the account is only on one's own payment).
export type PublicCamp = Omit<Camp, "account">;

export type CampLesson = { count: number; name: string; price: number; trainerId: string };

export type CampRegistration = {
  amount: number;
  cancelledAt?: string;
  club: string;
  createdAt: string;
  days: string[];
  email: string;
  firstName: string;
  id: number;
  isCouple: boolean;
  lastName: string;
  lessons: CampLesson[];
  note: string;
  paidAt?: string;
  partnerName: string;
  phone: string;
  username?: string;
  variableSymbol: string;
};

export const maxCampTitleLength = 80;
export const maxCampTextLength = 3000;
export const maxCampDays = 21;
export const maxCampTrainers = 30;

export function sortedDays(camp: Pick<Camp, "days">) {
  return [...camp.days].sort((left, right) => left.date.localeCompare(right.date));
}

// Registration is possible: open, before the deadline and before the camp ends.
export function isCampActive(camp: PublicCamp, todayKey: string) {
  const last = sortedDays(camp).at(-1);

  return Boolean(
    camp.isOpen && last && last.date >= todayKey && (!camp.deadline || camp.deadline >= todayKey),
  );
}

// The camp itself; lessons are paid on the spot.
export function campAmount(camp: Pick<Camp, "pricePer" | "pricePerDay">, days: number, isCouple: boolean) {
  return camp.pricePerDay * days * (isCouple && camp.pricePer === "person" ? 2 : 1);
}

// How many lessons a trainer gives at the camp (on the given days).
export function trainerLessons(camp: Pick<Camp, "days">, trainer: CampTrainer, days?: string[]) {
  return camp.days
    .filter((day) => trainer.days.includes(day.date) && (!days || days.includes(day.date)))
    .reduce((sum, day) => sum + day.lessons, 0);
}

// "2 semináře a 6 lekcí"
export function dayProgram(day: CampDay) {
  return [
    day.seminars > 0 ? `${day.seminars} ${plural(day.seminars, "seminář", "semináře", "seminářů")}` : "",
    day.lessons > 0 ? `${day.lessons} ${plural(day.lessons, "lekce", "lekce", "lekcí")}` : "",
  ]
    .filter(Boolean)
    .join(" a ");
}

export function plural(count: number, one: string, few: string, many: string) {
  return count === 1 ? one : count >= 2 && count <= 4 ? few : many;
}

export function formatCzk(amount: number) {
  return `${new Intl.NumberFormat("cs-CZ").format(amount)} Kč`;
}

const dayFormat = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", timeZone: "UTC", weekday: "short" });

export function formatCampDay(key: string) {
  return dayFormat.format(new Date(`${key}T12:00:00Z`));
}

export function formatCampRange(camp: Pick<Camp, "days">) {
  const days = sortedDays(camp);

  if (days.length === 0) {
    return "";
  }

  return days.length === 1
    ? formatCampDay(days[0].date)
    : `${formatCampDay(days[0].date)} – ${formatCampDay(days[days.length - 1].date)}`;
}

// --- Payment ---

// A Czech account number or an IBAN as an IBAN; null when it is not valid.
export function toIban(account: string): string | null {
  const text = account.replace(/\s+/g, "").toUpperCase();

  if (/^CZ\d{22}$/.test(text)) {
    return mod97(`${text.slice(4)}1235${text.slice(2, 4)}`) === 1 ? text : null;
  }

  const match = /^(?:(\d{1,6})-)?(\d{2,10})\/(\d{4})$/.exec(text);

  if (!match) {
    return null;
  }

  const prefix = (match[1] ?? "").padStart(6, "0");
  const number = match[2].padStart(10, "0");

  // The check digit the banks use, so a typo does not get through.
  if (!isMod11(prefix, [10, 5, 8, 4, 2, 1]) || !isMod11(number, [6, 3, 7, 9, 10, 5, 8, 4, 2, 1]) || /^0+$/.test(number)) {
    return null;
  }

  const bban = `${match[3]}${prefix}${number}`;

  return `CZ${String(98 - mod97(`${bban}123500`)).padStart(2, "0")}${bban}`;
}

function isMod11(digits: string, weights: number[]) {
  return [...digits].reduce((sum, digit, index) => sum + Number(digit) * weights[index], 0) % 11 === 0;
}

function mod97(digits: string) {
  return [...digits].reduce((rest, digit) => (rest * 10 + Number(digit)) % 97, 0);
}

// The text of the Czech payment QR code ("QR platba").
export function paymentQrText(input: { account: string; amount: number; message: string; variableSymbol: string }) {
  const iban = toIban(input.account);

  if (!iban) {
    return null;
  }

  const message = input.message
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .replace(/[^A-Za-z0-9 .,:/()+-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);

  return `SPD*1.0*ACC:${iban}*AM:${input.amount.toFixed(2)}*CC:CZK*X-VS:${input.variableSymbol}*MSG:${message}`;
}
