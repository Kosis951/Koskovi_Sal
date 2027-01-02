// Announcements in Info, shared by the server and the pages.

import type { MyCamp } from "@/lib/camps";

export const announcementKinds = [
  { href: "/info", label: "Oznámení", value: "info" },
  { href: "/rozpis", label: "Rozpis", value: "schedule" },
  { href: "/lekce", label: "Lekce", value: "lessons" },
  { href: "/", label: "Sál", value: "hall" },
  { href: "/soustredeni", label: "Soustředění", value: "camp" },
] as const;

export type AnnouncementKind = (typeof announcementKinds)[number]["value"];
// "members": only signed-in people; "club": only the club's members (the
// "TK Koškovi" label) and those who write the announcements.
export type AnnouncementAudience = "all" | "club" | "members";

export function audienceOf(value: unknown): AnnouncementAudience {
  return value === "members" || value === "club" ? value : "all";
}

export type Announcement = {
  audience: AnnouncementAudience;
  body: string;
  createdAt: string;
  id: string;
  kind: AnnouncementKind;
  // A button under it that opens a web page.
  link?: AnnouncementLink;
  pinned: boolean;
  // A vote under it ("Přijdu / Nepřijdu", "Ano / Ne"…).
  poll?: AnnouncementPoll;
  title: string;
  // With the kind "lessons": whose lessons it opens (none: the trainers).
  trainer?: AnnouncementTrainer;
  updatedAt?: string;
};

// The account and the name to show, as in GET /api/lessons.
export type AnnouncementTrainer = { name: string; trainer: string };

export type AnnouncementLink = { label: string; url: string };

export type AnnouncementPoll = {
  // No more answers (closed by those who write the announcements).
  closed?: boolean;
  // How many chose each option.
  counts: number[];
  // Interest in lessons (a visiting trainer): one says how many lessons they
  // want, up to this. The options are then "1 lekce" … (index + 1 lessons), so
  // an app that does not know this shows a plain vote.
  lessons?: number;
  // With `lessons`: the days the trainer comes, and when the viewer said they
  // can (empty: any time).
  days?: string[];
  myTimes?: string[];
  // All the lessons wanted together (with `lessons`).
  totalLessons?: number;
  // The viewer's own answer (index into options), if any.
  mine: number | null;
  options: string[];
  // With `lessons`, a couple of partners has one answer together: how many
  // people are interested (a couple is two; `counts` has it once)…
  people?: number;
  // …and the name of the viewer's partner, whom the answer counts for too.
  partner?: string;
  // Who answered what: only for those who write the announcements.
  voters?: Array<{ choice: number; name: string; times?: string[] }>;
};

export const maxPollOptions = 6;
export const maxPollLessons = 10;
export const defaultPollLessons = 4;

// What the announcement's vote is: own options, or interest in lessons.
// `days`: the days the trainer comes (date keys), so that people can say when
// they can.
export type PollSpec = string[] | { days?: string[]; lessons: number };

// Parts of a day somebody can come in: "2027-01-15:am" (until noon), ":pm".
export const dayParts = [
  { label: "dopoledne", value: "am" },
  { label: "odpoledne", value: "pm" },
] as const;
export const maxPollDays = 14;

const isDate = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`));

// What is sent as the times one can come: only those of the poll's days, in
// order; none or all of them mean any time.
export function parsePollTimes(value: unknown, days: string[]) {
  const all = days.flatMap((day) => dayParts.map((part) => `${day}:${part.value}`));
  const times = Array.isArray(value) ? all.filter((time) => value.includes(time)) : [];

  return times.length === all.length ? [] : times;
}

const timesDay = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", timeZone: "UTC", weekday: "short" });

// "pá 15. 1. dopoledne, so 16. 1."
export function timesText(times: string[]) {
  return [...new Set(times.map((time) => time.slice(0, 10)))]
    .map((day) => {
      const parts = dayParts.filter((part) => times.includes(`${day}:${part.value}`));

      return `${timesDay.format(new Date(`${day}T12:00:00Z`))}${parts.length === 1 ? ` ${parts[0].label}` : ""}`;
    })
    .join(", ");
}

// "1 lekce", "2 lekce", "5 lekcí"
export function lessonsText(count: number) {
  return `${count} ${count === 1 ? "lekce" : count < 5 ? "lekce" : "lekcí"}`;
}

export function lessonOptions(max: number) {
  return Array.from({ length: max }, (_, index) => lessonsText(index + 1));
}
export const maxPollOptionLength = 40;
export const pollPresets = [
  ["Přijdu", "Nepřijdu"],
  ["Ano", "Ne"],
  ["Přijdu", "Možná", "Nepřijdu"],
];

// The options as sent: trimmed, without empty ones and repeats, or
// { lessons: max }. A string says what is wrong; null: no vote.
export function parsePollOptions(value: unknown): PollSpec | null | string {
  if (value === null || value === false || (Array.isArray(value) && value.length === 0)) {
    return null;
  }

  if (value && typeof value === "object" && !Array.isArray(value)) {
    const lessons = Number((value as { lessons?: unknown }).lessons);

    if (!Number.isInteger(lessons) || lessons < 1 || lessons > maxPollLessons) {
      return `Počet lekcí může být 1 až ${maxPollLessons}.`;
    }

    const days = (value as { days?: unknown }).days;

    if (days === undefined || days === null || (Array.isArray(days) && days.length === 0)) {
      return { lessons };
    }

    if (!Array.isArray(days) || !days.every(isDate) || new Set(days).size > maxPollDays) {
      return `Vyber dny, kdy trenér učí, nejvýš ${maxPollDays}.`;
    }

    return { days: [...new Set(days)].sort(), lessons };
  }

  if (!Array.isArray(value)) {
    return "Neplatné hlasování.";
  }

  const options = [
    ...new Set(
      value
        .filter((option): option is string => typeof option === "string")
        .map((option) => option.replace(/\s+/g, " ").trim())
        .filter(Boolean),
    ),
  ];

  if (options.length < 2) {
    return "Hlasování potřebuje aspoň dvě různé možnosti.";
  }

  if (options.length > maxPollOptions) {
    return `Hlasování může mít nejvýš ${maxPollOptions} možností.`;
  }

  if (options.some((option) => option.length > maxPollOptionLength)) {
    return `Možnost může mít nejvýš ${maxPollOptionLength} znaků.`;
  }

  return options;
}

// A camp, a seminar… that is coming.
export type PlannedItem = {
  campId?: string;
  from: string;
  isWarning: boolean;
  // "Přihlášky jsou spuštěné", "Seminář"…
  label: string;
  // Where it leads ("/soustredeni/<id>" to register, "/soustredeni/<id>/rozpis"
  // to the published timetable), if anywhere.
  link: string | null;
  title: string;
  to: string;
};

export type InfoOverview = {
  announcements: Announcement[];
  // Camps to register for now.
  // Full: the accommodation is taken (every day).
  camps: Array<{ from: string; id: string; isFull: boolean; title: string; to: string }>;
  canEdit: boolean;
  // The person's own registrations for camps, and those they have hidden.
  hiddenMine: MyCamp[];
  mine: MyCamp[];
  // Everything that is coming, by date (`camps` and `upcoming` together; those
  // two are for the apps that do not know this).
  planned: PlannedItem[];
  // The visiting trainer's published schedule (until its last day).
  // `signup`: there is one people can sign up for.
  schedule: { from: string; signup?: boolean; title: string; to: string } | null;
  // Whose lessons an announcement can open; only for those who write them.
  trainers?: AnnouncementTrainer[];
  // Today in the hall besides the regular trainings.
  today: Array<{ end: string; kind: "block" | "cancelled"; start: string; title: string }>;
  // Camps and seminars in the next weeks.
  upcoming: Array<{ eventType: string; from: string; title: string; to: string }>;
};

export const maxLinkLength = 1000;
export const maxLinkLabelLength = 40;
export const defaultLinkLabel = "Otevřít odkaz";

// The link as sent; null: none, a string says what is wrong with it. Without
// "https://" it is added; other schemes, names before "@" and bare words are
// not web addresses.
export function parseAnnouncementLink(value: unknown): AnnouncementLink | null | string {
  const input = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const typed = typeof input.url === "string" ? input.url.trim() : "";
  const label = typeof input.label === "string" ? input.label.replace(/\s+/g, " ").trim() : "";

  if (!typed) {
    return null;
  }

  if (label.length > maxLinkLabelLength) {
    return `Text tlačítka může mít nejvýš ${maxLinkLabelLength} znaků.`;
  }

  const address = /^https?:\/\//i.test(typed) ? typed : `https://${typed}`;
  const url = URL.canParse(address) ? new URL(address) : null;

  if (!url || url.username || url.password || !/\.[a-z0-9-]{2,}$/i.test(url.hostname)) {
    return "Odkaz není platná webová adresa, třeba https://tkkoskovi.cz.";
  }

  return url.href.length > maxLinkLength
    ? `Odkaz může mít nejvýš ${maxLinkLength} znaků.`
    : { label: label || defaultLinkLabel, url: url.href };
}

// The link as the last line of the text, for apps that do not know the button
// (web addresses in the text open there).
export function linkAsText(link: AnnouncementLink) {
  return `${link.label}: ${link.url}`;
}

export const maxAnnouncementTitleLength = 80;
export const maxAnnouncementBodyLength = 2000;

export function announcementHref({ kind, trainer }: Pick<Announcement, "kind" | "trainer">) {
  const href = announcementKinds.find((item) => item.value === kind)?.href ?? "/info";

  return kind === "lessons" && trainer ? `${href}/${encodeURIComponent(trainer.trainer)}` : href;
}
