import { randomBytes } from "node:crypto";
import { createNameLookup, getPermissions, normalizeUsername, readStoredAdminUsersSync } from "@/lib/auth";
import { createRegistrationLookup, hasSurname, isSamePerson } from "@/lib/camp-names-db";
import { planName } from "@/lib/camp-plan";
import { sortedDays, type Camp, type CampRegistration } from "@/lib/camps";
import { campTodayKey, getCamp, getCamps, getRegistrations } from "@/lib/camps-db";
import { getChildren } from "@/lib/children-db";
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

// Whose registrations are whose, with the guests and the parents' children
// among the accounts: they are found the same way, and nobody of the same
// surname gets their lessons.
export function registrationsAtCamp(registrations: CampRegistration[], guests: CampGuest[]) {
  const users = readStoredAdminUsersSync();
  const partners = new Map(getPartnerMap());
  const children = getChildren();
  const names = createNameLookup(users);
  const accounts = users.filter((user) => !user.deleted).map(({ username }) => ({ name: names.fullName(username), username }));
  const person = (username: string, name: string) => {
    const words = name.split(" ");

    return { firstName: words.slice(0, -1).join(" ") || undefined, lastName: words.at(-1), username };
  };
  // A child with an account of their own is that account.
  const childAccount = (name: string) => {
    const own = accounts.filter((account) => isSamePerson(account.name, name));

    return own.length === 1 ? own[0].username : normalizeUsername(`dite:${name}`);
  };
  const lookup = (childNames: string[]) =>
    createRegistrationLookup(
      registrations,
      [
        ...users,
        ...[...new Set(childNames)]
          .map((name) => person(childAccount(name), name))
          .filter(({ username }) => !accounts.some((account) => account.username === username)),
      ],
      partners,
    );

  for (const guest of guests) {
    users.push(...guest.names.map((name, index) => person(accountOf(guest, index), name)));

    if (guest.names.length > 1) {
      partners.set(accountOf(guest, 0), accountOf(guest, 1));
      partners.set(accountOf(guest, 1), accountOf(guest, 0));
    }
  }

  // Children who are there under their whole name, so no namesake gets their
  // lessons; the others do not stand in anybody's way.
  const find = lookup(
    [...children.values()]
      .flat()
      .filter((name) =>
        registrations.some(
          ({ firstName, lastName, partnerName }) => isSamePerson(`${firstName} ${lastName}`, name) || isSamePerson(partnerName, name),
        ),
      ),
  );
  // Only by their own parent's spelling: the other one may write "Anetka".
  const ofChildren = (username: string) => {
    const own = children.get(normalizeUsername(username)) ?? [];
    const findChild = own.length > 0 ? lookup(own) : () => [];

    return own.flatMap((name) => findChild(childAccount(name)));
  };
  const ofAccount = (username: string) => [...new Set([...find(username), ...ofChildren(username)])];

  // Who of them also dances with somebody else at the camp does not have those
  // lessons here, once the couple itself is registered.
  function ofGuest(guest: CampGuest) {
    const own = find(accountOf(guest));
    const found = registrations.filter(({ id }) => own.includes(id));
    const dancers = ({ firstName, isCouple, lastName, partnerName }: CampRegistration) =>
      isCouple && partnerName.trim() ? `${firstName} ${lastName} ${partnerName}` : "";
    const together = found.filter((item) => guest.names.every((name) => hasSurname(dancers(item), name)));

    return (guest.names.length > 1 && together.length > 0 ? found.filter((item) => together.includes(item) || !dancers(item)) : found).map(
      ({ id }) => id,
    );
  }

  return { ofAccount, ofChildren, ofGuest };
}

// What the parent's children have at the camps that are not over yet, so the
// administrator sees that the names fit; a camp nobody registered for is not
// there.
export function childrenAtCamps(username: string) {
  const today = campTodayKey();

  return getCamps().flatMap((camp) => {
    const registrations =
      (sortedDays(camp).at(-1)?.date ?? "") >= today ? getRegistrations(camp.id).filter((registration) => !registration.cancelledAt) : [];
    const ids = registrationsAtCamp(registrations, getCampGuests(camp.id)).ofChildren(username);

    return registrations.length > 0 ? [{ names: registrations.filter(({ id }) => ids.includes(id)).map(planName), title: camp.title }] : [];
  });
}

// Who sees the lessons of each registration as their own (the same as in
// getTimetable), for those who manage the camps.
export function withViewers(campId: string, registrations: CampRegistration[]): CampRegistration[] {
  const active = registrations.filter((registration) => !registration.cancelledAt);
  const guests = getCampGuests(campId);
  const { ofAccount, ofChildren, ofGuest } = registrationsAtCamp(active, guests);
  const users = readStoredAdminUsersSync().filter((user) => !user.deleted);
  const names = createNameLookup(users);
  const viewers = [
    ...users.map(({ permissions, role, username }) => ({
      children: ofChildren(username),
      ids: ofAccount(username),
      name: names.fullName(username),
      // The organizer registers other people too.
      sender: can.manageCamps({ permissions: permissions ?? getPermissions(username, users), role }) ? null : normalizeUsername(username),
    })),
    ...guests.map((guest) => ({ children: [], ids: ofGuest(guest), name: `${guest.names.join(" a ")} (odkaz)`, sender: null })),
  ];

  return registrations.map((registration) => ({
    ...registration,
    seenBy: viewers
      .filter(
        ({ ids, sender }) =>
          ids.includes(registration.id) ||
          (sender !== null && !registration.cancelledAt && registration.username !== undefined && normalizeUsername(registration.username) === sender),
      )
      .map(({ children, name }) => (children.includes(registration.id) ? `${name} (rodič)` : name)),
  }));
}
