import { randomBytes } from "node:crypto";
import { createNameLookup, getPermissions, normalizeUsername, readStoredAdminUsersSync } from "@/lib/auth";
import { createRegistrationLookup, hasSurname } from "@/lib/camp-names-db";
import { sortedDays, type Camp, type CampRegistration } from "@/lib/camps";
import { campTodayKey, getCamp } from "@/lib/camps-db";
import { getDb } from "@/lib/db";
import { getPartnerMap } from "@/lib/partners-db";
import { can } from "@/lib/permissions";

// Couples without an account (from another club): a secret link shows them
// their lessons at one camp. The day after it ends the access is deleted.

// One or two names, as the organizer wrote them.
export type CampGuest = { names: string[]; token: string };

type GuestRow = { camp_id: string; names: string; token: string };

const guestOf = (row: GuestRow): CampGuest => ({ names: JSON.parse(row.names) as string[], token: row.token });

// Also every hour (instrumentation-node.ts).
export function deletePastGuests() {
  const db = getDb();
  const camps = db.prepare("SELECT DISTINCT camp_id FROM camp_guests").all() as Array<{ camp_id: string }>;

  for (const { camp_id: id } of camps) {
    const camp = getCamp(id);

    if (!camp || (sortedDays(camp).at(-1)?.date ?? "") < campTodayKey()) {
      db.prepare("DELETE FROM camp_guests WHERE camp_id = ?").run(id);
    }
  }
}

export function getCampGuests(campId: string) {
  deletePastGuests();

  return (getDb().prepare("SELECT * FROM camp_guests WHERE camp_id = ? ORDER BY created_at").all(campId) as GuestRow[]).map(guestOf);
}

export function getGuestByLink(token: string) {
  deletePastGuests();

  const row = getDb().prepare("SELECT * FROM camp_guests WHERE token = ?").get(token) as GuestRow | undefined;
  const camp = row ? getCamp(row.camp_id) : null;

  return row && camp ? { camp, guest: guestOf(row) } : null;
}

export function addCampGuest(camp: Camp, names: string[]): CampGuest {
  const guest = { names, token: randomBytes(18).toString("base64url") };

  getDb()
    .prepare("INSERT INTO camp_guests (token, camp_id, names, created_at) VALUES (?, ?, ?, ?)")
    .run(guest.token, camp.id, JSON.stringify(names), new Date().toISOString());

  return guest;
}

export function deleteCampGuest(campId: string, token: string) {
  return getDb().prepare("DELETE FROM camp_guests WHERE camp_id = ? AND token = ?").run(campId, token).changes > 0;
}

const accountOf = ({ token }: CampGuest, index = 0) => normalizeUsername(`host:${token}:${index}`);

// Whose registrations are whose, with the guests among the accounts: a couple
// is found the same way, and nobody of the same surname gets its lessons.
export function registrationsAtCamp(registrations: CampRegistration[], guests: CampGuest[]) {
  const users = readStoredAdminUsersSync();
  const partners = new Map(getPartnerMap());

  for (const guest of guests) {
    guest.names.forEach((name, index) => {
      const words = name.split(" ");

      users.push({
        firstName: words.slice(0, -1).join(" ") || undefined,
        lastName: words.at(-1),
        username: accountOf(guest, index),
      });
    });

    if (guest.names.length > 1) {
      partners.set(accountOf(guest, 0), accountOf(guest, 1));
      partners.set(accountOf(guest, 1), accountOf(guest, 0));
    }
  }

  const ofAccount = createRegistrationLookup(registrations, users, partners);

  // Who of them also dances with somebody else at the camp does not have those
  // lessons here, once the couple itself is registered.
  function ofGuest(guest: CampGuest) {
    const found = registrations.filter(({ id }) => ofAccount(accountOf(guest)).includes(id));
    const dancers = ({ firstName, isCouple, lastName, partnerName }: CampRegistration) =>
      isCouple && partnerName.trim() ? `${firstName} ${lastName} ${partnerName}` : "";
    const together = found.filter((item) => guest.names.every((name) => hasSurname(dancers(item), name)));

    return (guest.names.length > 1 && together.length > 0 ? found.filter((item) => together.includes(item) || !dancers(item)) : found).map(
      ({ id }) => id,
    );
  }

  return { ofAccount, ofGuest };
}

// Who sees the lessons of each registration as their own (the same as in
// getTimetable), for those who manage the camps.
export function withViewers(campId: string, registrations: CampRegistration[]): CampRegistration[] {
  const active = registrations.filter((registration) => !registration.cancelledAt);
  const guests = getCampGuests(campId);
  const { ofAccount, ofGuest } = registrationsAtCamp(active, guests);
  const users = readStoredAdminUsersSync().filter((user) => !user.deleted);
  const names = createNameLookup(users);
  const viewers = [
    ...users.map(({ permissions, role, username }) => ({
      ids: ofAccount(username),
      name: names.fullName(username),
      // The organizer registers other people too.
      sender: can.manageCamps({ permissions: permissions ?? getPermissions(username, users), role }) ? null : normalizeUsername(username),
    })),
    ...guests.map((guest) => ({ ids: ofGuest(guest), name: `${guest.names.join(" a ")} (odkaz)`, sender: null })),
  ];

  return registrations.map((registration) => ({
    ...registration,
    seenBy: viewers
      .filter(
        ({ ids, sender }) =>
          ids.includes(registration.id) ||
          (sender !== null && !registration.cancelledAt && registration.username !== undefined && normalizeUsername(registration.username) === sender),
      )
      .map(({ name }) => name),
  }));
}
