import { normalizeUsername } from "@/lib/auth";
import { getSharedEvents, type SharedEvent } from "@/lib/calendar-events-db";
import { createCampReminderLookup } from "@/lib/camp-reminders";
import { sortedDays } from "@/lib/camps";
import { getCamps, getMyCamps } from "@/lib/camps-db";
import { allCompetitions, calendarBase, calendarOwner, calendarToken, icsText, ownCompetitions } from "@/lib/csts";
import { getCalendarLessons } from "@/lib/lessons-db";
import { getPartnerMap } from "@/lib/partners-db";
import { pragueEpoch } from "@/lib/prague-time";
import { addDaysToKey, placeKey, scheduleTrainer } from "@/lib/public-schedule";
import { getPublishedScheduleDays } from "@/lib/public-schedule-db";
import { knownKeys } from "@/lib/schedule-signup";

// What is somebody's own in the calendar: lessons, camps, competitions and the
// events they added. Nothing is copied: lessons come from the schedules when
// asked for, an added event is there once for all who go.
export type PersonalItem = {
  dateFrom: string;
  dateTo: string;
  end: string | null;
  // Added by people (calendar-events-db.ts): can be taken out again.
  eventId: number | null;
  id: string;
  kind: "camp" | "competition" | "event" | "lesson";
  link: string | null;
  // Who goes, or whose lesson it is.
  people: string[];
  place: string;
  start: string | null;
  title: string;
};

// The past that stays in the calendar.
const keptDays = 31;

const pragueDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" });

// What people added from that day on; a competition as ČSTS has it now.
export function sharedEvents(username: string, from: string): SharedEvent[] {
  const events = getSharedEvents(username, from);
  const competitions = events.some((event) => event.source) ? allCompetitions() : null;

  return events.map((event) => {
    const now = event.source ? competitions?.get(Number(event.source.replace("csts:", ""))) : undefined;

    return now ? { ...event, dateFrom: now.dateFrom, dateTo: now.dateTo, link: now.link, place: now.city, title: now.title } : event;
  });
}

export function personalItems(username: string): PersonalItem[] {
  const today = pragueDate.format(new Date());
  const from = addDaysToKey(today, -keptDays);
  const partner = getPartnerMap().get(normalizeUsername(username));
  const items: PersonalItem[] = [];
  const add = (item: Partial<PersonalItem> & Pick<PersonalItem, "dateFrom" | "id" | "kind" | "title">) =>
    items.push({ dateTo: item.dateFrom, end: null, eventId: null, link: null, people: [], place: "", start: null, ...item });

  for (const lesson of getCalendarLessons(username, partner, from)) {
    add({
      dateFrom: lesson.date,
      end: lesson.end,
      id: `lesson-${lesson.id}`,
      kind: "lesson",
      link: `/lekce/${encodeURIComponent(lesson.trainerAccount)}`,
      people: [lesson.who],
      start: lesson.start,
      title: lesson.isGiven ? `Lekce: ${lesson.who}` : `Lekce – ${lesson.trainer}`,
    });
  }

  for (const { days, schedule } of getPublishedScheduleDays(today)) {
    const mine = new Set(knownKeys(username, days));

    for (const day of days) {
      for (const row of day.rows) {
        if (day.dateKey && day.dateKey >= from && row.kind === "lesson" && row.start && row.end && mine.has(placeKey({ date: day.dateKey, start: row.start }))) {
          add({
            dateFrom: day.dateKey,
            end: row.end,
            id: `schedule-${schedule.id}-${day.dateKey}-${row.start}`,
            kind: "lesson",
            link: "/rozpis",
            people: [row.text],
            start: row.start,
            title: `Lekce – ${scheduleTrainer(schedule.title).name}`,
          });
        }
      }
    }
  }

  const camps = getCamps();
  const mine = new Map(getMyCamps(username).filter((camp) => !camp.cancelledAt).map((camp) => [camp.campId, camp]));

  for (const camp of mine.values()) {
    add({ dateFrom: camp.from, dateTo: camp.to, id: `camp-${camp.campId}`, kind: "camp", link: `/soustredeni/${camp.campId}`, title: camp.title });
  }

  // The days with a camp still going on or coming.
  const campDays = new Set(camps.flatMap((camp) => sortedDays(camp).map((day) => day.date)).filter((date) => date >= today));

  for (const date of campDays) {
    for (const item of createCampReminderLookup(date, () => true)?.(username) ?? []) {
      add({
        dateFrom: date,
        end: item.end,
        id: `camp-${item.url.split("/")[2]}-${date}-${item.start}`,
        kind: "camp",
        link: item.url,
        start: item.start,
        title: item.isBlock ? item.title : `Lekce – ${item.title}`,
      });
    }
  }

  const shared = sharedEvents(username, from).filter((event) => event.mine);
  const own = ownCompetitions(username);

  for (const { couples, event } of own.competitions) {
    const added = shared.find((item) => item.source === `csts:${event.id}`);

    add({
      dateFrom: event.dateFrom,
      dateTo: event.dateTo,
      eventId: added?.id ?? null,
      id: `csts-${event.id}`,
      kind: "competition",
      link: event.link,
      people: added?.people ?? couples.map((couple) => couple.names),
      place: event.city,
      title: event.title,
    });
  }

  for (const item of own.judging) {
    add({ dateFrom: item.date, id: `judging-${item.id}`, kind: "competition", link: item.link, place: item.city, title: `${item.roles.join(", ")}: ${item.title}` });
  }

  for (const event of shared) {
    if (event.source && items.some((item) => item.eventId === event.id)) {
      continue;
    }

    add({
      dateFrom: event.dateFrom,
      dateTo: event.dateTo,
      end: event.end,
      eventId: event.id,
      id: `event-${event.id}`,
      kind: event.source ? "competition" : "event",
      link: event.link,
      people: event.people,
      place: event.place,
      start: event.start,
      title: event.title,
    });
  }

  return items.sort((a, b) => a.dateFrom.localeCompare(b.dateFrom) || (a.start ?? "").localeCompare(b.start ?? ""));
}

// The address for a calendar in the phone.
export function personalCalendarUrl(username: string) {
  return `${calendarBase()}/api/kalendar/${calendarToken(username)}.ics`;
}

const utc = (date: string, time: string) =>
  new Date(pragueEpoch(date, time) * 1000).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");

// A line of an iCalendar has at most 75 bytes; the rest goes on the next one.
function fold(line: string) {
  const parts: string[] = [];
  let part = "";
  let bytes = 0;

  for (const character of line) {
    const size = Buffer.byteLength(character);

    if (bytes + size > 73) {
      parts.push(part);
      part = "";
      bytes = 0;
    }

    part += character;
    bytes += size;
  }

  return [...parts, part].join("\r\n ");
}

export function toIcs(items: PersonalItem[], now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//TK Koskovi//Kalendar//CS", "CALSCALE:GREGORIAN", "X-WR-CALNAME:TK Koškovi", "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H"];

  for (const item of items) {
    const url = item.link ? (item.link.startsWith("/") ? `${calendarBase()}${item.link}` : item.link) : null;

    lines.push(
      "BEGIN:VEVENT",
      `UID:${item.id.replace(/[^\w.-]/g, "-")}@sal.tkkoskovi.cz`,
      `DTSTAMP:${stamp}`,
      ...(item.start && item.end
        ? [`DTSTART:${utc(item.dateFrom, item.start)}`, `DTEND:${utc(item.dateTo, item.end)}`]
        : [`DTSTART;VALUE=DATE:${item.dateFrom.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${addDaysToKey(item.dateTo, 1).replace(/-/g, "")}`]),
      `SUMMARY:${icsText(item.title)}`,
      ...(item.place ? [`LOCATION:${icsText(item.place)}`] : []),
      ...(item.people.length > 0 ? [`DESCRIPTION:${icsText(item.people.join("\n"))}`] : []),
      ...(url ? [`URL:${url}`] : []),
      "END:VEVENT",
    );
  }

  return `${[...lines, "END:VCALENDAR"].map(fold).join("\r\n")}\r\n`;
}

// null for an unknown link.
export function personalIcs(token: string) {
  const username = calendarOwner(token);

  return username ? toIcs(personalItems(username)) : null;
}

