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
  currency: CampCurrency;
  // One lesson for people outside the club (external prices); undefined: the
  // same as `price`.
  externalPrice?: number;
  // One lesson, paid on the spot.
  price: number;
};

// A camp where the signed-in person teaches; the token leads to their lessons
// (/soustredeni/trener/<token>).
export type CampTeaching = { from: string; title: string; to: string; token: string; trainer: string };

// A camp whose timetable is out, for everybody (/soustredeni/<id>/rozpis).
export type CampTimetableLink = { from: string; id: string; title: string; to: string };

export type CampCurrency = "CZK" | "EUR";

// What people outside the club (without the "TK Koškovi" label) pay: the same,
// their own prices, or a fixed surcharge.
export const externalModes = [
  { label: "Stejné ceny pro všechny", value: "none" },
  { label: "Vlastní ceny", value: "price" },
  { label: "Pevná přirážka", value: "surcharge" },
] as const;

export type ExternalMode = (typeof externalModes)[number]["value"];

// Who sees the camp and may register: the club's members ("TK Koškovi"),
// everybody signed in, or everybody.
export const campAudiences = [
  { label: "Jen TK Koškovi", value: "club" },
  { label: "Všichni přihlášení", value: "members" },
  { label: "Úplně všichni", value: "all" },
] as const;

export type CampAudience = (typeof campAudiences)[number]["value"];

// Coming with one's own accommodation: once the places are gone, any time, or
// not at all (a full camp takes no more registrations).
export const ownAccommodationModes = [
  { label: "Až když dojdou místa", value: "full" },
  { label: "Kdykoli", value: "always" },
  { label: "Ne, pak už je plno", value: "never" },
] as const;

export type OwnAccommodation = (typeof ownAccommodationModes)[number]["value"];

// A meal (or another thing) included in the price; people say what they want.
// Discount: how much less a person pays without it (for the whole camp).
export type CampMeal = { discount?: number; id: string; name: string };

// What people should know: what to bring, the conditions…
export type CampSection = { id: string; text: string; title: string };

// The price is for a day, or for the whole camp (fewer days: in proportion).
export type CampPricePeriod = "camp" | "day";

// Whether the person's health certificate is at the dance sport union (ČSTS),
// or they bring it.
export const campHealthChoices = [
  { label: "Mám platnou v evidenci ČSTS", value: "csts" },
  { label: "Doložím ji na místě", value: "bring" },
] as const;

export type CampHealth = (typeof campHealthChoices)[number]["value"];

// Cancelling that many days before the camp (or later) costs that much of the
// price.
export type CampCancelFee = { daysBefore: number; percent: number };

// Coming later on the first day, leaving earlier on the last one.
export const campArrivals = [
  { label: "Od začátku programu", value: "day" },
  { label: "Až odpoledne", value: "afternoon" },
  { label: "Až večer", value: "evening" },
] as const;
export const campDepartures = [
  { label: "Po skončení programu", value: "day" },
  { label: "Už večer", value: "evening" },
  { label: "Už odpoledne", value: "afternoon" },
  { label: "Už dopoledne", value: "morning" },
] as const;

export type CampArrival = (typeof campArrivals)[number]["value"];
export type CampDeparture = (typeof campDepartures)[number]["value"];

export type Camp = {
  // The account for the payments ("19-2000145399/0800" or an IBAN); empty: the
  // one all camps share.
  account: string;
  // "v pátek do 14:15, seminář od 14:45"
  arrivalInfo: string;
  // People say how it is with their health certificate.
  asksHealth: boolean;
  audience: CampAudience;
  cancelFees: CampCancelFee[];
  days: CampDay[];
  // The last day to register.
  deadline?: string;
  departureInfo: string;
  description: string;
  // CZK for 1 EUR, to show lessons in euros in crowns too.
  eurRate?: number;
  // Per day for people outside the club: the price, or the surcharge.
  externalDay?: number;
  // The surcharge for a lesson (in the trainer's currency).
  externalLesson?: number;
  externalMode: ExternalMode;
  // Their price per day without the accommodation.
  externalOwnDay?: number;
  id: string;
  isOpen: boolean;
  // Shown among the planned events before the registrations start.
  isPlanned: boolean;
  // Lessons one registration may ask one trainer for; 0: no limit.
  maxLessons: number;
  meals: CampMeal[];
  // Something important, shown highlighted.
  notice: string;
  ownAccommodation: OwnAccommodation;
  // Without the accommodation; undefined: the amount is agreed with each
  // person.
  ownPricePerDay?: number;
  // The last day to pay, and how else ("nebo v hotovosti Šárce").
  payBy?: string;
  payNote: string;
  // The phone has to be filled in.
  phoneRequired: boolean;
  place: string;
  // Places to sleep (people); 0: no limit.
  places: number;
  pricePer: "couple" | "person";
  // The price for the period (all the prices here are for it).
  pricePerDay: number;
  pricePeriod: CampPricePeriod;
  // From this day everybody sees it, whatever the audience is.
  publicFrom?: string;
  sections: CampSection[];
  style: CampStyle;
  title: string;
  trainers: CampTrainer[];
  // What the variable symbols of its payments start with (then the number of
  // the registration); empty: the year.
  vsPrefix: string;
  // Only for all the days.
  wholeOnly: boolean;
};

// What people see: the prices are the ones they pay (isExternal: higher, as
// they are not the club's members); the account is only on one's own payment.
export type PublicCamp = Omit<
  Camp,
  "account" | "externalDay" | "externalLesson" | "externalMode" | "externalOwnDay" | "vsPrefix"
> & {
  isExternal: boolean;
  // Whoever is not signed in chooses a login in the registration (an older web
  // does not take it).
  takesLogin?: boolean;
};

export type CampLesson = { count: number; currency: CampCurrency; name: string; price: number; trainerId: string };

export type Accommodation = "camp" | "own";

export type CampRegistration = {
  accommodation: Accommodation;
  amount: number;
  arrival: CampArrival;
  // What the person pays after cancelling it themselves.
  cancelFee: number;
  cancelPercent?: number;
  cancelledAt?: string;
  club: string;
  createdAt: string;
  days: string[];
  departure: CampDeparture;
  // Allergies and what they do not eat.
  diet: string;
  email: string;
  firstName: string;
  health?: CampHealth;
  id: number;
  // The amount is still to be agreed.
  isAmountOpen: boolean;
  // A member of the club (only for the camps' managers).
  isClub?: boolean;
  // Who sees its lessons as their own (only for the camps' managers).
  seenBy?: string[];
  isCouple: boolean;
  // Pays the prices for people outside the club.
  isExternal: boolean;
  lastName: string;
  lessons: CampLesson[];
  meals: CampMeal[];
  note: string;
  paidAt?: string;
  partnerName: string;
  phone: string;
  username?: string;
  variableSymbol: string;
};

// One of the signed-in person's own registrations.
export type MyCamp = {
  amount: number;
  campId: string;
  cancelledAt?: string;
  from: string;
  isAmountOpen: boolean;
  // Whose it is: one account may have sent it for more people.
  name: string;
  paidAt?: string;
  title: string;
  to: string;
  // The address of the payment.
  token: string;
};

export const maxCampTitleLength = 80;
export const maxCampTextLength = 3000;
export const maxCampDays = 21;
export const maxCampTrainers = 30;
export const maxCampMeals = 12;
export const maxCampSections = 10;
export const maxCampCancelFees = 10;

export function sortedDays(camp: Pick<Camp, "days">) {
  return [...camp.days].sort((left, right) => left.date.localeCompare(right.date));
}

// Registration is possible: open, before the deadline and before the camp ends.
export function isCampActive(camp: Pick<Camp, "days" | "deadline" | "isOpen">, todayKey: string) {
  const last = sortedDays(camp).at(-1);

  return Boolean(
    camp.isOpen && last && last.date >= todayKey && (!camp.deadline || camp.deadline >= todayKey),
  );
}

// The camp itself; lessons are paid on the spot. Null: to be agreed. `meals`:
// the ids of those the person wants.
export function campAmount(
  camp: Pick<Camp, "days" | "meals" | "ownPricePerDay" | "pricePer" | "pricePerDay" | "pricePeriod">,
  stay: { accommodation?: Accommodation; days: number; isCouple: boolean; meals: string[] },
) {
  const price = stay.accommodation === "own" ? camp.ownPricePerDay : camp.pricePerDay;

  if (price === undefined) {
    return null;
  }

  const people = stay.isCouple ? 2 : 1;
  const base =
    camp.pricePeriod === "camp" ? Math.round((price * stay.days) / Math.max(camp.days.length, 1)) : price * stay.days;
  const discount = camp.meals
    .filter((meal) => !stay.meals.includes(meal.id))
    .reduce((sum, meal) => sum + (meal.discount ?? 0), 0);

  return Math.max(base * (stay.isCouple && camp.pricePer === "person" ? 2 : 1) - (stay.days > 0 ? discount * people : 0), 0);
}

// "za den a osobu", "za soustředění a pár"
export function priceUnit(camp: Pick<Camp, "pricePer" | "pricePeriod">) {
  return `za ${camp.pricePeriod === "camp" ? "soustředění" : "den"} a ${camp.pricePer === "couple" ? "pár" : "osobu"}`;
}

// The amount once a partner is added or the number of days changes; null: it
// stays (paid already, agreed by hand, or the same).
export function amountAfter(
  camp: Camp,
  registration: Pick<
    CampRegistration,
    "accommodation" | "amount" | "days" | "isAmountOpen" | "isCouple" | "isExternal" | "meals" | "paidAt"
  >,
  change: { days?: number; isCouple?: boolean },
) {
  const priced = pricedCamp(camp, registration.isExternal);
  const amount = (days: number, isCouple: boolean) =>
    campAmount(priced, {
      accommodation: registration.accommodation,
      days,
      isCouple,
      meals: registration.meals.map((meal) => meal.id),
    });
  const after = amount(change.days ?? registration.days.length, change.isCouple ?? registration.isCouple);

  return registration.paidAt ||
    registration.isAmountOpen ||
    registration.amount !== amount(registration.days.length, registration.isCouple) ||
    after === registration.amount
    ? null
    : after;
}

// How a person may cancel their registration today; null: they cannot (it is
// cancelled, or the camp has started).
export type CampCancellation = { fee: number; percent: number };

export function cancellationOf(
  camp: Pick<Camp, "cancelFees" | "days">,
  registration: Pick<CampRegistration, "amount" | "cancelledAt">,
  todayKey: string,
): CampCancellation | null {
  const first = sortedDays(camp)[0]?.date;

  if (!first || registration.cancelledAt || todayKey > first) {
    return null;
  }

  const left = Math.round((Date.parse(`${first}T12:00:00Z`) - Date.parse(`${todayKey}T12:00:00Z`)) / 86_400_000);
  const percent = Math.max(0, ...camp.cancelFees.filter((fee) => left <= fee.daysBefore).map((fee) => fee.percent));

  return { fee: Math.round((registration.amount * percent) / 100), percent };
}

// "Jen TK Koškovi, od 5. 12. všichni"
export function audienceText(camp: Pick<Camp, "audience" | "publicFrom">, todayKey: string) {
  const label = campAudiences.find((audience) => audience.value === camp.audience)?.label ?? "";

  if (camp.audience === "all" || !camp.publicFrom) {
    return label;
  }

  return camp.publicFrom <= todayKey ? "Úplně všichni" : `${label}, od ${formatCampDay(camp.publicFrom)} všichni`;
}

// "14 dní předem a později 50 %"
export function cancelFeeText(fee: CampCancelFee) {
  const when =
    fee.daysBefore === 0
      ? "v den začátku"
      : fee.daysBefore === 1
        ? "den předem a později"
        : `${fee.daysBefore} ${plural(fee.daysBefore, "den", "dny", "dní")} předem a později`;

  return `${when} ${fee.percent} %`;
}

export function arrivalText(registration: Pick<CampRegistration, "arrival" | "departure">) {
  return [
    registration.arrival === "day" ? "" : `příjezd: ${campArrivals.find((item) => item.value === registration.arrival)?.label.toLowerCase()}`,
    registration.departure === "day"
      ? ""
      : `odjezd: ${campDepartures.find((item) => item.value === registration.departure)?.label.toLowerCase()}`,
  ]
    .filter(Boolean)
    .join(", ");
}

// Places left on each day ({} without a limit).
export type FreePlaces = Record<string, number>;

// Places left for the whole stay; null: no limit.
export function freeForDays(free: FreePlaces, days: string[]) {
  const left = days.flatMap((date) => free[date] ?? []);

  return left.length > 0 ? Math.max(Math.min(...left), 0) : null;
}

// How somebody may come on those days: in the camp's accommodation while there
// are places, on their own as the camp says.
export function accommodationChoices(
  camp: Pick<Camp, "ownAccommodation">,
  free: FreePlaces,
  days: string[],
  people: number,
): Accommodation[] {
  const left = freeForDays(free, days);
  const hasPlace = left === null || left >= people;

  return [
    ...(hasPlace ? (["camp"] as const) : []),
    ...(camp.ownAccommodation === "always" || (camp.ownAccommodation === "full" && !hasPlace) ? (["own"] as const) : []),
  ];
}

export type CampViewer = { isClubMember: boolean; isManager: boolean; isSignedIn: boolean };

// May this person see the camp and register?
export function isCampVisible(camp: Pick<Camp, "audience" | "publicFrom">, viewer: CampViewer, todayKey: string) {
  return (
    camp.audience === "all" ||
    (camp.publicFrom !== undefined && camp.publicFrom <= todayKey) ||
    viewer.isManager ||
    (camp.audience === "members" ? viewer.isSignedIn : viewer.isClubMember)
  );
}

// The camp with the prices this person pays.
export function pricedCamp<T extends Camp>(camp: T, isExternal: boolean): T {
  if (!isExternal || camp.externalMode === "none") {
    return camp;
  }

  const isSurcharge = camp.externalMode === "surcharge";
  const day = camp.externalDay ?? 0;

  return {
    ...camp,
    ownPricePerDay: isSurcharge
      ? camp.ownPricePerDay === undefined
        ? undefined
        : camp.ownPricePerDay + day
      : camp.externalOwnDay ?? camp.ownPricePerDay,
    pricePerDay: isSurcharge ? camp.pricePerDay + day : camp.externalDay ?? camp.pricePerDay,
    trainers: camp.trainers.map((trainer) => ({
      ...trainer,
      price: isSurcharge ? trainer.price + (camp.externalLesson ?? 0) : trainer.externalPrice ?? trainer.price,
    })),
  };
}

// How many lessons one registration may ask the trainer for.
export function lessonLimit(camp: Pick<Camp, "days" | "maxLessons">, trainer: CampTrainer, days?: string[]) {
  const given = trainerLessons(camp, trainer, days);

  return camp.maxLessons > 0 ? Math.min(given, camp.maxLessons) : given;
}

export function formatPrice(price: number, currency: CampCurrency) {
  return currency === "EUR" ? `${new Intl.NumberFormat("cs-CZ").format(price)} €` : formatCzk(price);
}

// "1 800 Kč + 120 € (asi 4 800 Kč)"; empty when there are none.
export function lessonsTotal(lessons: Array<{ count: number; currency: CampCurrency; price: number }>, eurRate?: number) {
  const sum = (currency: CampCurrency) =>
    lessons
      .filter((lesson) => lesson.currency === currency)
      .reduce((total, lesson) => total + lesson.count * lesson.price, 0);
  const czk = sum("CZK");
  const eur = sum("EUR");
  const text = [czk > 0 ? formatCzk(czk) : "", eur > 0 ? formatPrice(eur, "EUR") : ""].filter(Boolean).join(" + ");

  return eur > 0 && eurRate ? `${text} (asi ${formatCzk(Math.round(czk + eur * eurRate))})` : text;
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
