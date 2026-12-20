import { normalizeUsername } from "@/lib/auth";
import {
  getCompetitionMe,
  getFollowing,
  getWeekendCompetitions,
  weekendWindow,
  type CompetitionResultRow,
  type WeekendCategory,
  type WeekendCompetitions,
  type WeekendEvent,
} from "@/lib/csts";

// Made-up competitions for trying the screens out: the accounts in
// CSTS_DEMO_USERS (comma separated; "kosis" when not set, "" for nobody, "*"
// for everybody) see
// these instead of the real ČSTS data. Every name is invented and every event
// title starts with "Ukázka".
function demoUsers() {
  return (process.env.CSTS_DEMO_USERS ?? "kosis")
    .split(",")
    .map((name) => normalizeUsername(name.trim()))
    .filter(Boolean);
}

export function getCompetitionsFor(username: string | null | undefined): WeekendCompetitions {
  const users = demoUsers();
  return users.includes("*") || (username && users.includes(normalizeUsername(username)))
    ? demoCompetitions(username)
    : getWeekendCompetitions(username);
}

function addDays(dateKey: string, days: number) {
  const date = new Date(`${dateKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const clubs = ["TK Atlas Praha", "TS Rytmus Brno", "DC Plzeň", "TK Orion Ostrava", "TS Swing Olomouc", "TK Kometa Zlín"];
const others = [
  "Filip Beneš & Klára Říhová",
  "Ondřej Kovář & Eliška Pokorná",
  "Vojtěch Marek & Natálie Krejčí",
  "Lukáš Veselý & Barbora Kolářová",
  "Daniel Pospíšil & Adéla Sýkorová",
  "Martin Hájek & Kristýna Němcová",
  "David Fiala & Veronika Urbanová",
  "Jan Doležal & Simona Kučerová",
  "Michal Vacek & Tereza Bartošová",
  "Roman Kříž & Monika Jelínková",
  "Pavel Zeman & Lenka Holubová",
  "Jiří Musil & Petra Šťastná",
  "Tomáš Blažek & Iveta Moravcová",
  "Radek Šimek & Hana Štěpánková",
];

// The final (and semi-final…) of a category, ours at `ourRank`.
function results(ours: string, ourRank: number, total: number, finalists = 6): CompetitionResultRow[] {
  return Array.from({ length: total }, (_, index) => {
    const rank = index + 1;
    const isOurs = rank === ourRank;
    const lastRound = rank <= finalists ? "Finále" : rank <= 12 ? "Semifinále" : "1. kolo";
    const sharedTo = rank > 12 ? Math.min(total, 15) : rank;

    return {
      club: isOurs ? "TK KOŠKOVI Liberec" : clubs[index % clubs.length],
      final: rank <= finalists,
      id: 900_000 + total * 100 + rank,
      lastRound,
      names: isOurs ? ours : others[index % others.length],
      ours: isOurs,
      points: null,
      rank: rank > 12 ? `13.–${sharedTo}.` : `${rank}.`,
      rounds: rank <= finalists ? ["1. kolo", "Semifinále", "Finále"] : rank <= 12 ? ["1. kolo", "Semifinále"] : ["1. kolo"],
      startNumber: 100 + rank,
    };
  });
}

function category(
  id: number,
  label: string,
  date: string,
  status: WeekendCategory["status"],
  entries: WeekendCategory["entries"],
  rows: CompetitionResultRow[] | null,
  checkInEnd: string,
): WeekendCategory {
  return {
    checkInEnd,
    completedAt: status === "done" ? `${date}T13:30:00.000Z` : null,
    date,
    entries,
    id,
    label,
    link: "https://www.csts.cz/dancesport/vysledky_soutezi",
    results: rows,
    status,
    total: rows?.length ?? 12,
  };
}

export function demoCompetitions(username?: string | null): WeekendCompetitions {
  const following = getFollowing(username);
  const me = getCompetitionMe(username);
  // Linked to ČSTS, the account is shown as the first made-up couple.
  const own = me ? [1] : [];
  const followed = (event: Omit<WeekendEvent, "following" | "mine">): WeekendEvent => ({
    ...event,
    following: (following.get(event.id) ?? own).filter((id) => event.couples.some((couple) => couple.id === id)),
    mine: event.couples.some((couple) => own.includes(couple.id)),
  });
  const { from, to } = weekendWindow();
  const saturday = addDays(from, 1);
  const sunday = to;
  const novak = "Adam Novák & Tereza Dvořáková";
  const svoboda = "Jakub Svoboda & Klára Malá";
  const kral = "Matěj Král & Ema Benešová";
  const horak = "Petr Horák & Lucie Šimková";
  const cerny = "Tomáš Černý & Anna Veselá";

  const hradec: Omit<WeekendEvent, "following" | "mine"> = {
    categories: [
      category(9101, "Dospělí C LAT", saturday, "done", [
        { excused: false, id: 1, names: novak, summary: "Finále · 2. místo", tone: "medal" },
      ], results(novak, 2, 18), "10:30"),
      category(9102, "Mládež D STT", saturday, "done", [
        { excused: false, id: 2, names: svoboda, summary: "Semifinále · 8. místo", tone: "advanced" },
      ], results(svoboda, 8, 16), "11:45"),
      category(9103, "Dospělí D STT", saturday, "done", [
        { excused: false, id: 4, names: horak, summary: "1. kolo · 13.–15. místo", tone: "out" },
      ], results(horak, 14, 15), "13:00"),
      category(9104, "Junioři-2 C LAT", saturday, "running", [
        { excused: false, id: 3, names: kral, summary: "Probíhá", tone: "waiting" },
      ], null, "15:30"),
    ],
    city: "Hradec Králové",
    couples: [
      { categories: ["Dospělí C LAT"], id: 1, names: novak },
      { categories: ["Dospělí D STT"], id: 4, names: horak },
      { categories: ["Mládež D STT"], id: 2, names: svoboda },
      { categories: ["Junioři-2 C LAT"], id: 3, names: kral },
    ],
    dateFrom: saturday,
    dateTo: saturday,
    deadline: null,
    id: 9001,
    link: "https://www.csts.cz/dancesport/vysledky_soutezi",
    title: "Ukázka – Vánoční pohár",
  };

  const ostrava: Omit<WeekendEvent, "following" | "mine"> = {
    categories: [
      category(9201, "Junioři-1 D STT", sunday, "upcoming", [
        { excused: false, id: 5, names: cerny, summary: "Prezence do 9:30", tone: "waiting" },
      ], null, "09:30"),
    ],
    city: "Ostrava",
    couples: [{ categories: ["Junioři-1 D STT"], id: 5, names: cerny }],
    dateFrom: sunday,
    dateTo: sunday,
    deadline: null,
    id: 9002,
    link: "https://www.csts.cz/dancesport/kalendar_akci",
    title: "Ukázka – Zimní cena",
  };

  const deadline = (date: string) => `${addDays(date, -4)}T21:59:59+01:00`;
  const brnoDate = addDays(saturday, 21);
  const prahaDate = addDays(sunday, 28);
  const upcoming = (id: number, title: string, city: string, date: string, couples: WeekendEvent["couples"]) => followed({
    categories: couples.flatMap((couple, index) =>
      couple.categories.map((label, offset) =>
        category(id * 10 + index * 3 + offset, label, date, "upcoming", [
          { excused: false, id: couple.id, names: couple.names, summary: "Přihlášeni", tone: "waiting" },
        ], null, "10:00"),
      ),
    ),
    city,
    couples,
    dateFrom: date,
    dateTo: date,
    deadline: deadline(date),
    id,
    link: "https://www.csts.cz/dancesport/kalendar_akci",
    title,
  });

  return {
    canFollow: Boolean(username),
    events: [followed(hradec), followed(ostrava)],
    judging: me
      ? [
          {
            city: "Praha",
            date: prahaDate,
            id: 9004,
            link: "https://www.csts.cz/dancesport/kalendar_akci",
            roles: ["Porotce"],
            title: "Ukázka – Zimní taneční liga",
          },
        ]
      : [],
    me,
    from,
    to,
    upcoming: [
      upcoming(9003, "Ukázka – Novoroční pohár", "Brno", brnoDate, [
        { categories: ["Dospělí C STT", "Dospělí C LAT"], id: 1, names: novak },
        { categories: ["Mládež D STT"], id: 2, names: svoboda },
        { categories: ["Junioři-2 C LAT"], id: 3, names: kral },
      ]),
      upcoming(9004, "Ukázka – Zimní taneční liga", "Praha", prahaDate, [
        { categories: ["Dospělí D STT", "Dospělí D LAT"], id: 4, names: horak },
        { categories: ["Junioři-1 D STT"], id: 5, names: cerny },
        { categories: ["Junioři-1 Sólo LAT"], id: 6, names: "Sára Novotná" },
      ]),
    ],
    updatedAt: new Date().toISOString(),
  };
}
