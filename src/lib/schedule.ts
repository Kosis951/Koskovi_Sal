export type BookingStatus = "confirmed" | "maintenance";
export type BookingKind = "hall" | "individual-lesson";
// What a hall booking is. "obsazeno" and "zavreno" close the hall (the regular
// trainings at that time are cancelled), "akce" is a club event (in Info's
// planned events too), "vlastni" any other event. "seminar" and "soustredeni"
// are older club events (and what older apps still send).
export type HallEventType = "soustredeni" | "seminar" | "obsazeno" | "zavreno" | "akce" | "vlastni";

export const hallEventTypes: HallEventType[] = ["soustredeni", "seminar", "obsazeno", "zavreno", "akce", "vlastni"];

export const hallEventLabels: Record<HallEventType, string> = {
  akce: "Klubová akce",
  obsazeno: "Obsazeno",
  seminar: "Seminář",
  soustredeni: "Soustředění",
  vlastni: "Akce",
  zavreno: "Zavřeno",
};

export function isHallEventType(value: unknown): value is HallEventType {
  return hallEventTypes.includes(value as HallEventType);
}

// Whether the booking says that the hall is closed ("Zavřeno"), not taken.
export function isClosedBooking(booking: Pick<Booking, "eventType" | "status">) {
  return booking.status === "maintenance" && booking.eventType === "zavreno";
}

// "Zavřeno" with the reason, if there is one: "Zavřeno – Svátek".
export function closedTitle(title: string) {
  return /zavřen/i.test(title) ? title : `Zavřeno – ${title}`;
}

// "Obsazeno" and "Zavřeno" take the place of the regular trainings.
export function closesHall(eventType: string | undefined) {
  return eventType === "obsazeno" || eventType === "zavreno";
}

// A club event: shown in Info's planned events and marked in the calendar.
export function isClubEvent(eventType: string | undefined) {
  return eventType === "akce" || eventType === "seminar" || eventType === "soustredeni";
}

export type Booking = {
  cleanedAt?: string;
  cleanedBy?: string;
  cleanupRequired?: boolean;
  createdAt?: string;
  createdBy?: string;
  id: string;
  bookingKind?: BookingKind;
  title: string;
  organizer: string;
  date: string;
  start: string;
  end: string;
  eventType?: HallEventType;
  status: BookingStatus;
  note?: string;
  recurringKey?: string;
  trainer?: string;
  updatedAt?: string;
  updatedBy?: string;
};

export type BookingRequest = {
  name: string;
  date: string;
  start: string;
  end: string;
  eventType: HallEventType | "tanecni-lekce";
  bookingKind?: BookingKind;
  trainer?: string;
  note: string;
  cleanupRequired?: boolean;
};

export const hallSettings = {
  name: "Koškovi",
  location: "Hlavní sál",
  slotMinutes: 30,
  openingHours: [
    { day: 1, label: "Pondělí", start: "10:30", end: "22:00" },
    { day: 2, label: "Úterý", start: "10:30", end: "22:00" },
    { day: 3, label: "Středa", start: "10:30", end: "22:00" },
    { day: 4, label: "Čtvrtek", start: "10:30", end: "22:00" },
    { day: 5, label: "Pátek", start: "10:30", end: "23:00" },
    { day: 6, label: "Sobota", start: "12:00", end: "22:00" },
    { day: 0, label: "Neděle", start: "14:00", end: "21:00" },
  ],
};

export const trainerOptions = ["Barča", "Jirka", "Marek", "Šárka", "Kamča", "Externí"];

export const bookings: Booking[] = [
  {
    id: "evt-1",
    title: "Kurz latiny",
    organizer: "Studio Move",
    date: "2026-05-18",
    start: "17:00",
    end: "19:00",
    status: "confirmed",
  },
  {
    id: "evt-3",
    title: "Společenský večer",
    organizer: "Mesto",
    date: "2026-05-21",
    start: "18:00",
    end: "22:00",
    status: "confirmed",
  },
  {
    id: "evt-4",
    title: "Úklid a příprava sálu",
    organizer: "Správa sálu",
    date: "2026-05-22",
    start: "08:00",
    end: "10:00",
    status: "maintenance",
  },
  {
    id: "evt-5",
    title: "Workshop salsy",
    organizer: "Salsa Club",
    date: "2026-05-23",
    start: "14:00",
    end: "17:00",
    status: "confirmed",
  },
];

export function createTimeSlots(
  slotMinutes = hallSettings.slotMinutes,
  extraRanges: Array<{ end: string; start: string }> = [],
) {
  const slots: string[] = [];
  const starts = hallSettings.openingHours.map((hours) =>
    timeToMinutes(hours.start),
  );
  const ends = hallSettings.openingHours.map((hours) => timeToMinutes(hours.end));
  starts.push(
    ...extraRanges.map((range) =>
      floorToSlot(timeToMinutes(range.start), slotMinutes),
    ),
  );
  ends.push(
    ...extraRanges.map((range) =>
      ceilToSlot(timeToMinutes(range.end), slotMinutes),
    ),
  );
  const firstSlot = Math.min(...starts);
  const lastSlot = Math.max(...ends);

  for (
    let minutes = firstSlot;
    minutes < lastSlot;
    minutes += slotMinutes
  ) {
    slots.push(minutesToTime(minutes));
  }

  return slots;
}

export function getWeekDays(startDate = getCurrentWeekStartDate()) {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(startDate);
    date.setDate(startDate.getDate() + index);
    return date;
  });
}

function getCurrentWeekStartDate() {
  const date = new Date();
  const day = date.getDay() || 7;
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() - day + 1);

  return date;
}

const pragueDateKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  day: "2-digit",
  month: "2-digit",
  timeZone: "Europe/Prague",
  year: "numeric",
});

// Today's date in the hall's time zone, independent of where the server runs.
export function getPragueDateKey(date = new Date()) {
  return pragueDateKeyFormatter.format(date);
}

// Individual lessons carry dancers' names, so only signed-in users get them.
export function getVisibleBookings(bookings: Booking[], isSignedIn: boolean) {
  return isSignedIn
    ? bookings
    : bookings.filter((booking) => booking.bookingKind !== "individual-lesson");
}

export function formatDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

export function isSlotBooked(
  bookingList: Booking[],
  date: string,
  time: string,
  slotMinutes = hallSettings.slotMinutes,
) {
  const slotStart = timeToMinutes(time);
  const slotEnd = slotStart + slotMinutes;

  return bookingList.find((booking) => {
    const bookingStart = timeToMinutes(booking.start);
    const bookingEnd = timeToMinutes(booking.end);

    return (
      booking.date === date &&
      bookingStart < slotEnd &&
      bookingEnd > slotStart
    );
  });
}

export function getPendingCleanupBooking(
  bookingList: Booking[],
  date: string,
  time: string,
  slotMinutes = hallSettings.slotMinutes,
) {
  const hasRealBooking = isSlotBooked(bookingList, date, time, slotMinutes);

  if (hasRealBooking) {
    return undefined;
  }

  return bookingList.find((booking) => {
    return isCleanupSlot(booking, date, time, bookingList);
  });
}

export function isCleanupSlot(
  booking: Booking,
  date: string,
  time: string,
  bookingList: Booking[] = [],
) {
  if (!booking.cleanupRequired || booking.cleanedAt) {
    return false;
  }

  const slotDateTime = getDateTimeValue(date, time);
  const cleanupStart = getDateTimeValue(booking.date, booking.end);

  if (slotDateTime < cleanupStart) {
    return false;
  }

  const cleanupEnd = getCleanupEndDateTime(booking, bookingList);

  return cleanupEnd === null || slotDateTime < cleanupEnd;
}

export function getEffectiveBookingEnd(
  booking: Booking,
  bookingList: Booking[] = [],
) {
  if (!booking.cleanupRequired || booking.cleanedAt) {
    return booking.end;
  }

  const date = new Date(`${booking.date}T12:00:00`);
  const openingHours = getOpeningHoursForDate(date);
  const nextBookingStart = getCleanupEndDateTime(booking, bookingList);

  if (
    nextBookingStart &&
    formatDateKey(nextBookingStart) === booking.date &&
    (!openingHours || minutesToTime(nextBookingStart.getHours() * 60 + nextBookingStart.getMinutes()) <= openingHours.end)
  ) {
    return minutesToTime(
      nextBookingStart.getHours() * 60 + nextBookingStart.getMinutes(),
    );
  }

  return openingHours?.end ?? booking.end;
}

// A pending cleanup blocks the hall from the booking's end until the next
// booking starts (null = no following booking yet).
export function getCleanupEndDateTime(booking: Booking, bookingList: Booking[]) {
  const cleanupStart = getDateTimeValue(booking.date, booking.end).getTime();
  let nextBookingStart: number | null = null;

  for (const candidate of bookingList) {
    if (candidate.id === booking.id) {
      continue;
    }

    const candidateStart = getDateTimeValue(candidate.date, candidate.start).getTime();

    if (
      candidateStart >= cleanupStart &&
      (nextBookingStart === null || candidateStart < nextBookingStart)
    ) {
      nextBookingStart = candidateStart;
    }
  }

  return nextBookingStart === null ? null : new Date(nextBookingStart);
}

function getDateTimeValue(date: string, time: string) {
  return new Date(`${date}T${time}:00`);
}

export function getOpeningHoursForDate(date: Date) {
  return hallSettings.openingHours.find((hours) => hours.day === date.getDay());
}

export function isSlotOpen(date: Date, time: string) {
  const hours = getOpeningHoursForDate(date);

  if (!hours) {
    return false;
  }

  const slot = timeToMinutes(time);
  return slot >= timeToMinutes(hours.start) && slot < timeToMinutes(hours.end);
}

export function isDepartureSlot(
  date: Date,
  time: string,
  slotMinutes = hallSettings.slotMinutes,
) {
  const hours = getOpeningHoursForDate(date);

  if (!hours) {
    return false;
  }

  const slotStart = timeToMinutes(time);
  const slotEnd = slotStart + slotMinutes;
  const departureStart = timeToMinutes(hours.end) - 30;
  const closingTime = timeToMinutes(hours.end);

  return slotStart < closingTime && slotEnd > departureStart;
}

export function formatOpeningHoursSummary() {
  return "Po-Ct 10:30-22, Pa 10:30-23, So 12-22, Ne 14-21";
}

export function getOpeningHoursGroups() {
  return [
    { days: "Pondělí - čtvrtek", hours: "10:30-22:00" },
    { days: "Pátek", hours: "10:30-23:00" },
    { days: "Sobota", hours: "12:00-22:00" },
    { days: "Neděle", hours: "14:00-21:00" },
  ];
}

export function formatOpeningHoursForDate(date: Date) {
  const hours = getOpeningHoursForDate(date);

  if (!hours) {
    return "zavreno";
  }

  return `${hours.start}-${hours.end}`;
}

function timeToMinutes(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function floorToSlot(totalMinutes: number, slotMinutes: number) {
  return Math.floor(totalMinutes / slotMinutes) * slotMinutes;
}

function ceilToSlot(totalMinutes: number, slotMinutes: number) {
  return Math.ceil(totalMinutes / slotMinutes) * slotMinutes;
}

function minutesToTime(totalMinutes: number) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}
