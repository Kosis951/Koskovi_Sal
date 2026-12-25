import { createNameLookup, normalizeUsername, readStoredAdminUsersSync } from "@/lib/auth";
import type { CampRegistration } from "@/lib/camps";
import { matchByName, rowOwners } from "@/lib/my-lessons";
import { getPartnerMap } from "@/lib/partners-db";

const words = (name: string) =>
  name
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter(Boolean);

// "Jan Novák", "Novák Jan" and "Jan Karel Novák"; a surname alone is not enough.
export function isSamePerson(left: string, right: string) {
  const [short, long] = [words(left), words(right)].sort((one, other) => one.length - other.length);

  return short.length > 1 && short.every((word) => long.includes(word));
}

// The registrations with the account's name, whoever sent them (the organizer
// may have registered everybody): the first name and surname or the name in
// the schedule from the profile, and the same of the linked partner.
export function registrationsByName(
  registrations: Array<Pick<CampRegistration, "firstName" | "id" | "isCouple" | "lastName" | "partnerName">>,
  username: string,
) {
  const users = readStoredAdminUsersSync();
  const partners = getPartnerMap();
  const names = createNameLookup(users);
  const own = [username, partners.get(normalizeUsername(username)) ?? []].flat().map(normalizeUsername);
  const isOwn = (found: Set<string>) => [...found].some((name) => own.includes(normalizeUsername(name)));

  return registrations
    .filter((registration) => {
      const people = [`${registration.firstName} ${registration.lastName}`, registration.isCouple ? registration.partnerName : ""].filter(
        (name) => name.trim(),
      );

      return (
        people.some(
          (person) =>
            own.some((name) => isSamePerson(person, names.fullName(name))) ||
            // Only the surname was written.
            (words(person).length === 1 && isOwn(matchByName(person, users))),
        ) || isOwn(rowOwners(people.join(" / "), users, partners))
      );
    })
    .map((registration) => registration.id);
}
