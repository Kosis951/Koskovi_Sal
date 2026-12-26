import { createNameLookup, normalizeUsername, readStoredAdminUsersSync } from "@/lib/auth";
import type { CampRegistration } from "@/lib/camps";
import { getPartnerMap } from "@/lib/partners-db";
import { rowBelongsTo } from "@/lib/public-schedule";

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

// "Klaerová" and "Klareová", "Anelt" and "Annelt": two letters swapped, or one
// of them twice.
function isTypo(left: string[], right: string[]) {
  const [one, other] = [left.join(" "), right.join(" ")];
  const single = (text: string) => text.replace(/(.)\1/gu, "$1");

  return (
    one.length > 3 &&
    one !== other &&
    (single(one) === single(other) ||
      (one.length === other.length &&
        [...one].some((letter, index) => index > 0 && one.slice(0, index - 1) + letter + one[index - 1] + one.slice(index + 1) === other)))
  );
}

type Registration = Pick<CampRegistration, "firstName" | "id" | "isCouple" | "lastName" | "partnerName">;

// Whose registrations are whose, whoever sent them (the organizer may have
// registered everybody): by the surname, among people of the same surname by
// the first letter of the first name; and by the name in the schedule from the
// profile. Answers with the registrations of an account and of its linked
// partner.
export function createRegistrationLookup(registrations: Registration[], users = readStoredAdminUsersSync(), partners = getPartnerMap()) {
  const names = createNameLookup(users);
  const accounts = users
    .filter((user) => !user.deleted)
    .map((user) => {
      const key = normalizeUsername(user.username);
      const name = names.fullName(user.username);
      const all = words(name);
      const person = personOf(name, user.lastName);
      const schedule = user.scheduleName?.trim() ?? "";

      return {
        ...person,
        key,
        partner: partners.get(key),
        // A login name alone is no surname.
        hasSurname: Boolean(user.lastName?.trim()) || all.length > 1,
        // Only the surname there says nothing more than the account.
        schedule: words(schedule).join(" ") === person.surname.join(" ") ? "" : schedule,
      };
    });
  const rows = registrations.map((registration) => ({
    id: registration.id,
    people: [
      personOf(`${registration.firstName} ${registration.lastName}`, registration.lastName),
      ...(registration.isCouple && registration.partnerName.trim() ? [personOf(registration.partnerName)] : []),
    ],
  }));
  const registered = rows.flatMap(({ people }) => people);
  const exact = new Map(registered.map((person) => [person, accounts.filter(({ text }) => isSamePerson(person.text, text))]));
  const exactly = (person: Person) => exact.get(person) ?? [];
  const taken = new Set(registered.flatMap(exactly).map(({ key }) => key));
  const only = (found: typeof accounts) => (found.length === 1 ? found : []);
  const sure = (found: typeof accounts) => found.map(({ key }) => ({ isGuess: false, key }));

  // The account of one person of the registration, `other` is the one they
  // dance with. Nobody's rather than a guess between two people. isGuess: the
  // first name is another one, only the surname fits.
  function accountsOf(person: Person, other?: Person) {
    if (exactly(person).length > 0) {
      return sure(exactly(person));
    }

    const spelled = accounts.filter(({ hasSurname, surname }) => hasSurname && hasAll(person.surname, surname));
    const isMisspelled = spelled.length === 0;
    const namesakes = isMisspelled ? accounts.filter(({ hasSurname, surname }) => hasSurname && isTypo(person.surname, surname)) : spelled;
    // Linked with that very partner: the first name may be written anyhow.
    const couple = namesakes.filter(({ partner }) =>
      accounts.some(({ key, surname }) => partner && key === normalizeUsername(partner) && hasAll(other?.surname ?? [], surname)),
    );

    if (couple.length > 0) {
      return sure(only(couple));
    }

    // Only the surname was written: among namesakes, not the one who dances
    // with somebody else, nor the one who is there under the whole name.
    if (person.first.length === 0) {
      const single = namesakes.length > 1 && other ? namesakes.filter(({ partner }) => !partner) : namesakes;

      return sure(only(single.length > 1 ? single.filter(({ key }) => !taken.has(key)) : single));
    }

    const near = namesakes.filter(({ first }) => isNear(person.first, first));

    if (near.length === 1 || isMisspelled) {
      return sure(only(near));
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
    ).map(({ first, key }) => ({ isGuess: !isInitial(person.first, first), key }));
  }

  const owned = rows.flatMap(({ id, people }) => {
    const row = people.map(({ text }) => text.trim()).join(" / ");

    return [
      ...people.flatMap((person, index) => accountsOf(person, people[1 - index])),
      ...sure(accounts.filter(({ schedule }) => schedule !== "" && rowBelongsTo(row, schedule))),
    ].map((owner) => ({ ...owner, id }));
  });

  return (username: string) => {
    const own = [username, partners.get(normalizeUsername(username)) ?? []].flat().map(normalizeUsername);
    const found = owned.filter(({ key }) => own.includes(key));
    // Somebody else of the same surname is not them, once they are found.
    const certain = found.filter(({ isGuess }) => !isGuess);

    return [...new Set((certain.length > 0 ? certain : found).map(({ id }) => id))];
  };
}
