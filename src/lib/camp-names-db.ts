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

// The last word of the name is among the words of the text.
export const hasSurname = (text: string, name: string) => hasAll(words(text), words(name).slice(-1));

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

type Person = { first: string[]; surname: string[]; text: string };

const personOf = (text: string, surname = ""): Person => {
  const all = words(text);
  const last = surname.trim() ? words(surname) : all.length > 1 ? all.slice(1) : all;

  return { first: all.filter((word) => !last.includes(word)), surname: last, text };
};

const isNear = (left: string[], right: string[]) => left.some((one) => right.some((other) => isSameFirstName(one, other)));
const isInitial = (left: string[], right: string[]) => left.some((one) => right.some((other) => one[0] === other[0]));

// The registrations of the account and of its linked partner, whoever sent
// them (the organizer may have registered everybody): by the surname, among
// people of the same surname by the first letter of the first name; and by the
// name in the schedule from the profile.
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

      // A login name alone is no surname.
      return { ...personOf(name, user.lastName), key, partner: partners.get(key), hasSurname: Boolean(user.lastName?.trim()) || all.length > 1 };
    });
  const rows = registrations.map((registration) => ({
    id: registration.id,
    people: [
      personOf(`${registration.firstName} ${registration.lastName}`, registration.lastName),
      ...(registration.isCouple && registration.partnerName.trim() ? [personOf(registration.partnerName)] : []),
    ],
  }));
  const registered = rows.flatMap(({ people }) => people);
  const exactly = (person: Person) => accounts.filter(({ text }) => isSamePerson(person.text, text));
  const taken = new Set(registered.flatMap(exactly).map(({ key }) => key));

  // The account of one person of the registration, `other` is the one they
  // dance with. Nobody's rather than a guess between two people.
  function accountsOf(person: Person, other?: Person) {
    const exact = exactly(person);

    if (exact.length > 0) {
      return exact;
    }

    const namesakes = accounts.filter(({ hasSurname, surname }) => hasSurname && hasAll(person.surname, surname));
    const only = (found: typeof namesakes) => (found.length === 1 ? found : []);
    // Linked with that very partner: the first name may be written anyhow.
    const couple = namesakes.filter(({ partner }) =>
      accounts.some(({ key, surname }) => partner && key === normalizeUsername(partner) && hasAll(other?.surname ?? [], surname)),
    );

    if (couple.length > 0) {
      return only(couple);
    }

    // Only the surname was written: among namesakes, not the one who dances
    // with somebody else.
    if (person.first.length === 0) {
      return only(namesakes.length > 1 && other ? namesakes.filter(({ partner }) => !partner) : namesakes);
    }

    const near = namesakes.filter(({ first }) => isNear(person.first, first));

    if (near.length === 1) {
      return near;
    }

    // Others of that surname at the camp who have no account of their own.
    const rivals = registered.filter(
      (item) => item.first.length > 0 && hasAll(item.surname, person.surname) && !isSamePerson(item.text, person.text) && exactly(item).length === 0,
    );
    const free = namesakes.filter(({ key }) => !taken.has(key));

    return only(
      namesakes.length > 1 || rivals.length > 0
        ? free.filter(({ first }) => isInitial(person.first, first) && !rivals.some((rival) => isInitial(rival.first, first)))
        : free,
    );
  }

  return rows
    .filter(({ people }) => {
      const isOwn = (key: string) => own.includes(normalizeUsername(key));

      return (
        people.some((person, index) => accountsOf(person, people[1 - index]).some(({ key }) => isOwn(key))) ||
        [...rowOwners(people.map(({ text }) => text.trim()).join(" / "), users, partners)].some(isOwn)
      );
    })
    .map(({ id }) => id);
}
