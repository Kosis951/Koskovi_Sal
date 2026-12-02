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
  pinned: boolean;
  title: string;
  updatedAt?: string;
};

// A camp, a seminar… that is coming.
export type PlannedItem = {
  campId?: string;
  from: string;
  isWarning: boolean;
  // "Přihlášky jsou spuštěné", "Seminář"…
  label: string;
  // Where it leads ("/soustredeni/<id>"), if anywhere.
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
  // The person's own registrations for camps.
  mine: MyCamp[];
  // Everything that is coming, by date (`camps` and `upcoming` together; those
  // two are for the apps that do not know this).
  planned: PlannedItem[];
  // The visiting trainer's published schedule (until its last day).
  schedule: { from: string; title: string; to: string } | null;
  // Today in the hall besides the regular trainings.
  today: Array<{ end: string; kind: "block" | "cancelled"; start: string; title: string }>;
  // Camps and seminars in the next weeks.
  upcoming: Array<{ eventType: string; from: string; title: string; to: string }>;
};

export const maxAnnouncementTitleLength = 80;
export const maxAnnouncementBodyLength = 2000;

export function announcementHref(kind: AnnouncementKind) {
  return announcementKinds.find((item) => item.value === kind)?.href ?? "/info";
}
