import { randomUUID } from "node:crypto";
import {
  announcementKinds,
  audienceOf,
  defaultLinkLabel,
  maxAnnouncementBodyLength,
  maxAnnouncementTitleLength,
  lessonOptions,
  linkAsText,
  parseAnnouncementLink,
  parsePollOptions,
  parsePollTimes,
  type Announcement,
  type AnnouncementLink,
  type PollSpec,
  type AnnouncementAudience,
  type AnnouncementKind,
  type InfoOverview,
  type PlannedItem,
} from "@/lib/announcements";
import { getBookings, isScheduleBookingId } from "@/lib/bookings-db";
import { createNameLookup, isClubMember, normalizeUsername, type AdminAccess } from "@/lib/auth";
import { getTimetables } from "@/lib/camp-plan-db";
import { sortedDays } from "@/lib/camps";
import { campViewer, getActiveCamps, getFreePlaces, getMyCamps, getPlannedCamps } from "@/lib/camps-db";
import { getDb } from "@/lib/db";
import { findTrainer, getTrainerList } from "@/lib/lessons-db";
import { getPartnerMap } from "@/lib/partners-db";
import { can } from "@/lib/permissions";
import { addDaysToKey } from "@/lib/public-schedule";
import { getPublishedSchedules, scheduleRange } from "@/lib/public-schedule-db";
import { hallEventLabels, isClubEvent, isHallEventType } from "@/lib/schedule";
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
  link_label: string | null;
  link_url: string | null;
  pinned: number;
  poll: string | null;
  poll_closed_at: string | null;
  title: string;
  trainer: string | null;
  updated_at: string | null;
};

export type AnnouncementInput = {
  audience: AnnouncementAudience;
  body: string;
  kind: AnnouncementKind;
  // null: none; undefined (an app that does not know links yet): the stored
  // one stays when editing.
  link?: AnnouncementLink | null;
  pinned: boolean;
  // The vote's options or { lessons: max }; null: none; undefined (an app
  // that does not know votes yet): the stored one stays when editing.
  poll?: PollSpec | null;
  title: string;
  // The trainer's account; undefined as with `link`.
  trainer?: string | null;
};

// Who looks: their own answer, and whether they see who voted what.
export type PollViewer = { canSeeVoters: boolean; username: string | null };

// Own options, or "1 lekce" … for interest in lessons (`lessons`: the most).
function pollOptions(row: Row): { days?: string[]; lessons?: number; options: string[] } | null {
  try {
    const spec = row.poll ? (JSON.parse(row.poll) as unknown) : null;

    if (spec && typeof spec === "object" && !Array.isArray(spec)) {
      const lessons = Number((spec as { lessons?: unknown }).lessons);
      const days = (spec as { days?: string[] }).days;
      return Number.isInteger(lessons) && lessons > 0
        ? { ...(days?.length && { days }), lessons, options: lessonOptions(lessons) }
        : null;
    }

    return Array.isArray(spec) && spec.every((option) => typeof option === "string") ? { options: spec } : null;
  } catch {
    return null;
  }
}

function optionCount(spec: PollSpec | null | undefined) {
  return !spec ? 0 : Array.isArray(spec) ? spec.length : spec.lessons;
}

function fromRow(row: Row, viewer?: PollViewer): Announcement {
  const spec = pollOptions(row);

  return {
    audience: audienceOf(row.audience),
    body: row.body,
    createdAt: row.created_at,
    id: row.id,
    kind: announcementKinds.find((item) => item.value === row.kind)?.value ?? "info",
    ...(row.link_url && { link: { label: row.link_label ?? defaultLinkLabel, url: row.link_url } }),
    pinned: row.pinned === 1,
    ...(spec && {
      poll: { ...pollOf(row.id, spec.options, viewer, spec.lessons, spec.days), ...(row.poll_closed_at && { closed: true }) },
    }),
    title: row.title,
    // The name to show is added for the viewer (getInfoOverview).
    ...(row.trainer && { trainer: { name: row.trainer, trainer: row.trainer } }),
    updatedAt: row.updated_at ?? undefined,
  };
}

type Vote = { choice: number; times: string | null; username: string };

const timesOf = (vote: Pick<Vote, "times">, days: string[]) =>
  parsePollTimes(vote.times ? (JSON.parse(vote.times) as unknown) : null, days);

// Interest in lessons is the couple's: of two partners' answers (each gave
// their own before they became partners) the later one counts.
function coupleVotes(votes: Vote[], partners: Map<string, string>) {
  const latest = new Map<string, Vote>();

  for (const vote of votes) {
    const partner = partners.get(vote.username);
    const key = partner ? [vote.username, normalizeUsername(partner)].sort().join("|") : vote.username;
    latest.delete(key);
    latest.set(key, vote);
  }

  return [...latest.values()];
}

function pollOf(id: string, options: string[], viewer?: PollViewer, lessons?: number, days: string[] = []) {
  const stored = getDb()
    .prepare("SELECT username, choice, times FROM announcement_votes WHERE announcement_id = ? ORDER BY voted_at")
    .all(id) as Vote[];
  const partners = lessons ? getPartnerMap() : new Map<string, string>();
  const votes = lessons ? coupleVotes(stored, partners) : stored;
  const own = viewer?.username ? normalizeUsername(viewer.username) : null;
  const partner = own ? partners.get(own) : undefined;
  const mine = votes.find((vote) => vote.username === own || (partner && vote.username === normalizeUsername(partner)));
  const names = viewer?.canSeeVoters || partner ? createNameLookup() : null;

  const counts = options.map((_, index) => votes.filter((vote) => vote.choice === index).length);

  return {
    counts,
    ...(lessons && {
      lessons,
      ...(days.length > 0 && { days, myTimes: mine ? timesOf(mine, days) : [] }),
      ...(partner && { partner: names?.fullName(partner) }),
      people: votes.reduce((sum, vote) => sum + (partners.has(vote.username) ? 2 : 1), 0),
      totalLessons: counts.reduce((sum, count, index) => sum + count * (index + 1), 0),
    }),
    mine: mine?.choice ?? null,
    options,
    ...(viewer?.canSeeVoters &&
      names && {
        voters: votes
          .filter((vote) => vote.choice < options.length)
          .map((vote) => ({
            choice: vote.choice,
            name: [vote.username, partners.get(vote.username)]
              .filter((username) => username !== undefined)
              .map((username) => names.fullName(username))
              .join(" a "),
            ...(days.length > 0 && { times: timesOf(vote, days) }),
          })),
      }),
  };
}

// Interest in lessons under an announcement: who (a couple together, whoever
// answered first is first) and how many lessons.
export type LessonInterest = { id: string; people: Array<{ lessons: number; names: string[]; times: string[] }>; title: string };

// All of them somebody answered, the newest first; also the closed ones.
export function getLessonInterests(): LessonInterest[] {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM announcements WHERE poll IS NOT NULL ORDER BY created_at DESC").all() as Row[];
  const partners = getPartnerMap();
  const names = createNameLookup();

  return rows.flatMap((row) => {
    const spec = pollOptions(row);
    const most = spec?.lessons;

    if (!most) {
      return [];
    }

    const votes = db
      .prepare("SELECT username, choice, times FROM announcement_votes WHERE announcement_id = ? ORDER BY voted_at")
      .all(row.id) as Vote[];
    const people = coupleVotes(votes, partners)
      .filter((vote) => vote.choice < most)
      .map((vote) => ({
        lessons: vote.choice + 1,
        names: [vote.username, partners.get(vote.username)].flatMap((username) => (username ? [names.fullName(username)] : [])),
        times: timesOf(vote, spec.days ?? []),
      }));

    return people.length > 0 ? [{ id: row.id, people, title: row.title }] : [];
  });
}

// For apps that do not know the link's button: the link ends the text.
export function withLinkInText({ link, ...item }: Announcement): Announcement {
  return link ? { ...item, body: [item.body, linkAsText(link)].filter(Boolean).join("\n\n") } : item;
}

// The sent announcement, checked; a string says what is wrong with it.
// `stored`: the one being changed.
export async function parseAnnouncement(value: unknown, stored?: Announcement | null): Promise<AnnouncementInput | string> {
  const input = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const title = typeof input.title === "string" ? input.title.replace(/\s+/g, " ").trim() : "";
  let body = typeof input.body === "string" ? input.body.replace(/\r\n?/g, "\n").trim() : "";
  let link = input.link === undefined ? undefined : parseAnnouncementLink(input.link);

  if (typeof link === "string") {
    return link;
  }

  // An app that does not know links has it in the text: left there, it stays
  // the button; changed or deleted, the text is as sent.
  if (link === undefined && stored?.link) {
    const text = linkAsText(stored.link);

    if (body === text || body.endsWith(`\n${text}`)) {
      body = body.slice(0, -text.length).trim();
    } else {
      link = null;
    }
  }

  if (!title) {
    return "Vyplň nadpis.";
  }

  if (title.length > maxAnnouncementTitleLength) {
    return `Nadpis může mít nejvýš ${maxAnnouncementTitleLength} znaků.`;
  }

  if (body.length > maxAnnouncementBodyLength) {
    return `Text může mít nejvýš ${maxAnnouncementBodyLength} znaků.`;
  }

  const poll = input.poll === undefined ? undefined : parsePollOptions(input.poll);

  if (typeof poll === "string") {
    return poll;
  }

  // An app that does not know the days yet leaves them as they are.
  if (poll && !Array.isArray(poll) && !("days" in (input.poll as object)) && stored?.poll?.days) {
    poll.days = stored.poll.days;
  }

  const kind = announcementKinds.find((item) => item.value === input.kind)?.value ?? "info";
  let trainer = kind !== "lessons" ? null : input.trainer === undefined ? undefined : input.trainer || null;

  if (trainer) {
    trainer = typeof trainer === "string" ? await findTrainer(trainer) : null;

    if (!trainer) {
      return "Vybraný trenér už nemá kalendář lekcí. Vyber jiného.";
    }
  }

  return {
    audience: audienceOf(input.audience),
    body,
    kind,
    link,
    pinned: input.pinned === true,
    poll,
    title,
    trainer: trainer as string | null | undefined,
  };
}

export function readAnnouncement(id: string, viewer?: PollViewer) {
  const row = getDb().prepare("SELECT * FROM announcements WHERE id = ?").get(id) as Row | undefined;

  return row ? fromRow(row, viewer) : null;
}

// Whether this person may read it (and so vote).
export function canSeeAnnouncement(announcement: Announcement, viewer: { isClub: boolean; isSignedIn: boolean }) {
  return (
    announcement.audience === "all" ||
    (announcement.audience === "members" ? viewer.isSignedIn : viewer.isClub)
  );
}

// Pinned first, then the newest; what the viewer may read.
export function getAnnouncements(viewer: { isClub: boolean; isSignedIn: boolean } & Partial<PollViewer>) {
  const pollViewer = { canSeeVoters: viewer.canSeeVoters ?? false, username: viewer.username ?? null };

  return (
    getDb()
      .prepare("SELECT * FROM announcements ORDER BY pinned DESC, created_at DESC LIMIT ?")
      .all(maxListed * 2) as Row[]
  )
    .map((row) => fromRow(row, pollViewer))
    .filter((item) => canSeeAnnouncement(item, viewer))
    .slice(0, maxListed);
}

export function addAnnouncement(input: AnnouncementInput, actor: string): Announcement {
  const id = randomUUID();

  getDb()
    .prepare(
      `INSERT INTO announcements (id, title, body, kind, audience, pinned, poll, link_url, link_label, trainer, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      input.title,
      input.body,
      input.kind,
      input.audience,
      input.pinned ? 1 : 0,
      input.poll ? JSON.stringify(input.poll) : null,
      input.link?.url ?? null,
      input.link?.label ?? null,
      input.trainer ?? null,
      actor,
      new Date().toISOString(),
    );

  return readAnnouncement(id)!;
}

export function updateAnnouncement(id: string, input: AnnouncementInput) {
  const db = getDb();

  db.transaction(() => {
    db.prepare(
      "UPDATE announcements SET title = ?, body = ?, kind = ?, audience = ?, pinned = ?, updated_at = ? WHERE id = ?",
    ).run(input.title, input.body, input.kind, input.audience, input.pinned ? 1 : 0, new Date().toISOString(), id);

    if (input.trainer !== undefined) {
      db.prepare("UPDATE announcements SET trainer = ? WHERE id = ?").run(input.trainer, id);
    }

    if (input.link !== undefined) {
      db.prepare("UPDATE announcements SET link_url = ?, link_label = ? WHERE id = ?").run(
        input.link?.url ?? null,
        input.link?.label ?? null,
        id,
      );
    }

    if (input.poll !== undefined) {
      db.prepare("UPDATE announcements SET poll = ? WHERE id = ?").run(input.poll ? JSON.stringify(input.poll) : null, id);

      // A vote taken away and later added again starts open.
      if (!input.poll) {
        db.prepare("UPDATE announcements SET poll_closed_at = NULL WHERE id = ?").run(id);
      }

      // Answers stay with options that stayed in place (a fixed typo keeps
      // the votes); the rest are gone.
      db.prepare("DELETE FROM announcement_votes WHERE announcement_id = ? AND choice >= ?").run(id, optionCount(input.poll));
    }
  })();

  return readAnnouncement(id);
}

// One's answer (index of the option), or null to take it back. False when
// the announcement has no such option. Interest in lessons is shared by a
// couple: either of them changes it or takes it back for both. `times`: when
// they can come; undefined (only the number changed) keeps what they said.
export function voteAnnouncement(id: string, username: string, choice: number | null, times?: unknown) {
  const announcement = readAnnouncement(id);

  if (!announcement?.poll || (choice !== null && (choice < 0 || choice >= announcement.poll.options.length))) {
    return false;
  }

  const key = normalizeUsername(username);
  const partner = announcement.poll.lessons ? getPartnerMap().get(key) : undefined;
  const db = getDb();
  const days = announcement.poll.days ?? [];
  const before = readAnnouncement(id, { canSeeVoters: false, username })?.poll?.myTimes ?? [];
  const chosen = times === undefined ? before : parsePollTimes(times, days);

  db.transaction(() => {
    for (const name of partner ? [key, normalizeUsername(partner)] : [key]) {
      db.prepare("DELETE FROM announcement_votes WHERE announcement_id = ? AND username = ?").run(id, name);
    }

    if (choice !== null) {
      db.prepare(
        "INSERT INTO announcement_votes (announcement_id, username, choice, times, voted_at) VALUES (?, ?, ?, ?, ?)",
      ).run(id, key, choice, chosen.length > 0 ? JSON.stringify(chosen) : null, new Date().toISOString());
    }
  })();

  return true;
}

// Stops taking answers (they stay), or takes them again. False: no such vote.
export function setPollClosed(id: string, closed: boolean) {
  return (
    getDb()
      .prepare("UPDATE announcements SET poll_closed_at = ? WHERE id = ? AND poll IS NOT NULL")
      .run(closed ? new Date().toISOString() : null, id).changes > 0
  );
}

export function deleteAnnouncement(id: string) {
  return getDb().prepare("DELETE FROM announcements WHERE id = ?").run(id).changes > 0;
}

// Everything Info shows: what goes on today, the visiting trainer, what is
// coming and the announcements.
export async function getInfoOverview(access: AdminAccess | null): Promise<InfoOverview> {
  const todayKey = pragueDate.format(new Date());
  // People here only for a camp get the camps, nothing about the club.
  const seesNews = can.seeNews(access);
  const upcoming = seesNews ? await upcomingEvents(todayKey) : [];
  const canEdit = can.editNews(access);
  // Whose lessons the viewer may open: trainers' names are not shown without
  // signing in, a trainer has only their own. Who writes them needs all.
  const trainers = canEdit ? await getTrainerList() : access ? await getTrainerList(access) : [];

  return {
    announcements: seesNews
      ? getAnnouncements({
          canSeeVoters: canEdit,
          isClub: access !== null && (isClubMember(access.username) || canEdit),
          isSignedIn: access !== null,
          username: access?.username ?? null,
        }).map((item) => ({
          ...item,
          trainer: item.trainer && trainers.find(({ trainer }) => trainer === item.trainer?.trainer),
        }))
      : [],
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
    canEdit,
    ...(canEdit && { trainers }),
    schedule: seesNews ? scheduleNow(todayKey) : null,
    today: seesNews ? await getTodayItems(todayKey) : [],
    hiddenMine: access ? getMyCamps(access.username, true) : [],
    mine: access ? getMyCamps(access.username) : [],
    planned: plannedItems(access, upcoming),
    upcoming,
  };
}

// Everything that is coming, for that person.
export async function getPlanned(access: AdminAccess | null) {
  return plannedItems(access, can.seeNews(access) ? await upcomingEvents(pragueDate.format(new Date())) : []);
}

function plannedItems(access: AdminAccess | null, upcoming: InfoOverview["upcoming"]): PlannedItem[] {
  const mine = new Set(
    (access ? getMyCamps(access.username) : []).filter((item) => !item.cancelledAt).map((item) => item.campId),
  );
  const timetables = new Set(getTimetables().map((item) => item.id));
  const camps = getPlannedCamps(campViewer(access)).map((camp): PlannedItem => {
    const days = sortedDays(camp);
    const free = Object.values(getFreePlaces(camp));
    const isFull = free.length > 0 && free.every((left) => left <= 0);
    const isMine = mine.has(camp.id);
    // Who can still register gets there first; the timetable is in Info too.
    const isTimetable = timetables.has(camp.id) && (isMine || !camp.isActive);

    return {
      campId: camp.id,
      from: days[0].date,
      isWarning: camp.isActive && isFull && !isMine,
      label: isTimetable
        ? "Rozpis lekcí je zveřejněný"
        : isMine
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
      link: isTimetable ? `/soustredeni/${camp.id}/rozpis` : camp.isActive ? `/soustredeni/${camp.id}` : null,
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
        label: isHallEventType(event.eventType) ? hallEventLabels[event.eventType] : "Akce",
        link: null,
        title: event.title,
        to: event.to,
      })),
  ].sort((left, right) => left.from.localeCompare(right.from));
}

// The published schedules still to come, as one line (titles together).
function scheduleNow(todayKey: string): InfoOverview["schedule"] {
  const ahead = getPublishedSchedules()
    .map((schedule) => ({
      range: scheduleRange(schedule, todayKey),
      signup: schedule.signup,
      title: schedule.title || "Externí trenér",
    }))
    .filter((item) => item.range.to && item.range.to >= todayKey);

  if (ahead.length === 0) {
    return null;
  }

  return {
    from: ahead.map((item) => item.range.from).sort()[0],
    signup: ahead.some((item) => item.signup),
    title: [...new Set(ahead.map((item) => item.title))].join(" · "),
    to: ahead.map((item) => item.range.to).sort().at(-1) as string,
  };
}

// Club events (and older camps and seminars), the days of one event together.
async function upcomingEvents(todayKey: string): Promise<InfoOverview["upcoming"]> {
  const until = addDaysToKey(todayKey, upcomingDays);
  const events = (await getBookings())
    .filter(
      (booking) =>
        isClubEvent(booking.eventType) &&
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
