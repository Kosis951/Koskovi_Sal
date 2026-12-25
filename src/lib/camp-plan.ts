// The timetable of a camp's lessons, made from what people asked for. Shared
// by the editor (which makes it) and the server (which keeps it).
import { sortedDays, type Camp, type CampRegistration } from "@/lib/camps";
import type { ScheduleDay } from "@/lib/public-schedule";

// Nobody teaches then (lunch, a seminar for everybody), or just the trainer
// whose seminar it is. Without a date it is every day. `teaching`: trainers
// who give lessons during one for everybody anyway (in the other hall).
// `dates`: the days when there are more of them (`date` is the first one).
export type PlanBreak = { date: string; dates?: string[]; from: string; teaching?: string[]; title: string; to: string; trainerId: string };

// Another hall for a while on one day: the trainers teach there then too,
// over lunch or a seminar as well (for the lessons that did not fit in).
export type PlanHall = { date: string; from: string; to: string; trainerIds: string[] };

export type PlanSettings = {
  // Coming in the afternoon or in the evening: lessons from this time.
  arrivalAfternoon: string;
  arrivalEvening: string;
  breaks: PlanBreak[];
  extraHalls?: PlanHall[];
  // The club's members get their lessons first when there are not enough.
  clubFirst: boolean;
  // Leaving in the morning…: lessons until this time.
  departureAfternoon: string;
  departureEvening: string;
  departureMorning: string;
  // Two lessons with the same trainer rather right after each other.
  inPairs: boolean;
  lessonMinutes: number;
  // Lessons of one person right after each other.
  maxInRow: number;
  // Lessons of one person in a day; 0: no limit (they are spread anyway).
  maxPerDay: number;
  // Per day, when the lessons are: "9:00–12:00, 13:30–18:00".
  windows: Record<string, string>;
};

export type PlanLesson = {
  date: string;
  end: string;
  // Stays where it is when the timetable is made again.
  isLocked: boolean;
  registrationId: number;
  start: string;
  trainerId: string;
};

// The trainer does not teach then.
export type PlanBlock = { date: string; start: string; trainerId: string };

// Lessons the organiser marked as not fitting in: the person does not get
// them and the timetable does not try to place them any more.
export type PlanDecline = { count: number; registrationId: number; trainerId: string };

export type CampPlan = {
  blocked: PlanBlock[];
  declined?: PlanDecline[];
  // People see their own lessons with their registration.
  isPublished: boolean;
  lessons: PlanLesson[];
  settings: PlanSettings;
  updatedAt?: string;
};

// What a person sees of it.
export type OwnPlanLesson = { date: string; end: string; start: string; trainer: string };

export type PlanSlot = { date: string; end: string; start: string };

type PlanCamp = Pick<Camp, "days" | "trainers">;
type PlanPerson = Pick<
  CampRegistration,
  "arrival" | "days" | "departure" | "firstName" | "id" | "isClub" | "isCouple" | "lastName" | "lessons" | "partnerName"
>;

// A shorter break than this still counts as right after each other.
const restMinutes = 15;

export const maxPlanLessons = 3000;
export const maxPlanBreaks = 100;

export function toMinutes(time: string) {
  const [hours, minutes] = time.split(":").map(Number);

  return hours * 60 + minutes;
}

export function toTime(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export function isPlanTime(value: unknown): value is string {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

// "9:00–12:00, 13.30 - 18:00" → the times from and to, in minutes.
export function parseWindows(text: string) {
  return [...text.matchAll(/(\d{1,2})[:.](\d{2})\s*[-–—]\s*(\d{1,2})[:.](\d{2})/g)]
    .map((match) => ({
      from: Number(match[1]) * 60 + Number(match[2]),
      to: Number(match[3]) * 60 + Number(match[4]),
    }))
    .filter((window) => window.from < window.to && window.to <= 24 * 60)
    .sort((left, right) => left.from - right.from);
}

// The days of a block; none: every day.
export function blockDays(pause: Pick<PlanBreak, "date" | "dates">) {
  return pause.dates?.length ? pause.dates : pause.date ? [pause.date] : [];
}

const isOnDay = (pause: PlanBreak, date: string) => pause.date === "" || blockDays(pause).includes(date);

// The block on these days, in order; none: every day.
export function withDays(pause: PlanBreak, days: string[]): PlanBreak {
  const sorted = [...new Set(days)].sort();
  const next = { ...pause, date: sorted[0] ?? "" };

  delete next.dates;

  return sorted.length > 1 ? { ...next, dates: sorted } : next;
}

// The breaks of a day that a trainer has (without one: those of everybody).
export function dayBreaks(settings: Pick<PlanSettings, "breaks">, date: string, trainerId = "") {
  return settings.breaks
    .filter(
      (pause) =>
        pause.from < pause.to &&
        isOnDay(pause, date) &&
        (pause.trainerId === "" || pause.trainerId === trainerId) &&
        !(trainerId !== "" && pause.trainerId === "" && pause.teaching?.includes(trainerId)),
    )
    .sort((left, right) => left.from.localeCompare(right.from));
}

// The times of the lessons of a day; a trainer's go on right after their
// seminar.
export function daySlots(
  settings: Pick<PlanSettings, "breaks" | "extraHalls" | "lessonMinutes" | "windows">,
  date: string,
  trainerId = "",
): PlanSlot[] {
  const slots: PlanSlot[] = [];
  let free = 0;
  let windows = parseWindows(settings.windows[date] ?? "");

  for (const pause of dayBreaks(settings, date, trainerId)) {
    const from = toMinutes(pause.from);
    const to = toMinutes(pause.to);

    windows = windows.flatMap((window) =>
      [
        { from: window.from, to: Math.min(window.to, from) },
        { from: Math.max(window.from, to), to: window.to },
      ].filter((part) => part.from < part.to),
    );
  }

  // The trainer's time in another hall, whatever the breaks.
  const halls = (settings.extraHalls ?? [])
    .filter((hall) => trainerId !== "" && hall.date === date && hall.trainerIds.includes(trainerId) && hall.from < hall.to)
    .map((hall) => ({ from: toMinutes(hall.from), to: toMinutes(hall.to) }));

  windows = [...windows, ...halls]
    .sort((left, right) => left.from - right.from)
    .reduce<Array<{ from: number; to: number }>>((merged, window) => {
      const last = merged.at(-1);

      if (last && window.from <= last.to) {
        last.to = Math.max(last.to, window.to);
      } else {
        merged.push({ ...window });
      }

      return merged;
    }, []);

  for (const window of windows) {
    let start = Math.max(window.from, free);

    for (; start + settings.lessonMinutes <= window.to; start += settings.lessonMinutes) {
      slots.push({ date, end: toTime(start + settings.lessonMinutes), start: toTime(start) });
    }

    free = Math.max(free, start);
  }

  return slots;
}

// Whether the timetable of a day shows the block. One of that very day always
// (a morning exercise is before the lessons); one of every day not before the
// camp starts or after it ends, and a lunch only among the lessons.
function isInDay(camp: Pick<Camp, "days">, settings: Pick<PlanSettings, "windows">, date: string, pause: PlanBreak) {
  if (blockDays(pause).includes(date)) {
    return true;
  }

  const windows = parseWindows(settings.windows[date] ?? "");
  const from = toMinutes(pause.from);
  const isBefore = windows.length === 0 || from < windows[0].from;
  const isAfter = windows.length === 0 || from >= Math.max(...windows.map((window) => window.to));

  if (!isBefore && !isAfter) {
    return true;
  }

  const days = sortedDays(camp);

  return !isRest(pause) && !(isBefore && date === days[0]?.date) && !(isAfter && date === days.at(-1)?.date);
}

// The block a trainer has then: the one that starts, or one that still goes on.
export function blockAt(settings: Pick<PlanSettings, "breaks">, date: string, trainerId: string, start: string) {
  const blocks = dayBreaks(settings, date, trainerId);

  return blocks.find((pause) => pause.from === start) ?? blocks.find((pause) => pause.from <= start && pause.to > start);
}

// Whether the block is anywhere in the timetable: not when its trainer is away
// that day, or when all of them teach during it.
export function isBlockShown(camp: PlanCamp, settings: PlanSettings, pause: PlanBreak) {
  return camp.trainers.some((trainer) =>
    trainer.days.some((date) => dayBreaks(settings, date, trainer.id).includes(pause) && isInDay(camp, settings, date, pause)),
  );
}

// What is in the timetable of a day, by the time it starts: the lessons (all
// trainers' together) and the breaks.
export function dayRows(camp: PlanCamp, settings: PlanSettings, date: string): PlanSlot[] {
  const trainers = camp.trainers.filter((trainer) => trainer.days.includes(date));
  const rows = new Map<string, PlanSlot>();

  for (const slot of trainers.flatMap((trainer) => daySlots(settings, date, trainer.id))) {
    rows.set(slot.start, slot);
  }

  for (const pause of trainers.flatMap((trainer) => dayBreaks(settings, date, trainer.id))) {
    if (!rows.has(pause.from) && isInDay(camp, settings, date, pause)) {
      rows.set(pause.from, { date, end: pause.to, start: pause.from });
    }
  }

  return rows.size === 0 ? [] : [...rows.values()].sort(inOrder);
}

export const lunchBreak: PlanBreak = { date: "", from: "12:00", title: "Oběd", to: "13:30", trainerId: "" };

// A new block to change by hand: a seminar of the first trainer or something
// of one's own from when the day starts, a movement class right before that.
export function newBlock(camp: PlanCamp, settings: PlanSettings, kind: "custom" | "movement" | "seminar"): PlanBreak {
  const date = sortedDays(camp)[0]?.date ?? "";
  const start = parseWindows(settings.windows[date] ?? "")[0]?.from ?? 9 * 60;

  if (kind === "movement" && start >= 45) {
    return { date, from: toTime(start - 45), title: "Pohybovka", to: toTime(start), trainerId: "" };
  }

  return {
    date,
    from: toTime(Math.min(start, 22 * 60)),
    title: kind === "seminar" ? "Seminář" : kind === "movement" ? "Pohybovka" : "",
    to: toTime(Math.min(start, 22 * 60) + 60),
    trainerId: kind === "seminar" ? (camp.trainers.find((trainer) => trainer.days.includes(date))?.id ?? "") : "",
  };
}

// Times for the number of lessons the camp has that day, around the lunch; the
// first day of a camp usually starts in the afternoon.
export function suggestWindows(camp: PlanCamp, lessonMinutes = 45) {
  return Object.fromEntries(
    sortedDays(camp).map((day, index) => {
      const isAfternoon = index === 0 && camp.days.length > 1 && day.lessons <= 6;
      const morning = isAfternoon ? 0 : Math.min(day.lessons, Math.floor(180 / lessonMinutes));
      const afternoon = day.lessons - morning;

      const from = morning > 0 ? 9 * 60 : isAfternoon ? 15 * 60 : 13 * 60 + 30;
      const last = afternoon > 0 ? (isAfternoon ? 15 * 60 : 13 * 60 + 30) + afternoon * lessonMinutes : from + morning * lessonMinutes;

      return [day.date, day.lessons > 0 ? `${toTime(from)}–${toTime(Math.min(last, 23 * 60 + 59))}` : ""];
    }),
  );
}

export function emptyPlan(camp: PlanCamp): CampPlan {
  return {
    blocked: [],
    isPublished: false,
    lessons: [],
    settings: {
      arrivalAfternoon: "13:00",
      arrivalEvening: "17:00",
      breaks: [lunchBreak],
      clubFirst: true,
      departureAfternoon: "14:00",
      departureEvening: "17:00",
      departureMorning: "11:00",
      inPairs: true,
      lessonMinutes: 45,
      maxInRow: 2,
      maxPerDay: 0,
      windows: suggestWindows(camp),
    },
  };
}

// Is the person at the camp then?
export function isPresent(
  person: Pick<PlanPerson, "arrival" | "days" | "departure">,
  slot: PlanSlot,
  settings: PlanSettings,
) {
  if (!person.days.includes(slot.date)) {
    return false;
  }

  const days = [...person.days].sort();

  if (slot.date === days[0] && person.arrival !== "day") {
    if (slot.start < (person.arrival === "evening" ? settings.arrivalEvening : settings.arrivalAfternoon)) {
      return false;
    }
  }

  if (slot.date === days.at(-1) && person.departure !== "day") {
    const until =
      person.departure === "evening"
        ? settings.departureEvening
        : person.departure === "afternoon"
          ? settings.departureAfternoon
          : settings.departureMorning;

    if (slot.end > until) {
      return false;
    }
  }

  return true;
}

export function planName(person: Pick<PlanPerson, "firstName" | "isCouple" | "lastName" | "partnerName">) {
  const surname = person.partnerName.trim().split(/\s+/).at(-1);

  return person.isCouple && surname ? `${person.lastName} / ${surname}` : `${person.firstName} ${person.lastName}`.trim();
}

// Their lessons are in the timetable, but not whose they are.
export const nameless = <Person extends Pick<PlanPerson, "firstName" | "isCouple" | "lastName" | "partnerName">>(person: Person): Person => ({
  ...person,
  firstName: "Lekce",
  isCouple: false,
  lastName: "",
  partnerName: "",
});

// The people of a registration: a couple is two, and somebody registered both
// in a couple and alone is still one person.
function peopleOf(person: PlanPerson) {
  const fold = (name: string) =>
    name.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

  return [
    ...new Set(
      [`${person.firstName} ${person.lastName}`, ...(person.isCouple && person.partnerName.trim() ? [person.partnerName] : [])].map(
        fold,
      ),
    ),
  ];
}

// How many of a person's lessons with a trainer were marked as not fitting in.
export function declinedCount(plan: Pick<CampPlan, "declined">, registrationId: number, trainerId: string) {
  return (plan.declined ?? [])
    .filter((item) => item.registrationId === registrationId && item.trainerId === trainerId)
    .reduce((sum, item) => sum + item.count, 0);
}

// The lessons to place: what the person asked for, without the declined ones.
function wanted(plan: Pick<CampPlan, "declined">, person: Pick<PlanPerson, "id" | "lessons">, trainerId: string) {
  const count = person.lessons.find((item) => item.trainerId === trainerId)?.count ?? 0;

  return Math.max(count - declinedCount(plan, person.id, trainerId), 0);
}

// Marks `count` of the lessons as not fitting in (0: they fit again).
export function withDeclined(
  plan: Pick<CampPlan, "declined">,
  registrationId: number,
  trainerId: string,
  count: number,
): PlanDecline[] {
  const others = (plan.declined ?? []).filter((item) => !(item.registrationId === registrationId && item.trainerId === trainerId));

  return count > 0 ? [...others, { count, registrationId, trainerId }] : others;
}

export const slotKey = (slot: { date: string; start: string; trainerId: string }) =>
  `${slot.trainerId}|${slot.date}|${slot.start}`;

// The lesson (by its slotKey) at another time of the same trainer; a lesson
// that is there already goes where the first one was. Moved by hand: both stay
// there when the timetable is made again.
export function moveLesson(lessons: PlanLesson[], from: string, to: PlanSlot & { trainerId: string }): PlanLesson[] {
  const lesson = lessons.find((item) => slotKey(item) === from);
  const target = slotKey(to);

  if (!lesson || lesson.trainerId !== to.trainerId || target === from) {
    return lessons;
  }

  return lessons.map((item) => {
    const place = slotKey(item) === from ? to : slotKey(item) === target ? lesson : null;

    return place ? { ...item, date: place.date, end: place.end, isLocked: true, start: place.start } : item;
  });
}

const inOrder = (left: { date: string; start: string }, right: { date: string; start: string }) =>
  left.date.localeCompare(right.date) || left.start.localeCompare(right.start);

// Longest row of lessons right after each other, how many times two are, and
// whether some are at the same time. `lessons` are of one day, in order.
function dayShape(lessons: Array<{ end: string; start: string }>) {
  let isOverlap = false;
  let longest = lessons.length > 0 ? 1 : 0;
  let pairs = 0;
  let row = 1;

  for (let index = 1; index < lessons.length; index++) {
    const gap = toMinutes(lessons[index].start) - toMinutes(lessons[index - 1].end);

    isOverlap ||= gap < 0;
    row = gap < restMinutes ? row + 1 : 1;
    pairs += gap < restMinutes ? 1 : 0;
    longest = Math.max(longest, row);
  }

  return { isOverlap, longest, pairs };
}

// What is wrong with the lessons, by slotKey (after moving them by hand, or
// when registrations changed).
export function planProblems(
  camp: PlanCamp,
  people: PlanPerson[],
  plan: Pick<CampPlan, "blocked" | "declined" | "lessons" | "settings">,
) {
  const problems = new Map<string, string[]>();
  const add = (lesson: PlanLesson, text: string) => {
    const list = problems.get(slotKey(lesson)) ?? [];

    if (!list.includes(text)) {
      problems.set(slotKey(lesson), [...list, text]);
    }
  };
  const byId = new Map(people.map((person) => [person.id, person]));
  const slots = new Set(
    camp.days.flatMap((day) =>
      camp.trainers.flatMap((item) =>
        daySlots(plan.settings, day.date, item.id).map((slot) => `${item.id}|${slot.date}|${slot.start}|${slot.end}`),
      ),
    ),
  );
  const blocked = new Set(plan.blocked.map(slotKey));
  const byPersonDay = new Map<string, PlanLesson[]>();
  const taken = new Set<string>();
  const given = new Map<string, number>();

  for (const lesson of [...plan.lessons].sort(inOrder)) {
    const person = byId.get(lesson.registrationId);
    const trainer = camp.trainers.find((item) => item.id === lesson.trainerId);

    if (!person) {
      add(lesson, "přihláška už neplatí");
      continue;
    }

    if (!trainer?.days.includes(lesson.date)) {
      add(lesson, "trenér tam ten den není");
    } else if (blocked.has(slotKey(lesson))) {
      add(lesson, "trenér v tu dobu neučí");
    }

    // In another hall the trainer teaches whatever the breaks.
    const isInHall = (plan.settings.extraHalls ?? []).some(
      (hall) =>
        hall.date === lesson.date && hall.trainerIds.includes(lesson.trainerId) && hall.from <= lesson.start && hall.to >= lesson.end,
    );
    const pause = isInHall
      ? undefined
      : dayBreaks(plan.settings, lesson.date, lesson.trainerId).find((item) => item.from < lesson.end && item.to > lesson.start);

    if (pause) {
      add(lesson, `kryje se: ${pause.title || "pauza"}`);
    } else if (!slots.has(`${lesson.trainerId}|${lesson.date}|${lesson.start}|${lesson.end}`)) {
      add(lesson, "mimo časy lekcí");
    }

    if (taken.has(slotKey(lesson))) {
      add(lesson, "dvě lekce ve stejnou dobu");
    }

    if (!isPresent(person, lesson, plan.settings)) {
      add(lesson, "v tu dobu tam není");
    }

    taken.add(slotKey(lesson));

    const wish = `${lesson.registrationId}|${lesson.trainerId}`;
    given.set(wish, (given.get(wish) ?? 0) + 1);

    if ((given.get(wish) ?? 0) > wanted(plan, person, lesson.trainerId)) {
      add(lesson, "lekce navíc");
    }

    for (const name of peopleOf(person)) {
      const key = `${name}|${lesson.date}`;
      byPersonDay.set(key, [...(byPersonDay.get(key) ?? []), lesson]);
    }
  }

  for (const lessons of byPersonDay.values()) {
    const shape = dayShape(lessons);

    lessons.forEach((lesson, index) => {
      const row = [lesson];

      for (let at = index - 1; at >= 0 && toMinutes(row[0].start) - toMinutes(lessons[at].end) < restMinutes; at--) {
        row.unshift(lessons[at]);
      }

      if (shape.longest > plan.settings.maxInRow && row.length > plan.settings.maxInRow) {
        add(lesson, `víc než ${plan.settings.maxInRow} lekce za sebou`);
      }

      if (index > 0 && lessons[index - 1].end > lesson.start) {
        add(lesson, "ve stejnou dobu má jinou lekci");
        add(lessons[index - 1], "ve stejnou dobu má jinou lekci");
      }

      if (plan.settings.maxPerDay > 0 && index >= plan.settings.maxPerDay) {
        add(lesson, "moc lekcí v jeden den");
      }
    });
  }

  return problems;
}

export type UnplacedLesson = { count: number; reason: string; registrationId: number; trainerId: string };

// The wished lessons that are not in the timetable.
export function unplacedLessons(
  camp: PlanCamp,
  people: PlanPerson[],
  plan: Pick<CampPlan, "blocked" | "declined" | "lessons" | "settings">,
): UnplacedLesson[] {
  const blocked = new Set(plan.blocked.map(slotKey));
  const taken = new Set(plan.lessons.map(slotKey));

  return people.flatMap((person) =>
    person.lessons.flatMap((wish) => {
      const trainer = camp.trainers.find((item) => item.id === wish.trainerId);
      const placed = plan.lessons.filter(
        (lesson) => lesson.registrationId === person.id && lesson.trainerId === wish.trainerId,
      ).length;

      const count = wanted(plan, person, wish.trainerId);

      if (placed >= count) {
        return [];
      }

      const open = camp.days
        .filter((day) => trainer?.days.includes(day.date))
        .flatMap((day) => daySlots(plan.settings, day.date, wish.trainerId))
        .filter((slot) => !blocked.has(slotKey({ ...slot, trainerId: wish.trainerId })));
      const present = open.filter((slot) => isPresent(person, slot, plan.settings));
      const free = open.filter((slot) => !taken.has(slotKey({ ...slot, trainerId: wish.trainerId })));

      return [
        {
          count: count - placed,
          reason: !trainer
            ? "trenér už na soustředění není"
            : present.length < count
              ? "s trenérem se tam potkají jen krátce"
              : free.length === 0
                ? "trenér má plno"
                : "nevychází to s ostatními lekcemi a pravidly",
          registrationId: person.id,
          trainerId: wish.trainerId,
        },
      ];
    }),
  );
}

// A small generator of random numbers, so the same seed makes the same plan.
function randomFrom(seed: number) {
  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;

    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

// What a lesson costs for each day later than the trainer's first one.
const laterDay = 60;

// Makes the timetable: the locked lessons stay, the others are placed so that
// nobody is in two places, has too many lessons in a row or lessons while away.
// The trainers' first days are filled first; within that everybody's lessons
// are spread over the days, those with the same trainer rather two together.
// (Simulated annealing.)
export function makePlan(camp: PlanCamp, people: PlanPerson[], plan: CampPlan, seed = 1): PlanLesson[] {
  const { settings } = plan;
  const random = randomFrom(seed);
  const byId = new Map(people.map((person) => [person.id, person]));
  const trainers = new Map(camp.trainers.map((trainer) => [trainer.id, trainer]));
  const locked = plan.lessons.filter(
    (lesson) => lesson.isLocked && byId.has(lesson.registrationId) && trainers.has(lesson.trainerId),
  );
  const blocked = new Set(plan.blocked.map(slotKey));
  const isLockedOver = (slot: PlanSlot, trainerId: string) =>
    locked.some(
      (lesson) =>
        lesson.trainerId === trainerId && lesson.date === slot.date && lesson.start < slot.end && lesson.end > slot.start,
    );
  const inPairs = settings.inPairs && settings.maxInRow > 1 && settings.maxPerDay !== 1;

  // isExtra: only in the hall there is for a while.
  type Slot = PlanSlot & { index: number; isExtra: boolean; trainerId: string };
  const slots: Slot[] = [];
  const trainerSlots = new Map<string, Slot[]>();

  for (const trainer of camp.trainers) {
    for (const day of sortedDays(camp).filter((item) => trainer.days.includes(item.date))) {
      const usual = new Set(daySlots({ ...settings, extraHalls: [] }, day.date, trainer.id).map((slot) => slot.start));

      for (const slot of daySlots(settings, day.date, trainer.id)) {
        const full = { ...slot, index: slots.length, isExtra: !usual.has(slot.start), trainerId: trainer.id };

        if (!blocked.has(slotKey(full)) && !isLockedOver(slot, trainer.id)) {
          slots.push(full);
          trainerSlots.set(trainer.id, [...(trainerSlots.get(trainer.id) ?? []), full]);
        }
      }
    }
  }

  // One item is one lesson to place.
  type Item = { isClub: boolean; people: number[]; registrationId: number; slot: number; slots: Slot[]; trainerId: string };
  const items: Item[] = [];
  const personIndex = new Map<string, number>();
  const indexOf = (name: string) => {
    if (!personIndex.has(name)) {
      personIndex.set(name, personIndex.size);
    }

    return personIndex.get(name) as number;
  };

  for (const person of people) {
    const names = peopleOf(person).map(indexOf);

    for (const wish of person.lessons) {
      const done = locked.filter(
        (lesson) => lesson.registrationId === person.id && lesson.trainerId === wish.trainerId,
      ).length;
      const possible = (trainerSlots.get(wish.trainerId) ?? []).filter((slot) => isPresent(person, slot, settings));

      for (let count = done; count < wanted(plan, person, wish.trainerId); count++) {
        items.push({
          isClub: person.isClub ?? false,
          people: names,
          registrationId: person.id,
          slot: -1,
          slots: possible,
          trainerId: wish.trainerId,
        });
      }
    }
  }

  // The lessons of each person, and how much of each day they are there.
  type Held = { date: string; end: string; start: string; trainerId: string };
  const held: Held[][] = Array.from({ length: personIndex.size }, () => []);
  const presence: Array<Record<string, number>> = Array.from({ length: personIndex.size }, () => ({}));

  for (const person of people) {
    for (const index of peopleOf(person).map(indexOf)) {
      for (const day of camp.days) {
        const all = daySlots(settings, day.date);
        const there = all.filter((slot) => isPresent(person, slot, settings)).length;

        presence[index][day.date] = Math.max(presence[index][day.date] ?? 0, 0.5 + (0.5 * there) / Math.max(all.length, 1));
      }
    }
  }

  for (const lesson of locked) {
    const person = byId.get(lesson.registrationId);

    for (const index of person ? peopleOf(person).map(indexOf) : []) {
      held[index].push(lesson);
    }
  }

  const occupant: number[] = slots.map(() => -1);

  // Infinity: against the rules.
  function personCost(index: number) {
    const days = new Map<string, Held[]>();
    let cost = 0;

    for (const lesson of held[index]) {
      const list = days.get(lesson.date);

      if (list) {
        list.push(lesson);
      } else {
        days.set(lesson.date, [lesson]);
      }
    }

    for (const [date, lessons] of days) {
      if (settings.maxPerDay > 0 && lessons.length > settings.maxPerDay) {
        return Infinity;
      }

      lessons.sort((left, right) => (left.start < right.start ? -1 : 1));

      const shape = dayShape(lessons);

      if (shape.isOverlap || shape.longest > settings.maxInRow) {
        return Infinity;
      }

      const sameTrainer = new Map<string, number>();

      for (const lesson of lessons) {
        sameTrainer.set(lesson.trainerId, (sameTrainer.get(lesson.trainerId) ?? 0) + 1);
      }

      if (inPairs) {
        // Two with one trainer right after each other are one block.
        let together = 0;

        for (let at = 1; at < lessons.length; at++) {
          together += lessons[at].trainerId === lessons[at - 1].trainerId && lessons[at].start === lessons[at - 1].end ? 1 : 0;
        }

        cost += (14 * (lessons.length - together) ** 2 + 4 * lessons.length ** 2) / (presence[index][date] || 0.5);
        cost += 3 * (shape.pairs - together);
      } else {
        cost += (10 * lessons.length ** 2) / (presence[index][date] || 0.5);
        cost += 3 * shape.pairs;
      }

      for (const count of sameTrainer.values()) {
        cost += 4 * Math.max(count - (inPairs ? 2 : 1), 0) ** 2;
      }
    }

    return cost;
  }

  // What is missing: the first missing lesson of a person hurts less than the
  // next ones, so nobody loses all of them.
  const wishItems = new Map<string, Item[]>();

  for (const item of items) {
    const key = `${item.registrationId}`;
    wishItems.set(key, [...(wishItems.get(key) ?? []), item]);
  }

  function missingCost(registrationId: number) {
    const list = wishItems.get(`${registrationId}`) ?? [];
    const missing = list.filter((item) => item.slot < 0).length;
    const weight = settings.clubFirst && list[0]?.isClub ? 4 : 1;

    return weight * (1000 * missing + (600 * missing ** 2) / Math.max(list.length, 1));
  }

  // Which of the trainer's days it is: the first ones are filled first, so
  // that the trainer does not start with a free day and teach later instead;
  // another hall comes after all of them. Always less than a missing lesson.
  const dayOrder = new Map(
    [...trainerSlots].map(([trainerId, all]) => [
      trainerId,
      new Map([...new Set(all.map((slot) => slot.date))].sort().map((date, order) => [date, Math.min(order, 12)])),
    ]),
  );

  // A trainer's day goes from its first time without holes: every free time
  // before the last lesson costs about as much as a person's worse day.
  function trainerCost(trainerId: string, date: string) {
    const day = (trainerSlots.get(trainerId) ?? []).filter((slot) => slot.date === date);
    const used = day.map((slot, position) => (occupant[slot.index] >= 0 ? position : -1)).filter((position) => position >= 0);

    const days = dayOrder.get(trainerId);
    const later = used.reduce((sum, position) => sum + (day[position].isExtra ? Math.min(days?.size ?? 0, 12) : (days?.get(date) ?? 0)), 0);

    return used.length === 0 ? 0 : 40 * (used[used.length - 1] + 1 - used.length) + laterDay * later;
  }

  function put(item: Item, at: number) {
    const index = items.indexOf(item);

    if (item.slot >= 0) {
      const old = slots[item.slot];

      for (const person of item.people) {
        held[person].splice(
          held[person].findIndex(
            (lesson) => lesson.date === old.date && lesson.start === old.start && lesson.trainerId === old.trainerId,
          ),
          1,
        );
      }

      if (occupant[item.slot] === index) {
        occupant[item.slot] = -1;
      }
    }

    item.slot = at;

    if (at >= 0) {
      for (const person of item.people) {
        held[person].push(slots[at]);
      }

      occupant[at] = index;
    }
  }

  const steps = items.length === 0 ? 0 : Math.min(40_000 + items.length * 900, 320_000);

  for (let step = 0; step < steps; step++) {
    const item = items[Math.floor(random() * items.length)];

    if (item.slots.length === 0) {
      continue;
    }

    const target = random() < 0.02 ? -1 : item.slots[Math.floor(random() * item.slots.length)].index;

    if (target === item.slot) {
      continue;
    }

    const other = target >= 0 && occupant[target] >= 0 ? items[occupant[target]] : null;
    const from = item.slot;

    // The other lesson goes where this one was, if its person is there then.
    const otherTo = other && from >= 0 && other.slots.some((slot) => slot.index === from) ? from : -1;
    const affected = [...new Set([...item.people, ...(other?.people ?? [])])];
    const registrations = [...new Set([item.registrationId, ...(other ? [other.registrationId] : [])])];
    const days = [...new Set([from, target].filter((at) => at >= 0).map((at) => slots[at].date))];
    const cost = () =>
      affected.reduce((sum, person) => sum + personCost(person), 0) +
      registrations.reduce((sum, id) => sum + missingCost(id), 0) +
      days.reduce((sum, date) => sum + trainerCost(item.trainerId, date), 0);

    const before = cost();

    put(item, -1);

    if (other) {
      put(other, -1);
    }

    put(item, target);

    if (other && otherTo >= 0) {
      put(other, otherTo);
    }

    const change = cost() - before;
    const heat = 400 * (0.5 / 400) ** (step / steps);

    // A locked lesson against the rules makes everything infinite: then only
    // what does not make it worse is compared (NaN is refused).
    if (!(change <= 0 || random() < Math.exp(-change / heat))) {
      put(item, -1);

      if (other) {
        put(other, -1);
      }

      put(item, from);

      if (other) {
        put(other, target);
      }
    }
  }

  return [
    ...locked,
    ...items
      .filter((item) => item.slot >= 0)
      .map((item) => ({
        date: slots[item.slot].date,
        end: slots[item.slot].end,
        isLocked: false,
        registrationId: item.registrationId,
        start: slots[item.slot].start,
        trainerId: item.trainerId,
      })),
  ].sort((left, right) => inOrder(left, right) || left.trainerId.localeCompare(right.trainerId));
}

// Adds the lessons that are missing (into the free times, another hall
// included); the others stay where they are.
export function fillPlan(camp: PlanCamp, people: PlanPerson[], plan: CampPlan, seed = 1): PlanLesson[] {
  const locked = new Map(plan.lessons.map((lesson) => [slotKey(lesson), lesson.isLocked]));

  return makePlan(camp, people, { ...plan, lessons: plan.lessons.map((lesson) => ({ ...lesson, isLocked: true })) }, seed).map(
    (lesson) => (locked.has(slotKey(lesson)) ? { ...lesson, isLocked: locked.get(slotKey(lesson)) === true } : lesson),
  );
}

// The lessons of one registration, for the person.
export function ownPlanLessons(camp: PlanCamp, plan: CampPlan | null, registrationId: number): OwnPlanLesson[] {
  if (!plan?.isPublished) {
    return [];
  }

  return plan.lessons
    .filter((lesson) => lesson.registrationId === registrationId)
    .sort(inOrder)
    .map((lesson) => ({
      date: lesson.date,
      end: lesson.end,
      start: lesson.start,
      trainer: camp.trainers.find((trainer) => trainer.id === lesson.trainerId)?.name ?? "",
    }));
}

// The lunch or a break, not a seminar.
export const isRest = (pause: Pick<PlanBreak, "title">) => /oběd|večeř|snídan|pauz|přestáv/i.test(pause.title || "pauza");

// Whether the trainer teaches in the other hall then: over a break of the
// others, or in the hall there is for a while.
export function isInOtherHall(settings: Pick<PlanSettings, "breaks" | "extraHalls">, slot: Pick<PlanLesson, "date" | "start" | "trainerId">) {
  return (
    (settings.extraHalls ?? []).some(
      (hall) => hall.date === slot.date && hall.trainerIds.includes(slot.trainerId) && hall.from <= slot.start && hall.to > slot.start,
    ) ||
    settings.breaks.some(
      (pause) =>
        pause.trainerId === "" &&
        isOnDay(pause, slot.date) &&
        pause.teaching?.includes(slot.trainerId) &&
        pause.from <= slot.start &&
        pause.to > slot.start,
    )
  );
}

// One trainer's lessons and breaks by the days, as a visiting trainer's
// schedule is shown.
export function trainerDays(camp: PlanCamp, people: PlanPerson[], plan: CampPlan, trainerId: string): ScheduleDay[] {
  const names = new Map(people.map((person) => [person.id, planName(person)]));
  const trainers = camp.trainers.filter((trainer) => trainer.id === trainerId);

  return sortedDays(camp).flatMap(({ date }) => {
    const lessons = plan.lessons
      .filter((lesson) => lesson.trainerId === trainerId && lesson.date === date && names.has(lesson.registrationId))
      .map((lesson) => ({
        end: lesson.end,
        kind: "lesson" as const,
        start: lesson.start,
        text: `${names.get(lesson.registrationId)}${isInOtherHall(plan.settings, lesson) ? " (druhý sál)" : ""}`,
      }));
    // Only the breaks while the trainer is there.
    const starts = new Set(dayRows({ ...camp, trainers }, plan.settings, date).map((row) => row.start));
    const breaks = dayBreaks(plan.settings, date, trainerId)
      .filter((pause) => starts.has(pause.from) && !lessons.some((lesson) => lesson.start === pause.from))
      .map((pause) => ({
        end: pause.to,
        kind: isRest(pause) ? ("break" as const) : ("group" as const),
        start: pause.from,
        text: pause.title || "Pauza",
      }));

    return lessons.length + breaks.length > 0
      ? [{ dateKey: date, rows: [...lessons, ...breaks].sort((left, right) => left.start.localeCompare(right.start)) }]
      : [];
  });
}

// What the apps show of a plan: the server works it out for them, so the rules
// are in one place. What is in each time they know from the plan itself.
export function planView(camp: PlanCamp, people: PlanPerson[], plan: CampPlan) {
  const { settings } = plan;
  const byId = new Map(people.map((person) => [person.id, person]));
  const problems = planProblems(camp, people, plan);
  const unplaced = unplacedLessons(camp, people, plan);
  const trainerName = (id: string) => camp.trainers.find((trainer) => trainer.id === id)?.name ?? "";
  const days = sortedDays(camp).map((day) => {
    const trainers = camp.trainers.filter((trainer) => trainer.days.includes(day.date));
    const slots = new Map(
      trainers.map((trainer) => [trainer.id, new Set(daySlots(settings, day.date, trainer.id).map((slot) => slot.start))]),
    );
    const counts = [...slots.values()].map((starts) => starts.size);

    return {
      date: day.date,
      // How many lessons a trainer can give; the camp says how many they should.
      least: counts.length > 0 ? Math.min(...counts) : 0,
      lessons: day.lessons,
      most: counts.length > 0 ? Math.max(...counts) : 0,
      rows: dayRows(camp, settings, day.date).map((row) => ({
        cells: trainers.map((trainer) => {
          const pause = blockAt(settings, day.date, trainer.id, row.start);
          const isSlot = slots.get(trainer.id)?.has(row.start) ?? false;

          return {
            isSlot,
            issues: problems.get(slotKey({ date: day.date, start: row.start, trainerId: trainer.id })) ?? [],
            pause: !isSlot && pause?.from === row.start ? `${pause.title || "Pauza"} do ${pause.to}` : "",
            trainerId: trainer.id,
          };
        }),
        end: row.end,
        start: row.start,
      })),
    };
  });
  const shown = new Set(
    days.flatMap((day) =>
      day.rows.flatMap((row) =>
        row.cells
          .filter((cell) => cell.isSlot)
          .map((cell) => slotKey({ date: day.date, start: row.start, trainerId: cell.trainerId })),
      ),
    ),
  );

  return {
    days,
    // Outside the times (they were changed since).
    outside: plan.lessons.filter((lesson) => !shown.has(slotKey(lesson)) && byId.has(lesson.registrationId)).length,
    people: people
      .filter((person) => person.lessons.length > 0)
      .map((person) => ({
        // Both of a couple with the first names, to search in.
        fullName: [person.firstName, person.lastName, person.partnerName].filter(Boolean).join(" "),
        id: person.id,
        name: planName(person),
        wishes: person.lessons.map(({ count, trainerId }) => ({ count, trainerId })),
      })),
    problems: problems.size,
    trainers: camp.trainers.map(({ id, name }) => ({ id, name })),
    unplaced: unplaced.map((item) => {
      const person = byId.get(item.registrationId);

      return {
        count: item.count,
        name: person ? planName(person) : "",
        reason: item.reason,
        registrationId: item.registrationId,
        trainer: trainerName(item.trainerId),
        trainerId: item.trainerId,
      };
    }),
    // Marked as not fitting in: those people do not get them.
    declined: (plan.declined ?? []).flatMap((item) => {
      const person = byId.get(item.registrationId);

      return person
        ? [{ count: item.count, name: planName(person), registrationId: item.registrationId, trainer: trainerName(item.trainerId), trainerId: item.trainerId }]
        : [];
    }),
    wanted: people.reduce((sum, person) => sum + person.lessons.reduce((total, lesson) => total + lesson.count, 0), 0),
  };
}

// The same order for the web and the apps (the timetable depends on it a bit).
export function planPeople<T extends Pick<CampRegistration, "cancelledAt" | "firstName" | "isClub" | "lastName">>(registrations: T[]) {
  return registrations
    .filter((registration) => !registration.cancelledAt)
    .sort(
      (left, right) =>
        Number(right.isClub ?? false) - Number(left.isClub ?? false) ||
        left.lastName.localeCompare(right.lastName, "cs") ||
        left.firstName.localeCompare(right.firstName, "cs"),
    );
}

// One trainer's lessons the way the visiting trainer's schedule is written
// (see public-schedule.ts).
export function planText(plan: Pick<CampPlan, "lessons">, people: PlanPerson[], trainerId: string) {
  const byId = new Map(people.map((person) => [person.id, person]));
  const lessons = plan.lessons.filter((lesson) => lesson.trainerId === trainerId && byId.has(lesson.registrationId)).sort(inOrder);

  return [...new Set(lessons.map((lesson) => lesson.date))]
    .map((date) =>
      [
        `${Number(date.slice(8))}.${Number(date.slice(5, 7))}.${date.slice(0, 4)}`,
        ...lessons
          .filter((lesson) => lesson.date === date)
          .map((lesson) => `${lesson.start}–${lesson.end} – ${planName(byId.get(lesson.registrationId) as PlanPerson)}`),
      ].join("\n"),
    )
    .join("\n\n");
}

// A plan from the editor; null when it is not one.
export function parsePlan(camp: PlanCamp, value: unknown): CampPlan | null {
  const data = value as Partial<CampPlan> | null;
  const input = data?.settings as Partial<PlanSettings> | undefined;

  if (!data || !input || !Array.isArray(data.lessons) || !Array.isArray(data.blocked)) {
    return null;
  }

  const base = emptyPlan(camp).settings;
  const time = (key: "arrivalAfternoon" | "arrivalEvening" | "departureAfternoon" | "departureEvening" | "departureMorning") =>
    isPlanTime(input[key]) ? input[key] : base[key];
  const whole = (number: unknown, min: number, max: number, otherwise: number) =>
    typeof number === "number" && Number.isInteger(number) && number >= min && number <= max ? number : otherwise;
  const dates = new Set(camp.days.map((day) => day.date));
  const ids = new Set(camp.trainers.map((trainer) => trainer.id));
  const breaks = Array.isArray(input.breaks) ? input.breaks : [];
  const isAt = (item: Partial<PlanBlock> | null) =>
    Boolean(item && dates.has(item.date ?? "") && ids.has(item.trainerId ?? "") && isPlanTime(item.start));

  return {
    blocked: data.blocked
      .filter(isAt)
      .slice(0, maxPlanLessons)
      .map(({ date, start, trainerId }) => ({ date, start, trainerId })),
    declined: (Array.isArray(data.declined) ? data.declined : [])
      .filter(
        (item) =>
          item &&
          Number.isInteger(item.registrationId) &&
          ids.has(item.trainerId ?? "") &&
          Number.isInteger(item.count) &&
          item.count > 0 &&
          item.count <= 100,
      )
      .slice(0, maxPlanLessons)
      .map(({ count, registrationId, trainerId }) => ({ count, registrationId, trainerId })),
    isPublished: data.isPublished === true,
    lessons: data.lessons
      .filter((lesson) => isAt(lesson) && isPlanTime(lesson.end) && Number.isInteger(lesson.registrationId))
      .slice(0, maxPlanLessons)
      .map(({ date, end, isLocked, registrationId, start, trainerId }) => ({
        date,
        end,
        isLocked: isLocked === true,
        registrationId,
        start,
        trainerId,
      })),
    settings: {
      arrivalAfternoon: time("arrivalAfternoon"),
      arrivalEvening: time("arrivalEvening"),
      breaks: breaks
        // Only the days the camp still has; a block left without any goes.
        .map((pause) =>
          pause && pause.date !== "" && Array.isArray(pause.dates)
            ? withDays({ ...pause, date: "?" }, pause.dates.some((date) => dates.has(date)) ? pause.dates.filter((date) => dates.has(date)) : ["?"])
            : pause,
        )
        .filter(
          (pause) =>
            pause &&
            (pause.date === "" || dates.has(pause.date)) &&
            (pause.trainerId === "" || ids.has(pause.trainerId)) &&
            isPlanTime(pause.from) &&
            isPlanTime(pause.to) &&
            pause.from < pause.to,
        )
        .slice(0, maxPlanBreaks)
        .map(({ date, dates: more, from, teaching, title, to, trainerId }) => ({
          date,
          ...(date !== "" && Array.isArray(more) && more.length > 1 ? { dates: more } : {}),
          from,
          ...(trainerId === "" && Array.isArray(teaching) && teaching.some((id) => ids.has(id))
            ? { teaching: [...new Set(teaching.filter((id) => ids.has(id)))] }
            : {}),
          title: typeof title === "string" ? title.trim().slice(0, 40) : "",
          to,
          trainerId,
        })),
      clubFirst: input.clubFirst !== false,
      extraHalls: (Array.isArray(input.extraHalls) ? input.extraHalls : [])
        .filter(
          (hall) =>
            hall &&
            dates.has(hall.date) &&
            isPlanTime(hall.from) &&
            isPlanTime(hall.to) &&
            hall.from < hall.to &&
            Array.isArray(hall.trainerIds),
        )
        .slice(0, maxPlanBreaks)
        .map(({ date, from, to, trainerIds }) => ({
          date,
          from,
          to,
          trainerIds: [...new Set(trainerIds.filter((id) => ids.has(id)))],
        })),
      departureAfternoon: time("departureAfternoon"),
      departureEvening: time("departureEvening"),
      departureMorning: time("departureMorning"),
      inPairs: input.inPairs !== false,
      lessonMinutes: whole(input.lessonMinutes, 15, 180, base.lessonMinutes),
      maxInRow: whole(input.maxInRow, 1, 10, base.maxInRow),
      maxPerDay: whole(input.maxPerDay, 0, 20, base.maxPerDay),
      windows: Object.fromEntries(
        [...dates].map((date) => {
          const text = input.windows?.[date];

          return [date, typeof text === "string" ? text.slice(0, 200) : base.windows[date] ?? ""];
        }),
      ),
    },
  };
}
