import { randomUUID } from "node:crypto";
import {
  announcementKinds,
  audienceOf,
  maxAnnouncementBodyLength,
  maxAnnouncementTitleLength,
  type Announcement,
  type AnnouncementAudience,
  type AnnouncementKind,
  type InfoOverview,
  type PlannedItem,
} from "@/lib/announcements";
import { getBookings, isScheduleBookingId } from "@/lib/bookings-db";
import { isClubMember, type AdminAccess } from "@/lib/auth";
import { sortedDays } from "@/lib/camps";
import { campViewer, getActiveCamps, getFreePlaces, getMyCamps, getPlannedCamps } from "@/lib/camps-db";
import { getDb } from "@/lib/db";
import { can } from "@/lib/permissions";
import { addDaysToKey } from "@/lib/public-schedule";
import { getPublishedSchedules, scheduleRange } from "@/lib/public-schedule-db";
import { getTodayItems } from "@/lib/push-notifications";

const maxListed = 50;
const upcomingDays = 90;
const pragueDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" });

type Row = {
  audience: string;
  body: string;
  created_at: string;
  id: string;
  kind: string;
  pinned: number;
  title: string;
  updated_at: string | null;
};

export type AnnouncementInput = {
  audience: AnnouncementAudience;
  body: string;
  kind: AnnouncementKind;
  pinned: boolean;
  title: string;
};

function fromRow(row: Row): Announcement {
  return {
    audience: audienceOf(row.audience),
    body: row.body,
    createdAt: row.created_at,
    id: row.id,
    kind: announcementKinds.find((item) => item.value === row.kind)?.value ?? "info",
    pinned: row.pinned === 1,
    title: row.title,
    updatedAt: row.updated_at ?? undefined,
  };
}

// The sent announcement, checked; a string says what is wrong with it.
export function parseAnnouncement(value: unknown): AnnouncementInput | string {
  const input = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const title = typeof input.title === "string" ? input.title.replace(/\s+/g, " ").trim() : "";
  const body = typeof input.body === "string" ? input.body.replace(/\r\n?/g, "\n").trim() : "";

  if (!title) {
    return "Vyplň nadpis.";
  }

  if (title.length > maxAnnouncementTitleLength) {
    return `Nadpis může mít nejvýš ${maxAnnouncementTitleLength} znaků.`;
  }

  if (body.length > maxAnnouncementBodyLength) {
    return `Text může mít nejvýš ${maxAnnouncementBodyLength} znaků.`;
  }

  return {
    audience: audienceOf(input.audience),
    body,
    kind: announcementKinds.find((item) => item.value === input.kind)?.value ?? "info",
    pinned: input.pinned === true,
    title,
  };
}

export function readAnnouncement(id: string) {
  const row = getDb().prepare("SELECT * FROM announcements WHERE id = ?").get(id) as Row | undefined;

  return row ? fromRow(row) : null;
}

// Pinned first, then the newest; what the viewer may read.
export function getAnnouncements(viewer: { isClub: boolean; isSignedIn: boolean }) {
  return (
    getDb()
      .prepare("SELECT * FROM announcements ORDER BY pinned DESC, created_at DESC LIMIT ?")
      .all(maxListed * 2) as Row[]
  )
    .map(fromRow)
    .filter((item) => item.audience === "all" || (item.audience === "members" ? viewer.isSignedIn : viewer.isClub))
    .slice(0, maxListed);
}

export function addAnnouncement(input: AnnouncementInput, actor: string): Announcement {
  const id = randomUUID();

  getDb()
    .prepare(
      `INSERT INTO announcements (id, title, body, kind, audience, pinned, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, input.title, input.body, input.kind, input.audience, input.pinned ? 1 : 0, actor, new Date().toISOString());

  return readAnnouncement(id)!;
}

export function updateAnnouncement(id: string, input: AnnouncementInput) {
  getDb()
    .prepare(
      "UPDATE announcements SET title = ?, body = ?, kind = ?, audience = ?, pinned = ?, updated_at = ? WHERE id = ?",
    )
    .run(input.title, input.body, input.kind, input.audience, input.pinned ? 1 : 0, new Date().toISOString(), id);

  return readAnnouncement(id);
}

export function deleteAnnouncement(id: string) {
  return getDb().prepare("DELETE FROM announcements WHERE id = ?").run(id).changes > 0;
}

// Everything Info shows: what goes on today, the visiting trainer, what is
// coming and the announcements.
export async function getInfoOverview(access: AdminAccess | null): Promise<InfoOverview> {
  const todayKey = pragueDate.format(new Date());
  const upcoming = await upcomingEvents(todayKey);

  return {
    announcements: getAnnouncements({
      isClub: access !== null && (isClubMember(access.username) || can.editNews(access)),
      isSignedIn: access !== null,
    }),
    camps: getActiveCamps(campViewer(access)).map((camp) => {
      const days = sortedDays(camp);
      const free = Object.values(getFreePlaces(camp));

      return {
        from: days[0].date,
        id: camp.id,
        isFull: free.length > 0 && free.every((left) => left <= 0),
        title: camp.title,
        to: days[days.length - 1].date,
      };
    }),
    canEdit: can.editNews(access),
    schedule: scheduleNow(todayKey),
    today: await getTodayItems(todayKey),
    mine: access ? getMyCamps(access.username) : [],
    planned: plannedItems(access, upcoming),
    upcoming,
  };
}

// Everything that is coming, for that person.
export async function getPlanned(access: AdminAccess | null) {
  return plannedItems(access, await upcomingEvents(pragueDate.format(new Date())));
}

function plannedItems(access: AdminAccess | null, upcoming: InfoOverview["upcoming"]): PlannedItem[] {
  const mine = new Set(
    (access ? getMyCamps(access.username) : []).filter((item) => !item.cancelledAt).map((item) => item.campId),
  );
  const camps = getPlannedCamps(campViewer(access)).map((camp): PlannedItem => {
    const days = sortedDays(camp);
    const free = Object.values(getFreePlaces(camp));
    const isFull = free.length > 0 && free.every((left) => left <= 0);
    const isMine = mine.has(camp.id);

    return {
      campId: camp.id,
      from: days[0].date,
      isWarning: camp.isActive && isFull && !isMine,
      label: isMine
        ? "Máš odeslanou přihlášku"
        : camp.isActive
          ? isFull
            ? camp.ownAccommodation === "never"
              ? "Obsazeno"
              : "Ubytování je obsazené, možnost vlastního ubytování"
            : "Přihlášky jsou spuštěné"
          : camp.isOpen
            ? "Přihlášky skončily"
            : "Přihlášky teď nejsou spuštěné",
      link: camp.isActive ? `/soustredeni/${camp.id}` : null,
      title: camp.title,
      to: days[days.length - 1].date,
    };
  });
  const isSame = (left: string, right: string) => left.trim().toLowerCase() === right.trim().toLowerCase();

  return [
    ...camps,
    ...upcoming
      // A camp that is in the hall calendar too is there once.
      .filter(
        (event) =>
          !camps.some((camp) => isSame(camp.title, event.title) && camp.from <= event.to && event.from <= camp.to),
      )
      .map((event) => ({
        from: event.from,
        isWarning: false,
        label: event.eventType === "seminar" ? "Seminář" : "Soustředění",
        link: null,
        title: event.title,
        to: event.to,
      })),
  ].sort((left, right) => left.from.localeCompare(right.from));
}

// The published schedules still to come, as one line (titles together).
function scheduleNow(todayKey: string): InfoOverview["schedule"] {
  const ahead = getPublishedSchedules()
    .map((schedule) => ({ range: scheduleRange(schedule, todayKey), title: schedule.title || "Externí trenér" }))
    .filter((item) => item.range.to && item.range.to >= todayKey);

  if (ahead.length === 0) {
    return null;
  }

  return {
    from: ahead.map((item) => item.range.from).sort()[0],
    title: [...new Set(ahead.map((item) => item.title))].join(" · "),
    to: ahead.map((item) => item.range.to).sort().at(-1) as string,
  };
}

// Camps and seminars, the days of one event together.
async function upcomingEvents(todayKey: string): Promise<InfoOverview["upcoming"]> {
  const until = addDaysToKey(todayKey, upcomingDays);
  const events = (await getBookings())
    .filter(
      (booking) =>
        (booking.eventType === "soustredeni" || booking.eventType === "seminar") &&
        // The visiting trainer's seminars belong to the schedule.
        !isScheduleBookingId(booking.id) &&
        booking.date > todayKey &&
        booking.date <= until,
    )
    .sort((left, right) => left.date.localeCompare(right.date));
  const groups: InfoOverview["upcoming"] = [];

  for (const booking of events) {
    const last = groups.findLast(
      (group) => group.title === booking.title && group.eventType === booking.eventType,
    );

    if (last && booking.date <= addDaysToKey(last.to, 1)) {
      last.to = booking.date;
    } else {
      groups.push({ eventType: booking.eventType!, from: booking.date, title: booking.title, to: booking.date });
    }
  }

  return groups.slice(0, 6);
}
