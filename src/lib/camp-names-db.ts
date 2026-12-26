import { createNameLookup, normalizeUsername, readStoredAdminUsersSync } from "@/lib/auth";
import type { CampRegistration } from "@/lib/camps";
import { rowOwners } from "@/lib/my-lessons";
import { getPartnerMap } from "@/lib/partners-db";

const words = (name: string) =>
  name
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter(Boolean);

const hasAll = (all: string[], some: string[]) => some.length > 0 && some.every((word) => all.includes(word));

// "Jan Novák", "Novák Jan" and "Jan Karel Novák"; a surname alone is not enough.
export function isSamePerson(left: string, right: string) {
  const [short, long] = [words(left), words(right)].sort((one, other) => one.length - other.length);

  return short.length > 1 && hasAll(long, short);
}

// Short forms that do not start like the whole name.
const shortForms = [
  ["honza", "jan"],
  ["jenda", "jan"],
  ["pepa", "josef"],
  ["kuba", "jakub"],
  ["vasek", "vaclav"],
  ["standa", "stanislav"],
  ["jarda", "jaroslav"],
  ["mirek", "miroslav"],
  ["misa", "michal"],
  ["misa", "michaela"],
  ["sasa", "alexandr"],
  ["sasa", "alexandra"],
  ["kaca", "katerina"],
  ["barca", "barbora"],
  ["majda", "magdalena"],
  ["verca", "veronika"],
  ["anicka", "anna"],
];

// "Tobi" and "Tobiáš", "Míra" and "Miroslav", "Terka" and "Tereza".
function isSameFirstName(left: string, right: string) {
  const [short, long] = [left, right].sort((one, other) => one.length - other.length);
  const stem = short.replace(/(ka|[aeiouy])$/, "");

  return (
    (short.length > 2 && long.startsWith(short)) ||
    (stem.length > 2 && long.startsWith(stem)) ||
    shortForms.some((pair) => pair.includes(left) && pair.includes(right))
  );
}

// The registrations with the account's name, whoever sent them (the organizer
// may have registered everybody): the first name and surname or the name in
// the schedule from the profile, and the same of the linked partner.
export function registrationsByName(
  registrations: Array<Pick<CampRegistration, "firstName" | "id" | "isCouple" | "lastName" | "partnerName">>,
  username: string,
  users = readStoredAdminUsersSync(),
  partners = getPartnerMap(),
) {
  const names = createNameLookup(users);
  const own = [username, partners.get(normalizeUsername(username)) ?? []].flat().map(normalizeUsername);
  const accounts = users
    .filter((user) => !user.deleted)
    .map((user) => {
      const key = normalizeUsername(user.username);
      const name = names.fullName(user.username);
      const all = words(name);
      const surname = user.lastName?.trim() ? words(user.lastName) : all.length > 1 ? all.slice(-1) : [];

      return { first: all.filter((word) => !surname.includes(word)), key, name, partner: partners.get(key), surname };
    });
  const surnameOf = new Map(accounts.map(({ key, surname }) => [key, surname]));

  // The account of one person of the registration, `other` is the one they
  // dance with. Never a guess between two people of the same surname.
  function accountsOf(person: string, other: string) {
    const exact = accounts.filter(({ name }) => isSamePerson(person, name));

    if (exact.length > 0) {
      return exact;
    }

    const written = words(person);
    const namesakes = accounts.filter(({ surname }) => hasAll(written, surname));
    const isTheirPartner = (partner: string) => hasAll(words(other), surnameOf.get(normalizeUsername(partner)) ?? []);
    // Linked with that very partner: the first name may be written anyhow.
    const couple = namesakes.filter(({ partner }) => partner && isTheirPartner(partner));

    if (couple.length > 0) {
      return couple.length === 1 ? couple : [];
    }

    const found = namesakes.filter(({ first, surname }) => {
      const firstNames = written.filter((word) => !surname.includes(word));

      // Only the surname was written.
      return firstNames.length === 0 || firstNames.some((name) => first.some((word) => isSameFirstName(name, word)));
    });
    // Among namesakes, not the one who dances with somebody else.
    const free = found.length > 1 && other ? found.filter(({ partner }) => !partner) : found;

    return free.length === 1 ? free : [];
  }

  return registrations
    .filter((registration) => {
      const person = `${registration.firstName} ${registration.lastName}`.trim();
      const partner = registration.isCouple ? registration.partnerName.trim() : "";
      const isOwn = (key: string) => own.includes(normalizeUsername(key));

      return (
        [...accountsOf(person, partner), ...(partner ? accountsOf(partner, person) : [])].some(({ key }) => isOwn(key)) ||
        [...rowOwners([person, partner].filter(Boolean).join(" / "), users, partners)].some(isOwn)
      );
    })
    .map((registration) => registration.id);
}
