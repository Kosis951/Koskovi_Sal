import { getSharedEvents } from "@/lib/calendar-events-db";
import { can } from "@/lib/permissions";
import { getDb } from "@/lib/db";
import { randomBytes } from "node:crypto";
import { getPermissions, normalizeUsername } from "@/lib/auth";
import { type CompetitionActivityPush, readPushState, sendToTopic, sendToUsers, writePushState } from "@/lib/push";
import { getRelayUrl, sendThroughRelay } from "@/lib/push-relay";
import { addEntry, getChosenTrainers, getOwnCouple } from "@/lib/diary-db";
import {
  findLinked,
  findParticipant,
  findParticipants,
  getCoupleCompetitions,
  getInternationalEvents,
  type InternationalEvent,
  watchCouple,
  type WdsfLink,
} from "@/lib/wdsf";

// Results of the ČSTS competitions (Czech DanceSport Federation) of the club's
// couples and soloists, for the current weekend. The data come from the
// federation's public API (what csts.cz itself shows). It answers about one
// request a minute from one address, so a single background job here asks
// it, one request at a time and no more than one per `requestGapMs`, and
// keeps the answers in the database; the apps only read that copy.
//
// Order of work: the weekend's calendar → who of the club is entered in each
// event → the event's categories and which of them have finished (every few
// minutes on the day) → the results of each finished category with somebody
// from the club, which also sends the notification ("results").

const apiBase = "https://www.csts.cz/api/1";
const webBase = "https://www.csts.cz/dancesport";
// "TK KOŠKOVI Liberec"
const clubPattern = /ko[sš]kovi/i;
const requestGapMs = 75_000;
const failureBackoffMs = 10 * 60_000;
const userAgent = "TK-Koskovi-Sal/1.0 (+https://sal.tkkoskovi.cz)";
// Results finished longer ago are not announced (e.g. the first run after a
// deploy on Monday).
const notifyWithinMs = 12 * 60 * 60_000;

// --- What the ČSTS API returns (the parts used here) ---

type RawCalendarEvent = {
  dateFrom: string;
  dateTo: string;
  eventCompetitions?: Array<{ city?: string; id: number; name?: string; registrationDeadline?: string }>;
  id: number;
};

type RawCompetition = {
  age?: string;
  checkInEnd?: string;
  class?: string;
  competitionId: number;
  competitors?: string;
  completedAt?: string | null;
  dances?: string[];
  date: string;
  discipline?: string;
  registered?: number;
};

type RawCompetitionEvent = {
  competitions?: RawCompetition[];
  dateFrom: string;
  dateTo: string;
  eventId: number;
  eventTitle?: string;
  location?: string;
};

type RawRegistration = {
  club?: string;
  competitionId: number;
  competitorId: number;
  // Couples and duos; soloists come in `persons`.
  couplesOrDuos?: Array<{
    idt1?: number;
    idt2?: number;
    name1?: string;
    name2?: string;
    surname1?: string;
    surname2?: string;
  }>;
  persons?: Array<{ idt?: number; name?: string; surname?: string }>;
  // 1 = entered, 0 = excused
  registrationState?: number;
};

type RawResultCompetitor = {
  club?: string;
  competitor?: { name1?: string; name2?: string; surname1?: string; surname2?: string };
  competitorId: number;
  completion?: { lastRound?: string };
  final?: boolean;
  points?: number;
  ranking?: number;
  rankingTo?: number;
  rounds?: Array<{ round?: string }>;
  startNumber?: number;
};

type RawResult = {
  competitors?: RawResultCompetitor[];
  completedAt?: string | null;
  type?: string;
};

// --- What is kept (table csts_cache) ---

type StoredCalendarEvent = {
  city?: string;
  competitionIds: number[];
  dateFrom: string;
  dateTo: string;
  // When entries close (ISO).
  deadline?: string | null;
  id: number;
  title?: string;
};

type StoredCalendar = { events: StoredCalendarEvent[] };

type StoredCategory = {
  checkInEnd: string | null;
  completedAt: string | null;
  date: string;
  id: number;
  label: string;
  registered: number;
};

type StoredEvent = {
  categories: StoredCategory[];
  city: string;
  dateFrom: string;
  dateTo: string;
  id: number;
  title: string;
};

// `idts`: the dancers' ČSTS numbers (newer copies only).
type StoredEntry = { competitionId: number; competitorId: number; excused: boolean; idts?: number[]; names: string };

// Everybody entered, for the couples of other clubs the trainers watch
// (kept apart: only those who added a couple see it).
type StoredStart = StoredEntry & { club: string };

export type CompetitionResultRow = {
  club: string;
  final: boolean;
  id: number;
  lastRound: string;
  names: string;
  ours: boolean;
  points: number | null;
  rank: string;
  rounds: string[];
  startNumber: number | null;
};

type StoredResult = { completedAt: string | null; preliminary: boolean; rows: CompetitionResultRow[] };

// --- What the apps get (GET /api/souteze) ---

// medal: 1st–3rd place; final: in the final; advanced: past the first round;
// out: out in the first round; waiting: not danced yet; excused.
export type CompetitionTone = "medal" | "final" | "advanced" | "out" | "waiting" | "excused";

export type WeekendEntry = {
  excused: boolean;
  id: number;
  names: string;
  // "Finále · 2. místo", "Semifinále · 7.–9. místo", "Prezence do 9:25"
  summary: string;
  tone: CompetitionTone;
};

export type WeekendCategory = {
  checkInEnd: string | null;
  completedAt: string | null;
  date: string;
  entries: WeekendEntry[];
  id: number;
  label: string;
  link: string;
  // Only once it has finished: everybody's placing, the club's marked.
  results: CompetitionResultRow[] | null;
  // finished: danced, the results are on their way
  status: "upcoming" | "running" | "finished" | "done";
  total: number;
};

export type WeekendEvent = {
  categories: WeekendCategory[];
  // The linked account's own couple (or the soloist) is entered.
  mine: boolean;
  // Of `couples`, those the signed-in account follows (notified of).
  following: number[];
  city: string;
  // The club's couples and soloists entered (not excused), each with its
  // categories.
  couples: Array<{ categories: string[]; id: number; names: string }>;
  dateFrom: string;
  dateTo: string;
  // In the club's shared calendar (calendar-events-db.ts): who goes; null:
  // nobody added it yet. Only for the signed-in.
  going?: { eventId: number; mine: boolean; people: string[] } | null;
  // When entries close (ISO), while they are still open.
  deadline: string | null;
  id: number;
  link: string;
  title: string;
};

// Where the linked account is a judge or another official.
export type JudgingEvent = {
  city: string;
  date: string;
  id: number;
  link: string;
  roles: string[];
  title: string;
};

// A competition the linked account's couple could go to (or goes) whose
// entries close soon.
export type ClosingEvent = {
  // Those the couple is entered in, otherwise those of its age and class
  // (empty: its class or age is not known).
  categories: string[];
  city: string;
  dateFrom: string;
  dateTo: string;
  // ISO
  deadline: string;
  entered: boolean;
  id: number;
  link: string;
  title: string;
};

// The account's link to a ČSTS member.
export type CompetitionMe = {
  // The member's couples (and as a soloist), for its couple's page.
  competitorIds: number[];
  // The trainers chosen in the couple's diary (names); null: no couple.
  trainers: string[] | null;
  idt: number;
  name: string | null;
  state: "linked" | "notFound" | "pending";
};

// A couple (or soloist) the account keeps an eye on.
export type FavouriteCouple = {
  // Of another club (its name, "" when not known; "WDSF · GER" for one known
  // only from there); null: the club's couple.
  club: string | null;
  // Negative: a WDSF couple.
  id: number;
  names: string;
  // Their next competition with the club's couples (the next 6 weeks).
  next: { date: string; id: number; title: string } | null;
};

export type WeekendCompetitions = {
  // The account's own calendar of its competitions (to subscribe to).
  calendarUrl: string | null;
  // Signed in, so it may follow couples.
  canFollow: boolean;
  // A trainer: may also look up and watch couples of other clubs.
  canWatch: boolean;
  // Only for an account linked by its IDT, the soonest deadline first.
  closing: ClosingEvent[];
  // Those not entered yet in one line for Info: "Kometa Series do 6. 1."
  closingText: string | null;
  favourites: FavouriteCouple[];
  events: WeekendEvent[];
  // The club's couples at international (WDSF) competitions (wdsf.ts).
  international: InternationalEvent[];
  judging: JudgingEvent[];
  me: CompetitionMe | null;
  from: string;
  to: string;
  // Later competitions (the next weeks) with somebody from the club entered.
  upcoming: WeekendEvent[];
  updatedAt: string | null;
};

// How far ahead the club's entries are looked up.
const upcomingDays = 42;
// How long before the deadline the couple is reminded of it in the app, and
// by a notification.
const closingDays = 7;
const closingPushHours = 48;

// --- The weekend ---

const pragueFormatter = new Intl.DateTimeFormat("en-CA", {
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
  minute: "2-digit",
  month: "2-digit",
  timeZone: "Europe/Prague",
  year: "numeric",
});

function pragueNow(date = new Date()) {
  const parts = Object.fromEntries(pragueFormatter.formatToParts(date).map((part) => [part.type, part.value]));

  return {
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

function addDays(dateKey: string, days: number) {
  const date = new Date(`${dateKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);

  return date.toISOString().slice(0, 10);
}

// Friday to Sunday. On Monday and Tuesday still the weekend just gone (its
// results), from Wednesday the coming one.
export function weekendWindow(date = new Date()) {
  const today = pragueNow(date).dateKey;
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  const toFriday = weekday === 0 ? -2 : weekday === 1 ? -3 : weekday === 2 ? -4 : 5 - weekday;
  const from = addDays(today, toFriday);

  return { from, to: addDays(from, 2) };
}

// --- Cache ---

function readCache<T>(key: string): { data: T; fetchedAt: number } | null {
  const row = getDb().prepare("SELECT data, fetched_at FROM csts_cache WHERE key = ?").get(key) as
    | { data: string; fetched_at: string }
    | undefined;

  if (!row) {
    return null;
  }

  try {
    return { data: JSON.parse(row.data) as T, fetchedAt: Date.parse(row.fetched_at) };
  } catch {
    return null;
  }
}

function writeCache(key: string, data: unknown) {
  getDb()
    .prepare(
      `INSERT INTO csts_cache (key, data, fetched_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET data = excluded.data, fetched_at = excluded.fetched_at`,
    )
    .run(key, JSON.stringify(data), new Date().toISOString());
}

function pruneCache() {
  const cutoff = new Date(Date.now() - 14 * 24 * 60 * 60_000).toISOString();
  getDb().prepare("DELETE FROM csts_cache WHERE fetched_at < ?").run(cutoff);
  // A follow is for one competition, at most a few months ahead.
  getDb()
    .prepare("DELETE FROM csts_follows WHERE created_at < ?")
    .run(new Date(Date.now() - 150 * 24 * 60 * 60_000).toISOString());
}

// --- Following couples (per account and competition) ---

// The couples the account follows, by competition (chosen there by hand; a
// competition not in the map follows the account's own couple). Competitor
// 0 only marks the choice.
export function getFollowing(username: string | null | undefined) {
  const following = new Map<number, number[]>();

  if (!username) {
    return following;
  }

  const rows = getDb()
    .prepare("SELECT event_id, competitor_id FROM csts_follows WHERE username = ?")
    .all(normalizeUsername(username)) as Array<{ competitor_id: number; event_id: number }>;

  for (const row of rows) {
    const ids = following.get(row.event_id) ?? [];
    following.set(row.event_id, row.competitor_id ? [...ids, row.competitor_id] : ids);
  }

  return following;
}

// --- Accounts linked to ČSTS members (by IDT) ---

// Class and points of one couple (or soloist) in one discipline.
export type CoupleRanking = {
  // When it last changed (ISO, newer copies only).
  at?: string;
  class: string;
  competitorId: number;
  discipline: string;
  finals: number;
  // "" for a soloist.
  partner: string;
  partnerIdt?: number;
  points: number;
  series: string;
};

type StoredAthlete = { competitorIds: number[]; found: boolean; idt: number; name: string; ranking?: CoupleRanking[] };
type StoredOfficial = { date: string; idt: number; name: string; role: number };

const officialRoles: Record<number, string> = {
  1: "Porotce",
  2: "Vedoucí soutěže",
  3: "Odborný dozor",
  4: "Sčitatel",
  5: "Moderátor",
  6: "Komisař katalogu figur",
  7: "Hlavní sčitatel",
  8: "Trenér",
};

export function getLinkedIdt(username: string | null | undefined) {
  if (!username) {
    return null;
  }

  const row = getDb().prepare("SELECT idt FROM csts_links WHERE username = ?").get(normalizeUsername(username)) as
    | { idt: number }
    | undefined;

  return row?.idt ?? null;
}

// `idt` null unlinks.
export function setLinkedIdt(username: string, idt: number | null) {
  const key = normalizeUsername(username);

  if (idt === null) {
    getDb().prepare("DELETE FROM csts_links WHERE username = ?").run(key);
    return;
  }

  getDb()
    .prepare(
      "INSERT INTO csts_links (username, idt, linked_at) VALUES (?, ?, ?) ON CONFLICT(username) DO UPDATE SET idt = excluded.idt, linked_at = excluded.linked_at",
    )
    .run(key, idt, new Date().toISOString());
}

function allLinks() {
  return getDb().prepare("SELECT username, idt FROM csts_links").all() as Array<{ idt: number; username: string }>;
}

// A member's points, the newest couple first, those as a soloist last.
function sortedRanking(athlete: StoredAthlete | undefined) {
  return [...(athlete?.ranking ?? [])].sort(
    (a, b) => Number(!a.partner) - Number(!b.partner) || (b.at ?? "").localeCompare(a.at ?? ""),
  );
}

// The points shown for a couple are the couple's own. A soloist who also
// dances in a couple gets the couple's first, the solo ones are marked.
function rankingOf(athlete: StoredAthlete | undefined, competitorId: number) {
  const all = sortedRanking(athlete);
  const own = all.filter((item) => item.competitorId === competitorId);

  if (own.some((item) => item.partner)) {
    return own;
  }

  const coupleId = all.find((item) => item.partner)?.competitorId;

  return all
    .filter((item) => !item.partner || item.competitorId === coupleId)
    .map((item) => (item.partner ? item : { ...item, series: [item.series, "sólo"].filter(Boolean).join(" · ") }));
}

// The couples (and the soloist) of the account's ČSTS member.
export function ownCompetitorIds(username: string | null | undefined) {
  const idt = getLinkedIdt(username);
  const athlete = idt ? readCache<StoredAthlete>(`athlete:${idt}`) : null;
  return new Set(athlete?.data.competitorIds ?? []);
}

export function getCompetitionMe(username: string | null | undefined): CompetitionMe | null {
  const idt = getLinkedIdt(username);

  if (!idt) {
    return null;
  }

  const athlete = readCache<StoredAthlete>(`athlete:${idt}`)?.data;

  const couple = username ? getOwnCouple(username) : null;

  return {
    // The couple first: its page is opened as "my couple".
    competitorIds: [...new Set([...sortedRanking(athlete).map((item) => item.competitorId), ...(athlete?.competitorIds ?? [])])],
    trainers: couple ? getChosenTrainers(couple.key).map((trainer) => trainer.name) : null,
    idt,
    name: athlete?.found ? athlete.name : null,
    state: !athlete ? "pending" : athlete.found ? "linked" : "notFound",
  };
}

async function loadAthlete(key: string, idt: number) {
  const data = await fetchCsts<unknown>(`/athletes/${idt}?calculatePartnership=true`, { allowNotFound: true });

  if (data === null) {
    return;
  }

  type RawPoints = {
    class?: string;
    competitorId?: number;
    discipline?: string;
    domesticFinaleCount?: number;
    foreignFinaleCount?: number;
    partner?: string;
    partnerIdt?: number;
    points?: number;
    series?: string;
    time?: string;
  };
  type RawAthlete = { name?: string; rankingPoints?: RawPoints[] };
  const athlete = data === notFound ? undefined : unwrapList<RawAthlete>(data)[0];
  const points = (athlete?.rankingPoints ?? []).filter((item) => item.competitorId);

  writeCache(key, {
    competitorIds: [...new Set(points.map((item) => item.competitorId ?? 0))].filter(Boolean),
    found: Boolean(athlete),
    idt,
    name: athlete?.name ?? "",
    ranking: points.map((item) => ({
      at: item.time ?? "",
      class: classNames[item.class ?? ""] ?? item.class ?? "",
      competitorId: item.competitorId ?? 0,
      discipline: disciplineNames[item.discipline ?? ""] ?? item.discipline ?? "",
      finals: (item.domesticFinaleCount ?? 0) + (item.foreignFinaleCount ?? 0),
      partner: item.partner ?? "",
      partnerIdt: item.partnerIdt,
      points: item.points ?? 0,
      series: item.series === "DanceForAll" ? "Dance For All" : item.series === "DanceSport" ? "" : (item.series ?? ""),
    })),
  } satisfies StoredAthlete);
}

async function loadOfficials(key: string, eventId: number) {
  const data = await fetchCsts<unknown>(`/events/${eventId}/officials`);

  if (data === null) {
    return;
  }

  type RawOfficial = { date?: string; idt?: number; name?: string; role?: number; surname?: string };
  writeCache(
    key,
    unwrapList<RawOfficial>(data)
      .filter((item) => item.idt)
      .map((item): StoredOfficial => ({
        date: item.date ?? "",
        idt: item.idt ?? 0,
        name: [item.name, item.surname].filter(Boolean).join(" "),
        role: item.role ?? 0,
      })),
  );
}

// The competitions (this weekend and the next weeks) where the account's
// member is an official.
function judgingOf(idt: number | null, calendars: StoredCalendarEvent[], today: string): JudgingEvent[] {
  if (!idt) {
    return [];
  }

  const seen = new Set<number>();
  const judging: JudgingEvent[] = [];

  for (const event of calendars) {
    if (seen.has(event.id) || event.dateTo < today) {
      continue;
    }

    seen.add(event.id);
    const mine = (readCache<StoredOfficial[]>(`officials:${event.id}`)?.data ?? []).filter((item) => item.idt === idt);

    if (mine.length === 0) {
      continue;
    }

    const stored = readCache<StoredEvent>(`event:${event.id}`)?.data;
    judging.push({
      city: stored?.city || event.city || "",
      date: mine.map((item) => item.date).filter(Boolean).sort()[0] ?? event.dateFrom,
      id: event.id,
      link: `${webBase}/kalendar_akci/event/${event.id}`,
      roles: [...new Set(mine.map((item) => officialRoles[item.role] ?? "Funkcionář"))],
      title: stored?.title || event.title || "Soutěž ČSTS",
    });
  }

  return judging.sort((a, b) => a.date.localeCompare(b.date));
}

// Replaces whom the account follows at the competition.
export function setFollowing(username: string, eventId: number, competitorIds: number[]) {
  const db = getDb();
  const key = normalizeUsername(username);
  const now = new Date().toISOString();

  db.transaction(() => {
    db.prepare("DELETE FROM csts_follows WHERE username = ? AND event_id = ?").run(key, eventId);
    const insert = db.prepare(
      "INSERT OR IGNORE INTO csts_follows (username, event_id, competitor_id, created_at) VALUES (?, ?, ?, ?)",
    );

    // Marks the choice, also of nobody (over the account's own couple).
    for (const id of [0, ...competitorIds]) {
      insert.run(key, eventId, id, now);
    }
  })();
}

// Whom each account follows at the competition: chosen there, or else its
// own couple.
function followersOf(eventId: number) {
  const followers = new Map<string, Set<number>>();
  const rows = getDb()
    .prepare("SELECT username, competitor_id FROM csts_follows WHERE event_id = ?")
    .all(eventId) as Array<{ competitor_id: number; username: string }>;

  for (const row of rows) {
    const ids = followers.get(row.username) ?? new Set<number>();
    followers.set(row.username, row.competitor_id ? ids.add(row.competitor_id) : ids);
  }

  for (const username of new Set([...allLinks().map((link) => link.username), ...favouriteUsers()])) {
    if (!followers.has(username)) {
      followers.set(username, defaultFollowed(username));
    }
  }

  return followers;
}

// --- Requests to ČSTS (one at a time, shared by every copy of this module) ---

type JobState = { current?: string; failedAt: Map<string, number>; nextAt: number; running: boolean };

const globalJob = globalThis as typeof globalThis & {
  __cstsJob?: JobState;
  __cstsAsked?: Map<string, number>;
  __cstsWanted?: Map<string, () => Promise<void>>;
};
const job: JobState = (globalJob.__cstsJob ??= { failedAt: new Map(), nextAt: 0, running: false });
// Loaded again before everything else (a couple's page pulled down).
const wanted = (globalJob.__cstsWanted ??= new Map());
// When a search was last asked about: one nobody waits for is dropped.
const askedAt = (globalJob.__cstsAsked ??= new Map());

const notFound = Symbol("notFound");

async function fetchCsts<T>(path: string): Promise<T | null>;
async function fetchCsts<T>(path: string, options: { allowNotFound: true }): Promise<T | typeof notFound | null>;
async function fetchCsts<T>(path: string, { allowNotFound = false } = {}): Promise<T | typeof notFound | null> {
  job.nextAt = Date.now() + requestGapMs;

  const response = await fetch(path.startsWith("https://") ? path : `${apiBase}${path}`, {
    cache: "no-store",
    headers: { Accept: "application/json", "User-Agent": userAgent },
    signal: AbortSignal.timeout(20_000),
  });

  if (response.status === 429) {
    const wait = Number(response.headers.get("retry-after")) || 60;
    job.nextAt = Date.now() + (wait + 5) * 1000;
    console.warn(`[csts] příliš mnoho dotazů, další za ${wait + 5} s`);
    return null;
  }

  if (allowNotFound && (response.status === 404 || response.status === 400)) {
    return notFound;
  }

  if (!response.ok) {
    throw new Error(`ČSTS ${path.split("?")[0]}: HTTP ${response.status}`);
  }

  return (await response.json()) as T;
}

function unwrapList<T>(value: unknown): T[] {
  if (Array.isArray(value)) {
    return value as T[];
  }

  const collection = (value as { collection?: unknown } | null)?.collection;

  return Array.isArray(collection) ? (collection as T[]) : [];
}

// --- Labels ---

const ages: Record<string, string> = {
  Adult: "Dospělí",
  Junior: "Junioři",
  "Junior I": "Junioři-1",
  "Junior II": "Junioři-2",
  Juvenile: "Děti",
  "Juvenile I": "Děti-1",
  "Juvenile II": "Děti-2",
  Senior: "Senioři",
  "Senior I": "Senioři-1",
  "Senior II": "Senioři-2",
  "Senior III": "Senioři-3",
  "Senior IV": "Senioři-4",
  "Senior V": "Senioři-5",
  "Under 21": "Do 21 let",
  "Under 8": "Do 8 let",
  Youth: "Mládež",
};

const disciplines: Record<string, string> = {
  Latin: "LAT",
  "Standard+Latin": "KOMB",
  Standard: "STT",
  TenDances: "10T",
};

const dances: Record<string, string> = {
  Chachacha: "Cha-cha",
  Jive: "Jive",
  PasoDoble: "Paso doble",
  Polka: "Polka",
  Quickstep: "Quickstep",
  Rumba: "Rumba",
  Samba: "Samba",
  Slowfox: "Slowfox",
  Tango: "Tango",
  "Viennese Waltz": "Valčík",
  Waltz: "Waltz",
};

// "Dospělí C LAT", "Junioři-1 D Sólo STT", "Děti Open Samba"
export function categoryLabel(competition: RawCompetition) {
  const age = ages[competition.age ?? ""] ?? competition.age ?? "";
  const className = competition.class && competition.class !== "Unknown" ? competition.class : "";
  const solo = competition.competitors === "SoloDancer" ? "Sólo" : "";
  const discipline =
    competition.discipline === "SingleDance"
      ? (competition.dances ?? []).map((dance) => dances[dance] ?? dance).join(", ")
      : disciplines[competition.discipline ?? ""] ?? competition.discipline ?? "";

  return [age, className, solo, discipline].filter(Boolean).join(" ") || `Soutěž ${competition.competitionId}`;
}

function personName(name?: string, surname?: string) {
  return [name, surname].filter(Boolean).join(" ").trim();
}

// The club's dancers as ČSTS enters them: their international (WDSF)
// competitions are found by the names (wdsf.ts).
function rememberClubDancers(entries: RawRegistration[]) {
  const now = new Date().toISOString();
  const statement = getDb().prepare(
    `INSERT INTO csts_club_dancers (name_key, name, idt, seen_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(name_key) DO UPDATE SET name = excluded.name, idt = COALESCE(excluded.idt, csts_club_dancers.idt), seen_at = excluded.seen_at`,
  );

  for (const entry of entries) {
    const couple = entry.couplesOrDuos?.[0];
    const people = couple
      ? [
          { idt: couple.idt1, name: personName(couple.name1, couple.surname1) },
          { idt: couple.idt2, name: personName(couple.name2, couple.surname2) },
        ]
      : (entry.persons ?? []).map((person) => ({ idt: person.idt, name: personName(person.name, person.surname) }));

    for (const person of people.filter((item) => item.name.includes(" "))) {
      statement.run(dancerKey(person.name), person.name, person.idt && person.idt > 0 ? person.idt : null, now);
    }
  }
}

// "Nováková  Jana" and "Jana NOVAKOVA" are the same person.
export function dancerKey(name: string) {
  return name
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .split(/[\s-]+/)
    .filter(Boolean)
    .sort()
    .join(" ");
}

// The club's dancers: seen at ČSTS competitions, and the accounts' linked
// members with their partners.
export function clubDancerKeys() {
  const keys = new Set(
    (getDb().prepare("SELECT name_key FROM csts_club_dancers").all() as Array<{ name_key: string }>).map((row) => row.name_key),
  );

  for (const row of getDb().prepare("SELECT data FROM csts_cache WHERE key LIKE 'entries:%'").all() as Array<{ data: string }>) {
    try {
      for (const entry of JSON.parse(row.data) as StoredEntry[]) {
        entry.names.split(" & ").filter((name) => name.includes(" ")).forEach((name) => keys.add(dancerKey(name)));
      }
    } catch {
      // A broken copy is loaded again by the job.
    }
  }

  for (const link of allLinks()) {
    const athlete = readCache<StoredAthlete>(`athlete:${link.idt}`)?.data;

    for (const name of [athlete?.name ?? "", ...(athlete?.ranking ?? []).map((item) => item.partner)]) {
      if (name.includes(" ")) {
        keys.add(dancerKey(name));
      }
    }
  }

  return keys;
}

function registrationIdts(entry: RawRegistration) {
  const couple = entry.couplesOrDuos?.[0];
  const idts = couple ? [couple.idt1, couple.idt2] : (entry.persons ?? []).map((person) => person.idt);
  return idts.filter((idt): idt is number => typeof idt === "number" && idt > 0);
}

function registrationNames(entry: RawRegistration) {
  const couple = entry.couplesOrDuos?.[0];
  const names = couple
    ? [personName(couple.name1, couple.surname1), personName(couple.name2, couple.surname2)]
    : (entry.persons ?? []).map((person) => personName(person.name, person.surname));

  return names.filter(Boolean).join(" & ");
}

// ČSTS does not mark every finalist as `final`; the last round tells.
function isFinal(row: Pick<CompetitionResultRow, "final" | "lastRound">) {
  return row.final || /^finále$/i.test(row.lastRound.trim());
}

function rankText(rank: number | undefined, rankTo: number | undefined) {
  if (!rank) {
    return "";
  }

  return rankTo && rankTo !== rank ? `${rank}.–${rankTo}.` : `${rank}.`;
}

// --- The job (every minute from instrumentation-node.ts) ---

type Task = { key: string; run: () => Promise<void> };

export async function runCstsCheck() {
  if (process.env.CSTS_RESULTS === "off" || job.running || Date.now() < job.nextAt) {
    return;
  }

  const task = nextTask();

  if (!task) {
    return;
  }

  job.running = true;
  job.current = task.key;

  try {
    await task.run();
    job.failedAt.delete(task.key);
  } catch (error) {
    job.failedAt.set(task.key, Date.now());
    console.error("[csts]", error instanceof Error ? error.message : error);
  } finally {
    job.current = undefined;
    job.running = false;
  }
}

function isFresh(entry: { fetchedAt: number } | null, maxAgeMs: number) {
  return entry !== null && Date.now() - entry.fetchedAt < maxAgeMs;
}

function recentlyFailed(key: string) {
  const at = job.failedAt.get(key);
  return at !== undefined && Date.now() - at < failureBackoffMs;
}

function nextTask(): Task | null {
  // Asked for by somebody looking at the couple right now.
  for (const [key, run] of [...wanted]) {
    const asked = askedAt.get(key);

    if (asked !== undefined && Date.now() - asked > 30_000) {
      wanted.delete(key);
      askedAt.delete(key);
      continue;
    }

    if (!recentlyFailed(key)) {
      return {
        key,
        run: async () => {
          const startedAt = Date.now();

          wanted.delete(key);
          await run();

          // ČSTS had too many requests: once more.
          if ((readCache(key)?.fetchedAt ?? 0) < startedAt) {
            wanted.set(key, run);
          } else {
            askedAt.delete(key);
          }
        },
      };
    }
  }

  const { from, to } = weekendWindow();
  const now = pragueNow();
  const isDaytime = now.minutes >= 7 * 60 && now.minutes < 23 * 60;
  const calendarKey = `cal:${from}`;
  const calendar = readCache<StoredCalendar>(calendarKey);
  const candidates: Array<Task & { priority: number }> = [];
  const guests = guestIds();
  const links = allLinks();
  // Its categories are needed for the linked couples' reminder.
  const remindsOf = (event: StoredCalendarEvent) => links.length > 0 && closesWithin(event.deadline, closingDays * 24 + 12);
  // Entries read before anybody watched a couple of another club.
  const lacksStarts = (eventId: number, competitionId: number) =>
    guests.size > 0 && !readCache(`starts:${eventId}:${competitionId}`);

  if (!isFresh(calendar, 3 * 60 * 60_000)) {
    candidates.push({ key: calendarKey, priority: calendar ? 6 : 0, run: () => loadCalendar(calendarKey, from, to) });
  }

  for (const event of calendar?.data.events ?? []) {
    const isOver = now.dateKey > event.dateTo;
    const entries: StoredEntry[] = [];

    for (const competitionId of event.competitionIds) {
      const key = `entries:${event.id}:${competitionId}`;
      const stored = readCache<StoredEntry[]>(key);

      entries.push(...(stored?.data ?? []));

      if (!stored || (!isOver && (!isFresh(stored, 3 * 60 * 60_000) || lacksStarts(event.id, competitionId)))) {
        candidates.push({ key, priority: stored ? 5 : 2, run: () => loadEntries(key, event.id, competitionId) });
      }
    }

    const ours = [...entries, ...guestEntries(event, guests)].filter((entry) => !entry.excused);

    // Nobody from the club or watched (or not known yet): nothing more to ask about.
    if (ours.length === 0) {
      const key = `event:${event.id}`;

      if (remindsOf(event) && !readCache(key)) {
        candidates.push({ key, priority: 8, run: () => loadEvent(key, event.id) });
      }

      continue;
    }

    const eventKey = `event:${event.id}`;
    const stored = readCache<StoredEvent>(eventKey);
    const ourCategories = new Set(ours.map((entry) => entry.competitionId));
    const waiting = (stored?.data.categories ?? []).filter((category) => ourCategories.has(category.id) && !category.completedAt);
    const isOnDay = now.dateKey >= event.dateFrom && now.dateKey <= addDays(event.dateTo, 1);
    const maxAge = isOnDay && isDaytime && waiting.length > 0 ? 5 * 60_000 : 6 * 60 * 60_000;

    if (!stored || (!isFresh(stored, maxAge) && (waiting.length > 0 || !isOver))) {
      candidates.push({ key: eventKey, priority: stored ? 3 : 2, run: () => loadEvent(eventKey, event.id) });
    }

    const eventData = stored?.data;

    for (const category of eventData?.categories ?? []) {
      if (!eventData || !ourCategories.has(category.id) || !category.completedAt) {
        continue;
      }

      const resultKey = `result:${category.id}`;
      const result = readCache<StoredResult>(resultKey);

      // Once more after the results are approved (no longer preliminary).
      if (!result || (result.data.preliminary && !isFresh(result, 6 * 60 * 60_000))) {
        candidates.push({
          key: resultKey,
          priority: result ? 4 : 1,
          run: () => loadResult(resultKey, eventData, category, entries),
        });
      }
    }
  }

  // Later competitions: who of the club is entered (twice a day), and the
  // categories' names of those with somebody entered. Only when the weekend
  // has nothing more urgent.
  const upcomingKey = "cal:upcoming";
  const upcoming = readCache<StoredCalendar>(upcomingKey);

  if (!isFresh(upcoming, 12 * 60 * 60_000)) {
    candidates.push({
      key: upcomingKey,
      priority: upcoming ? 9 : 7,
      run: () => loadCalendar(upcomingKey, addDays(to, 1), addDays(now.dateKey, upcomingDays)),
    });
  }

  for (const event of upcoming?.data.events ?? []) {
    if (event.dateFrom <= to || event.dateTo < now.dateKey) {
      continue;
    }

    let hasOurs = guestEntries(event, guests).some((entry) => !entry.excused);

    for (const competitionId of event.competitionIds) {
      const key = `entries:${event.id}:${competitionId}`;
      const stored = readCache<StoredEntry[]>(key);
      hasOurs ||= (stored?.data ?? []).some((entry) => !entry.excused);

      // Before the reminder of the deadline more often, so that it knows who is entered.
      const maxAge = links.length > 0 && closesWithin(event.deadline, closingPushHours + 3) ? 3 : 12;

      if (!isFresh(stored, maxAge * 60 * 60_000) || lacksStarts(event.id, competitionId)) {
        candidates.push({ key, priority: stored ? 10 : 8, run: () => loadEntries(key, event.id, competitionId) });
      }
    }

    const eventKey = `event:${event.id}`;
    const stored = readCache<StoredEvent>(eventKey);

    if ((hasOurs || remindsOf(event)) && !isFresh(stored, 24 * 60 * 60_000)) {
      candidates.push({ key: eventKey, priority: stored ? 10 : 8, run: () => loadEvent(eventKey, event.id) });
    }
  }

  // Linked accounts: their member first of all (just linked), then once a
  // day; where they are officials (only with somebody linked).
  const linkedIdts = new Set(links.map((link) => link.idt));

  for (const idt of new Set([...linkedIdts, ...favouriteIdts()])) {
    const key = `athlete:${idt}`;
    const stored = readCache<StoredAthlete>(key);
    const isLinked = linkedIdts.has(idt);

    if (!isFresh(stored, 24 * 60 * 60_000)) {
      candidates.push({ key, priority: stored ? 11 : isLinked ? -1 : 8, run: () => loadAthlete(key, idt) });
    }

    const historyKey = `history:${idt}`;
    const history = readCache<StoredHistory>(historyKey);

    if (!isFresh(history, 24 * 60 * 60_000)) {
      candidates.push({ key: historyKey, priority: history ? 12 : 9, run: () => loadHistory(historyKey, idt) });
    }
  }

  if (links.length > 0) {
    const events = new Map(
      [...(calendar?.data.events ?? []), ...(upcoming?.data.events ?? [])]
        .filter((event) => event.dateTo >= now.dateKey)
        .map((event) => [event.id, event]),
    );

    for (const event of events.values()) {
      const key = `officials:${event.id}`;
      const stored = readCache<StoredOfficial[]>(key);

      if (!isFresh(stored, 24 * 60 * 60_000)) {
        candidates.push({ key, priority: stored ? 12 : 9, run: () => loadOfficials(key, event.id) });
      }
    }
  }

  return candidates.filter((task) => !recentlyFailed(task.key)).sort((a, b) => a.priority - b.priority)[0] ?? null;
}

async function loadCalendar(key: string, from: string, to: string) {
  const filter = encodeURIComponent(`date>=${from} AND date<=${to}`).replace(/%20/g, "+");
  const data = await fetchCsts<unknown>(`/events?filter=${filter}`);

  if (data === null) {
    return;
  }

  const events = unwrapList<RawCalendarEvent>(data)
    .filter((event) => event.dateTo >= from && event.dateFrom <= to)
    .map((event): StoredCalendarEvent => ({
      city: event.eventCompetitions?.[0]?.city ?? "",
      competitionIds: (event.eventCompetitions ?? []).map((item) => item.id),
      dateFrom: event.dateFrom,
      dateTo: event.dateTo,
      deadline: event.eventCompetitions?.[0]?.registrationDeadline ?? null,
      id: event.id,
      title: event.eventCompetitions?.[0]?.name ?? "",
    }));

  writeCache(key, { events } satisfies StoredCalendar);
  pruneCache();
}

// The club's own entries, and everybody's apart.
async function loadEntries(key: string, eventId: number, eventCompetitionId: number) {
  const data = await fetchCsts<unknown>(`/events/${eventId}/competitors?eventCompetitionId=${eventCompetitionId}`);

  if (data === null) {
    return;
  }

  const all = unwrapList<RawRegistration>(data);
  const club = all.filter((entry) => clubPattern.test(entry.club ?? ""));
  const stored = (entry: RawRegistration): StoredEntry => ({
    competitionId: entry.competitionId,
    competitorId: entry.competitorId,
    excused: entry.registrationState === 0,
    idts: registrationIdts(entry),
    names: registrationNames(entry),
  });

  rememberClubDancers(club);
  writeCache(`starts:${eventId}:${eventCompetitionId}`, all.map((entry) => ({ ...stored(entry), club: entry.club ?? "" })) satisfies StoredStart[]);
  writeCache(key, club.map(stored));
}

async function loadEvent(key: string, eventId: number) {
  const data = await fetchCsts<{ entity?: RawCompetitionEvent }>(`/competition_events/${eventId}`);

  if (data === null) {
    return;
  }

  const event = data.entity;

  if (!event) {
    throw new Error(`ČSTS: akce ${eventId} bez dat`);
  }

  writeCache(key, {
    categories: (event.competitions ?? []).map((competition) => ({
      checkInEnd: competition.checkInEnd ?? null,
      completedAt: competition.completedAt ?? null,
      date: competition.date,
      id: competition.competitionId,
      label: categoryLabel(competition),
      registered: competition.registered ?? 0,
    })),
    city: event.location ?? "",
    dateFrom: event.dateFrom,
    dateTo: event.dateTo,
    id: event.eventId,
    title: event.eventTitle ?? "Soutěž",
  } satisfies StoredEvent);
}

async function loadResult(key: string, event: StoredEvent, category: StoredCategory, entries: StoredEntry[]) {
  const data = await fetchCsts<{ entity?: RawResult }>(`/competitions/${category.id}/result`);

  if (data === null) {
    return;
  }

  const ourIds = new Set(entries.map((entry) => entry.competitorId));
  const rows = (data.entity?.competitors ?? [])
    .map((item): CompetitionResultRow => ({
      club: item.club ?? "",
      final: item.final === true,
      id: item.competitorId,
      lastRound: item.completion?.lastRound ?? item.rounds?.at(-1)?.round ?? "",
      names: [
        personName(item.competitor?.name1, item.competitor?.surname1),
        personName(item.competitor?.name2, item.competitor?.surname2),
      ].filter(Boolean).join(" & "),
      ours: ourIds.has(item.competitorId) || clubPattern.test(item.club ?? ""),
      points: typeof item.points === "number" ? item.points : null,
      rank: rankText(item.ranking, item.rankingTo),
      rounds: (item.rounds ?? []).map((round) => round.round ?? "").filter(Boolean),
      startNumber: item.startNumber ?? null,
    }))
    .sort((a, b) => (parseInt(a.rank) || 999) - (parseInt(b.rank) || 999));

  writeCache(key, {
    completedAt: data.entity?.completedAt ?? category.completedAt,
    preliminary: data.entity?.type === "preliminary",
    rows,
  } satisfies StoredResult);

  writeCompetitionDiary(event, category, rows, data.entity?.type === "preliminary");
  await notifyResult(event, category, rows);
}

// One notification per category, for all of the club's people in it.
async function notifyResult(event: StoredEvent, category: StoredCategory, rows: CompetitionResultRow[]) {
  const ours = rows.filter((row) => row.ours);
  const followers = [...followersOf(event.id)].filter(([, ids]) => rows.some((row) => ids.has(row.id)));
  const stateKey = `csts:${category.id}`;
  const completedAt = Date.parse(category.completedAt ?? "");

  if (
    (ours.length === 0 && followers.length === 0) ||
    readPushState(stateKey) ||
    !Number.isFinite(completedAt) ||
    Date.now() - completedAt > notifyWithinMs
  ) {
    return;
  }

  writePushState(stateKey, new Date().toISOString());

  const message = (rows: CompetitionResultRow[]) => ({
    body: rows.map((row) => `${row.names}: ${resultSentence(row)}`).join("\n"),
    tag: `csts-${category.id}`,
    title: `${category.label} · ${event.title}`,
    url: "/info#souteze",
  });
  const notified: string[] = [];

  // Those following some of the couples: just about them, to their phones
  // (couples of other clubs included).
  for (const [username, ids] of followers) {
    const followed = rows.filter((row) => ids.has(row.id));

    const hasOurs = followed.some((row) => row.ours);

    if (hasOurs) {
      notified.push(username);
    }

    // Only of another club: the club's couples still come with the rest (a
    // notification of its own, not replaced by them).
    await sendToUsers([username], { ...message(followed), ...(hasOurs ? {} : { tag: `csts-${category.id}-watched` }) });
  }

  // Everybody else who wants all of the club's couples ("results").
  if (ours.length > 0) {
    await sendToTopic("results", message(ours), { exceptUsers: notified });
  }
}

// "2. místo ve finále", "postup do semifinále, 7. místo", "1. kolo, 13.–15. místo"
function resultSentence(row: CompetitionResultRow) {
  const place = row.rank ? `${row.rank} místo` : "bez umístění";

  if (isFinal(row)) {
    return `${place} ve finále`;
  }

  if (row.rounds.length > 1 && row.lastRound) {
    return `postup do ${roundAccusative(row.lastRound)}, celkově ${place}`;
  }

  return [row.lastRound, place].filter(Boolean).join(", ");
}

// "Semifinále" → "semifinále", "2. kolo" → "2. kola"
function roundAccusative(round: string) {
  const lower = round.charAt(0).toLowerCase() + round.slice(1);
  return lower.replace(/kolo$/i, "kola");
}

// --- For the apps ---

// "2 tento víkend · 3 další · porotuješ 1×", for the card in Info.
export function competitionsSummary({ events, international = [], judging = [], upcoming = [] }: WeekendCompetitions) {
  const mine = [...events, ...upcoming].filter((event) => event.mine).length;

  return (
    [
      events.length > 0 && `${events.length} tento víkend`,
      upcoming.length > 0 && `${upcoming.length} ${upcoming.length < 5 ? "další" : "dalších"}`,
      mine > 0 && `můj pár ${mine}×`,
      judging.length > 0 && `porotuješ ${judging.length}×`,
      international.length > 0 && `v zahraničí ${international.length}`,
    ]
      .filter(Boolean)
      .join(" · ") || "Přihlášky a výsledky párů z klubu"
  );
}

export function getWeekendCompetitions(username?: string | null, date = new Date(), canWatch = false): WeekendCompetitions {
  const { from, to } = weekendWindow(date);
  const following = getFollowing(username);
  const own = defaultFollowed(username);
  const now = pragueNow(date);
  const calendar = readCache<StoredCalendar>(`cal:${from}`);
  const later = readCache<StoredCalendar>("cal:upcoming");
  const stamp = { updatedAt: calendar?.fetchedAt ?? 0 };
  const byDate = (a: WeekendEvent, b: WeekendEvent) =>
    a.dateFrom.localeCompare(b.dateFrom) || a.title.localeCompare(b.title, "cs");
  const events = (calendar?.data.events ?? [])
    .map((item) => buildEvent(item, now, stamp, following, own, username))
    .filter((event): event is WeekendEvent => event !== null)
    .sort(byDate);
  const upcoming = (later?.data.events ?? [])
    .filter((item) => item.dateFrom > to && item.dateTo >= now.dateKey)
    .map((item) => buildEvent(item, now, stamp, following, own, username))
    .filter((event): event is WeekendEvent => event !== null)
    .sort(byDate);

  const all = [...events, ...upcoming];
  const favourites = getFavourites(username);

  // People here only for a camp do not see who from the club goes where.
  if (username && can.seeNews({ permissions: getPermissions(username) })) {
    const shared = new Map(getSharedEvents(username, from).map((event) => [event.source, event]));

    for (const event of all) {
      const added = shared.get(`csts:${event.id}`);
      event.going = added ? { eventId: added.id, mine: added.mine, people: added.people } : null;
    }
  }
  const international = getInternationalEvents((names) => watches(favourites, names));
  const closing = closingEvents(username, [...(calendar?.data.events ?? []), ...(later?.data.events ?? [])], date);

  return {
    calendarUrl: username ? calendarUrl(username) : null,
    canFollow: Boolean(username),
    canWatch,
    closing,
    closingText: closingText(closing),
    events,
    favourites: favourites.map((favourite) => {
      const next =
        all.find((event) => event.couples.some((couple) => couple.id === favourite.id)) ??
        international
          .filter((event) => event.dateTo >= now.dateKey)
          .map((event) => ({ dateFrom: event.dateFrom, id: 0, names: event.couples.map((couple) => couple.names), title: event.title }))
          .find((event) => event.names.some((names) => watches([favourite], names.split(" & "))));
      return { club: favourite.guest ? favourite.club : null, id: favourite.id, names: favourite.names, next: next ? { date: next.dateFrom, id: next.id, title: next.title } : null };
    }),
    from,
    international,
    judging: judgingOf(getLinkedIdt(username), [...(calendar?.data.events ?? []), ...(later?.data.events ?? [])], now.dateKey),
    me: getCompetitionMe(username),
    to,
    upcoming,
    updatedAt: stamp.updatedAt ? new Date(stamp.updatedAt).toISOString() : null,
  };
}

function buildEvent(
  item: StoredCalendarEvent,
  now: ReturnType<typeof pragueNow>,
  stamp: { updatedAt: number },
  following: Map<number, number[]>,
  own: Set<number>,
  username?: string | null,
): WeekendEvent | null {
  const guests = new Set(getFavourites(username).filter((favourite) => favourite.guest).map((favourite) => favourite.id));
  const entries = [
    ...item.competitionIds.flatMap((competitionId) => readCache<StoredEntry[]>(`entries:${item.id}:${competitionId}`)?.data ?? []),
    ...guestEntries(item, guests),
  ];

  // Nobody from the club or watched by the account, or everybody excused.
  if (entries.every((entry) => entry.excused)) {
    return null;
  }

  const stored = readCache<StoredEvent>(`event:${item.id}`);
  stamp.updatedAt = Math.max(stamp.updatedAt, stored?.fetchedAt ?? 0);
  const byCategory = new Map<number, StoredEntry[]>();

  for (const entry of entries) {
    byCategory.set(entry.competitionId, [...(byCategory.get(entry.competitionId) ?? []), entry]);
  }

  const labelOf = (id: number) => stored?.data.categories.find((candidate) => candidate.id === id)?.label ?? "Soutěž";

  const categories = [...byCategory.entries()]
    // Categories where the club's people are all excused are left out.
    .filter(([, categoryEntries]) => categoryEntries.some((entry) => !entry.excused))
    .map(([id, categoryEntries]): WeekendCategory => {
      const category = stored?.data.categories.find((candidate) => candidate.id === id);
      const result = readCache<StoredResult>(`result:${id}`);
      const rows = result?.data.rows.map((row) => ({ ...row, final: isFinal(row), ours: row.ours || guests.has(row.id) })) ?? null;
      stamp.updatedAt = Math.max(stamp.updatedAt, result?.fetchedAt ?? 0);
      const date = category?.date ?? item.dateFrom;
      const started =
        date < now.dateKey ||
        (date === now.dateKey && category?.checkInEnd ? now.minutes >= toMinutes(category.checkInEnd) : false);
      const status = category?.completedAt ? (rows ? "done" : "finished") : started ? "running" : "upcoming";

      return {
        checkInEnd: category?.checkInEnd ?? null,
        completedAt: category?.completedAt ?? null,
        date,
        entries: categoryEntries
          .map((entry) => describeEntry(entry, rows, status, category?.checkInEnd ?? null))
          .sort((a, b) => toneOrder(a.tone) - toneOrder(b.tone)),
        id,
        label: category?.label ?? "Soutěž",
        link: `${webBase}/vysledky_soutezi/event/${item.id}/competition/${id}`,
        results: rows,
        status,
        total: rows?.length ?? category?.registered ?? 0,
      };
    });

  categories.sort((a, b) => a.date.localeCompare(b.date) || (a.checkInEnd ?? "").localeCompare(b.checkInEnd ?? ""));

  const couples = new Map<number, { categories: string[]; id: number; names: string }>();

  for (const entry of entries.filter((candidate) => !candidate.excused)) {
    const couple = couples.get(entry.competitorId) ?? { categories: [], id: entry.competitorId, names: entry.names };
    couple.categories.push(labelOf(entry.competitionId));
    couples.set(entry.competitorId, couple);
  }

  return {
    categories,
    city: stored?.data.city || item.city || "",
    couples: [...couples.values()].sort((a, b) => a.names.localeCompare(b.names, "cs")),
    dateFrom: item.dateFrom,
    dateTo: item.dateTo,
    following: (following.get(item.id) ?? [...own]).filter((id) => couples.has(id)),
    mine: [...ownCompetitorIds(username)].some((id) => couples.has(id)),
    deadline: item.deadline && Date.parse(item.deadline) > Date.now() ? item.deadline : null,
    id: item.id,
    // Before the competition its list of entries, then its results.
    link:
      item.dateFrom > now.dateKey && item.competitionIds.length > 0
        ? `${webBase}/kalendar_akci/event/${item.id}/competition/${item.competitionIds[0]}/soutezici`
        : `${webBase}/vysledky_soutezi/event/${item.id}`,
    title: stored?.data.title || item.title || "Soutěž ČSTS",
  };
}

function describeEntry(
  entry: StoredEntry,
  rows: CompetitionResultRow[] | null,
  status: WeekendCategory["status"],
  checkInEnd: string | null,
): WeekendEntry {
  const base = { excused: entry.excused, id: entry.competitorId, names: entry.names };

  if (entry.excused) {
    return { ...base, summary: "Omluveni", tone: "excused" };
  }

  const row = rows?.find((candidate) => candidate.id === entry.competitorId);

  if (row) {
    const place = row.rank ? `${row.rank} místo` : "bez umístění";
    const rank = parseInt(row.rank) || 0;

    if (row.final) {
      return { ...base, summary: `Finále · ${place}`, tone: rank >= 1 && rank <= 3 ? "medal" : "final" };
    }

    return {
      ...base,
      summary: [row.lastRound, place].filter(Boolean).join(" · "),
      tone: row.rounds.length > 1 ? "advanced" : "out",
    };
  }

  if (status === "done") {
    return { ...base, summary: "Nenastoupili", tone: "excused" };
  }

  if (status === "finished") {
    return { ...base, summary: "Výsledky se načítají", tone: "waiting" };
  }

  if (status === "running") {
    return { ...base, summary: "Probíhá", tone: "waiting" };
  }

  return { ...base, summary: checkInEnd ? `Prezence do ${checkInEnd}` : "Přihlášeni", tone: "waiting" };
}

function toneOrder(tone: CompetitionTone) {
  return ["medal", "final", "advanced", "out", "waiting", "excused"].indexOf(tone);
}

function toMinutes(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  return (hours || 0) * 60 + (minutes || 0);
}

// --- Favourite couples, a couple's points and results, reminders, calendar ---

const classNames: Record<string, string> = { Entry: "Entry", Unknown: "" };
const disciplineNames: Record<string, string> = {
  Latin: "Latinskoamerické tance",
  Standard: "Standardní tance",
  TenDances: "10 tanců",
};

type StoredFavourite = { club: string; guest: boolean; id: number; idts: number[]; names: string };

// Couples of other clubs watched by somebody.
function guestIds() {
  const rows = getDb().prepare("SELECT DISTINCT competitor_id FROM csts_favourites WHERE guest = 1").all() as Array<{ competitor_id: number }>;

  return new Set(rows.map((row) => row.competitor_id));
}

// Their entries at an event (without those already among the club's).
function guestEntries(event: Pick<StoredCalendarEvent, "competitionIds" | "id">, guests: Set<number>): StoredEntry[] {
  if (guests.size === 0) {
    return [];
  }

  return event.competitionIds.flatMap((competitionId) =>
    (readCache<StoredStart[]>(`starts:${event.id}:${competitionId}`)?.data ?? []).filter(
      (entry) => guests.has(entry.competitorId) && !clubPattern.test(entry.club),
    ),
  );
}

// Is it one of these couples? By the names, for WDSF: both dancers, or the
// soloist.
function watches(favourites: StoredFavourite[], names: string[]) {
  const keys = new Set(names.map(dancerKey));

  return favourites.some((favourite) => {
    const dancers = favourite.names.split(" & ").map(dancerKey);

    return favourite.guest && dancers.length > 0 && dancers.every((key) => key !== "" && keys.has(key));
  });
}

// Finds the accounts watching a couple of another club.
export function createWatcherLookup() {
  const accounts = favouriteUsers()
    .map((username) => ({ favourites: getFavourites(username).filter((favourite) => favourite.guest), username }))
    .filter((account) => account.favourites.length > 0);

  return (names: string[]) => accounts.filter((account) => watches(account.favourites, names)).map((account) => account.username);
}

function favouriteUsers() {
  return (getDb().prepare("SELECT DISTINCT username FROM csts_favourites").all() as Array<{ username: string }>).map(
    (row) => row.username,
  );
}

function favouriteIdts() {
  const rows = getDb().prepare("SELECT idts FROM csts_favourites").all() as Array<{ idts: string }>;
  // The first dancer is enough for the couple's points and results.
  return rows.map((row) => (JSON.parse(row.idts) as number[])[0]).filter((idt): idt is number => Boolean(idt));
}

export function getFavourites(username: string | null | undefined): StoredFavourite[] {
  if (!username) {
    return [];
  }

  const rows = getDb()
    .prepare("SELECT competitor_id, names, idts, guest, club FROM csts_favourites WHERE username = ? ORDER BY names")
    .all(normalizeUsername(username)) as Array<{ club: string; competitor_id: number; guest: number; idts: string; names: string }>;

  return rows.map((row) => ({ club: row.club, guest: row.guest === 1, id: row.competitor_id, idts: JSON.parse(row.idts) as number[], names: row.names }));
}

// The club's couple (or soloist) as last seen in the entries.
function findEntry(competitorId: number): StoredEntry | null {
  const rows = getDb().prepare("SELECT data FROM csts_cache WHERE key LIKE 'entries:%'").all() as Array<{ data: string }>;
  let found: StoredEntry | null = null;

  for (const row of rows) {
    const entry = (JSON.parse(row.data) as StoredEntry[]).find((candidate) => candidate.competitorId === competitorId);

    // The newest copies know the dancers' IDT.
    if (entry && (!found || (entry.idts?.length ?? 0) > (found.idts?.length ?? 0))) {
      found = entry;
    }
  }

  return found;
}

// Any couple: entered somewhere in the next weeks, or found in ČSTS by the
// name (searchCouples, coupleOptions).
function findAnybody(competitorId: number): StoredStart | null {
  for (const row of getDb().prepare("SELECT data FROM csts_cache WHERE key LIKE 'starts:%'").all() as Array<{ data: string }>) {
    const start = (JSON.parse(row.data) as StoredStart[]).find((candidate) => candidate.competitorId === competitorId);

    if (start?.names) {
      return start;
    }
  }

  for (const row of getDb().prepare("SELECT data FROM csts_cache WHERE key LIKE 'athlete:%'").all() as Array<{ data: string }>) {
    const athlete = JSON.parse(row.data) as StoredAthlete;
    const item = athlete.ranking?.find((candidate) => candidate.competitorId === competitorId);

    if (item) {
      return {
        club: readCache<StoredPerson>(`person:${athlete.idt}`)?.data.club ?? "",
        competitionId: 0,
        competitorId,
        excused: false,
        idts: [athlete.idt, item.partnerIdt ?? 0].filter(Boolean),
        names: [athlete.name, item.partner].filter(Boolean).join(" & "),
      };
    }
  }

  return null;
}

// --- Looking up a couple of any club (trainers) ---

type StoredPerson = { club: string; idt: number; name: string };

export type FoundCouple = {
  club: string;
  // "STT B · LAT A", "sólo · STT B"
  detail: string;
  favourite: boolean;
  id: number;
  names: string;
};

export type CoupleSearch = {
  couples: FoundCouple[];
  // Dancers found in ČSTS: their couples are then looked up by the IDT.
  people: StoredPerson[];
  // pending: ČSTS has not answered yet (ask again in a few seconds)
  state: "done" | "failed" | "pending";
};

// WDSF writes a country as "GER" in the entries, "Germany" on a couple's page.
let countries: Map<string, string> | null = null;

function countryName(nation = "") {
  if (!countries) {
    const english = new Intl.DisplayNames(["en"], { fallback: "none", type: "region" });
    const czech = new Intl.DisplayNames(["cs"], { fallback: "none", type: "region" });
    const letters = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];

    countries = new Map(
      letters
        .flatMap((first) => letters.map((second) => first + second))
        .flatMap((code) => (english.of(code) && czech.of(code) ? [[english.of(code) as string, czech.of(code) as string] as const] : [])),
    );
  }

  return countries.get(nation) ?? nation;
}

const wdsfClub = (nation?: string) => ["WDSF", countryName(nation)].filter(Boolean).join(" · ");
const isCzech = (nation?: string) => nation === "CZE" || /^Czech/.test(nation ?? "");

function toFoundCouple(couple: { coupleId: number; names: string[]; nation?: string }, favourites: Set<number>): FoundCouple {
  return {
    club: wdsfClub(couple.nation),
    detail: "",
    favourite: favourites.has(-couple.coupleId),
    id: -couple.coupleId,
    names: couple.names.join(" & "),
  };
}

const nameWords = (name: string) =>
  name
    .replace(/[^\p{L}\p{M}\s'-]/gu, " ")
    .split(/[\s-]+/)
    .filter((word) => word.length > 1)
    .slice(0, 4);

const fold = (text: string) => text.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase();

// Every word written starts some of the names; or a longer question has the
// whole of this name (both dancers written, one person found).
function nameMatcher(words: string[]) {
  const wantedWords = words.map(fold);

  return (names: string[]) => {
    const parts = names.flatMap((name) => fold(name).split(/[\s-]+/)).filter(Boolean);

    return (
      parts.length > 0 &&
      (wantedWords.every((word) => parts.some((part) => part.startsWith(word))) ||
        (wantedWords.length > 2 && parts.every((part) => wantedWords.some((word) => part.startsWith(word)))))
    );
  };
}

// ČSTS tells "Tumová" from "Tůmová": the ways the surname may be written (its
// beginning is enough).
const accents: Record<string, string[]> = {
  a: ["a", "á"],
  c: ["c", "č"],
  e: ["e", "ě", "é"],
  i: ["i", "í"],
  r: ["r", "ř"],
  s: ["s", "š"],
  u: ["u", "ů", "ú"],
  y: ["y", "ý"],
  z: ["z", "ž"],
};

function spellings(word: string, limit: number) {
  // As it was written first.
  let found = [""];

  for (const letter of word.normalize("NFC").toLowerCase()) {
    const plain = fold(letter);
    const options = [...new Set([letter, ...(accents[plain] ?? [plain])])];

    if (found.length * options.length > limit) {
      break;
    }

    found = found.flatMap((start) => options.map((option) => start + option));
  }

  return found.filter((text) => text.length > 1).map((text) => text.charAt(0).toUpperCase() + text.slice(1));
}

// The question for ČSTS; it refuses an address over 2,000 characters, so with
// more words fewer spellings (of a shorter beginning) are asked for.
function surnameFilter(words: string[]) {
  let filter = "";

  for (const limit of [48, 32, 24, 16, 12, 8, 6, 4]) {
    const surnames = [...new Set(words.flatMap((word) => spellings(word, limit)))];

    filter = encodeURIComponent(surnames.map((surname) => `surname like '${surname.replace(/'/g, "")}'`).join(" or "));

    if (filter.length < 1_700) {
      break;
    }
  }

  return filter;
}

async function loadPeople(key: string, words: string[]) {
  const data = await fetchCsts<unknown>(
    `${new URL(apiBase).origin}/api/members?page=1&pageSize=1000&filter=${surnameFilter(words)}`,
  );

  if (data === null) {
    return;
  }

  type RawMember = { clubName?: string; idt?: number; name?: string; surname?: string };
  const matches = nameMatcher(words);
  const people = unwrapList<RawMember>(data)
    .map((item): StoredPerson => ({ club: item.clubName ?? "", idt: item.idt ?? 0, name: personName(item.name, item.surname) }))
    .filter((person) => person.idt > 0 && matches([person.name]))
    .slice(0, 30);

  for (const person of people) {
    writeCache(`person:${person.idt}`, person);
  }

  writeCache(key, people);
}

// Asks ČSTS as soon as it can be asked; the caller asks us again.
function askCsts(key: string, run: () => Promise<void>): "failed" | "pending" {
  if (process.env.CSTS_RESULTS === "off" || recentlyFailed(key) || (!wanted.has(key) && wanted.size >= 10)) {
    return "failed";
  }

  askedAt.set(key, Date.now());

  // Being asked right now it is no longer in the queue.
  if (!wanted.has(key) && job.current !== key) {
    wanted.set(key, run);
  }

  void runCstsCheck();
  return "pending";
}

// Couples and dancers by a name: the ČSTS entries of the next weeks at once,
// then the ČSTS members; WDSF couples (any country) not found there from the
// entries of its competitions.
export function searchCouples(username: string, name: string): CoupleSearch {
  const words = nameWords(name);

  if (words.length === 0) {
    return { couples: [], people: [], state: "done" };
  }

  const matches = nameMatcher(words);
  const favourites = new Set(getFavourites(username).map((favourite) => favourite.id));
  const couples = new Map<number, FoundCouple>();

  for (const row of getDb().prepare("SELECT data FROM csts_cache WHERE key LIKE 'starts:%'").all() as Array<{ data: string }>) {
    for (const start of JSON.parse(row.data) as StoredStart[]) {
      const dancers = start.names.split(" & ");

      if (!couples.has(start.competitorId) && matches(dancers)) {
        couples.set(start.competitorId, {
          club: start.club,
          detail: dancers.length > 1 ? "" : "sólo",
          favourite: favourites.has(start.competitorId),
          id: start.competitorId,
          names: start.names,
        });
      }
    }
  }

  const key = `people:${words.map(fold).sort().join(" ")}`;
  const people = readCache<StoredPerson[]>(key);
  const state = isFresh(people, 7 * 24 * 60 * 60_000) ? "done" : askCsts(key, () => loadPeople(key, words));
  const known = new Set([
    ...[...couples.values()].flatMap((couple) => couple.names.split(" & ")),
    ...(people?.data ?? []).map((person) => person.name),
  ].map(dancerKey));

  const pairKey = (names: string[]) => names.map(dancerKey).sort().join("|");
  const pairs = new Set([...couples.values()].map((couple) => pairKey(couple.names.split(" & "))));

  for (const couple of findParticipants(matches)) {
    // A Czech couple is (or first has the chance to be) found in ČSTS. One
    // dancing for another country is not there, even if one of the two is.
    if (isCzech(couple.nation) ? state === "pending" || couple.names.some((dancer) => known.has(dancerKey(dancer))) : pairs.has(pairKey(couple.names))) {
      continue;
    }

    couples.set(-couple.coupleId, toFoundCouple(couple, favourites));
  }

  return {
    couples: [...couples.values()].sort((a, b) => a.names.localeCompare(b.names, "cs")).slice(0, 12),
    people: (people?.data ?? []).slice(0, 12),
    state,
  };
}

// By the address of a page at WDSF.
export function searchCouplesByLink(username: string, link: WdsfLink): CoupleSearch {
  const favourites = new Set(getFavourites(username).map((favourite) => favourite.id));
  const { couples, state } = findLinked(link);

  return { couples: couples.map((couple) => toFoundCouple(couple, favourites)), people: [], state };
}

// The couples (then the soloist) of a ČSTS member found, first the one with
// which the dancer dances for another country (only WDSF has it).
export function searchCouplesOf(username: string, idt: number): CoupleSearch {
  const key = `athlete:${idt}`;
  const athlete = readCache<StoredAthlete>(key);
  const person = readCache<StoredPerson>(`person:${idt}`)?.data;
  const favourites = new Set(getFavourites(username).map((favourite) => favourite.id));
  const own = dancerKey(athlete?.data.name ?? person?.name ?? "");
  const abroad = own
    ? findParticipants((names) => names.some((name) => dancerKey(name) === own))
        .filter((couple) => !isCzech(couple.nation))
        .map((couple) => toFoundCouple(couple, favourites))
    : [];

  if (!athlete) {
    return { couples: abroad, people: [], state: askCsts(key, () => loadAthlete(key, idt)) };
  }

  const club = person?.club ?? "";
  const couples = new Map<number, FoundCouple>(abroad.map((couple) => [couple.id, couple]));
  const short: Record<string, string> = { Latin: "LAT", Standard: "STT", TenDances: "10T" };

  for (const item of sortedRanking(athlete.data)) {
    const couple = couples.get(item.competitorId) ?? {
      club,
      detail: item.partner ? "" : "sólo",
      favourite: favourites.has(item.competitorId),
      id: item.competitorId,
      names: [athlete.data.name, item.partner].filter(Boolean).join(" & "),
    };
    const discipline = Object.keys(disciplineNames).find((name) => disciplineNames[name] === item.discipline) ?? "";

    // The Dance For All classes would only repeat the disciplines.
    if (!item.series && item.class) {
      couple.detail = [couple.detail, `${short[discipline] ?? item.discipline} ${item.class}`].filter(Boolean).join(" · ");
    }

    couples.set(item.competitorId, couple);
  }

  return { couples: [...couples.values()], people: [], state: "done" };
}

// Returns false when there is no such couple; couples of other clubs only
// for those who may watch them (`canWatch`).
export function setFavourite(username: string, competitorId: number, favourite: boolean, canWatch = false) {
  const key = normalizeUsername(username);

  if (!favourite) {
    getDb().prepare("DELETE FROM csts_favourites WHERE username = ? AND competitor_id = ?").run(key, competitorId);
    return true;
  }

  if (competitorId < 0) {
    const couple = canWatch ? findParticipant(-competitorId) : null;

    if (!couple) {
      return false;
    }

    getDb()
      .prepare(
        `INSERT OR IGNORE INTO csts_favourites (username, competitor_id, names, idts, guest, club, created_at)
         VALUES (?, ?, ?, '[]', 1, ?, ?)`,
      )
      .run(key, competitorId, couple.names.join(" & "), wdsfClub(couple.nation), new Date().toISOString());
    watchCouple(couple);
    return true;
  }

  const ours = findEntry(competitorId);
  const anybody = ours || !canWatch ? null : findAnybody(competitorId);
  const entry = ours ?? anybody;

  if (!entry) {
    return false;
  }

  getDb()
    .prepare(
      `INSERT INTO csts_favourites (username, competitor_id, names, idts, guest, club, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(username, competitor_id) DO UPDATE SET names = excluded.names, idts = excluded.idts, guest = excluded.guest, club = excluded.club`,
    )
    .run(
      key,
      competitorId,
      entry.names,
      JSON.stringify(entry.idts ?? []),
      anybody && !clubPattern.test(anybody.club) ? 1 : 0,
      anybody?.club ?? "",
      new Date().toISOString(),
    );
  return true;
}

// Followed at a competition unless chosen there: the own couple and the
// favourites.
function defaultFollowed(username: string | null | undefined) {
  return new Set([...ownCompetitorIds(username), ...getFavourites(username).map((favourite) => favourite.id)]);
}

// One dancer's competitions of the last year.
type HistoryItem = { count: number; final: boolean; label: string; points: number; rank: string };
type HistoryEvent = { city: string; date: string; id: number; items: HistoryItem[]; title: string };
type StoredHistory = HistoryEvent[];

async function loadHistory(key: string, idt: number) {
  const data = await fetchCsts<unknown>(`/athletes/${idt}/competitions/results`);

  if (data === null) {
    return;
  }

  type RawHistory = {
    city?: string;
    competitions?: Array<RawCompetition & { competitorsCount?: number; final?: boolean; points?: number; ranking?: number; rankingTo?: number }>;
    date?: string;
    eventId?: number;
    eventName?: string;
  };
  const since = addDays(pragueNow().dateKey, -365);

  writeCache(
    key,
    unwrapList<RawHistory>(data)
      .filter((event) => (event.date ?? "") >= since)
      .map((event): HistoryEvent => ({
        city: event.city ?? "",
        date: event.date ?? "",
        id: event.eventId ?? 0,
        items: (event.competitions ?? []).map((competition) => ({
          count: competition.competitorsCount ?? 0,
          final: Boolean(competition.final),
          label: categoryLabel(competition),
          points: competition.points ?? 0,
          rank: rankText(competition.ranking, competition.rankingTo) ?? "",
        })),
        title: event.eventName ?? "",
      }))
      .sort((a, b) => b.date.localeCompare(a.date)),
  );
}

// A couple's page: class and points per discipline, results of the last
// year, the next competitions (for the own couple and the favourites).
export type CoupleProfile = {
  favourite: boolean;
  history: HistoryEvent[] | null;
  id: number;
  mine: boolean;
  names: string;
  ranking: CoupleRanking[] | null;
  // Class, points and results are being loaded from ČSTS again.
  refreshing: boolean;
  upcoming: Array<{ categories: string[]; city: string; date: string; id: number; title: string }>;
};

// The ČSTS member whose class and points the couple's page shows.
function profileIdt(username: string | null | undefined, competitorId: number) {
  const favourite = getFavourites(username).find((item) => item.id === competitorId);
  const mine = ownCompetitorIds(username).has(competitorId);
  const entry = favourite || mine ? null : findEntry(competitorId);
  const linked = mine ? getLinkedIdt(username) : null;

  return { favourite, idt: (linked ? [linked] : (favourite?.idts ?? entry?.idts ?? []))[0] ?? null, mine };
}

// The couple's page pulled down: class, points and results from ČSTS again,
// before anything else; right away when ČSTS can be asked now (it takes about
// one request a minute), otherwise within a few minutes.
export async function refreshCoupleProfile(username: string, competitorId: number) {
  const { idt } = profileIdt(username, competitorId);

  if (!idt || process.env.CSTS_RESULTS === "off") {
    return;
  }

  const athleteKey = `athlete:${idt}`;
  const historyKey = `history:${idt}`;

  if (!isFresh(readCache(athleteKey), 10 * 60_000)) {
    askedAt.delete(athleteKey);
    wanted.set(athleteKey, () => loadAthlete(athleteKey, idt));
  }

  if (!isFresh(readCache(historyKey), 10 * 60_000)) {
    wanted.set(historyKey, () => loadHistory(historyKey, idt));
  }

  await runCstsCheck();
}

// A couple known only from WDSF: no class and points there.
function getWdsfProfile(username: string | null | undefined, id: number): CoupleProfile | null {
  const favourite = getFavourites(username).find((item) => item.id === id);
  const names = favourite?.names ?? findParticipant(-id)?.names.join(" & ");

  if (!names) {
    return null;
  }

  const items = getCoupleCompetitions(-id);

  return {
    favourite: Boolean(favourite),
    history:
      items
        ?.filter((item) => item.rank !== null)
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((item) => ({
          city: item.city,
          date: item.date,
          id: item.id,
          items: [{ count: 0, final: (Number.parseInt(item.rank ?? "", 10) || 99) <= 6, label: item.label, points: 0, rank: item.rank === "–" ? "" : (item.rank ?? "") }],
          title: item.title,
        })) ?? null,
    id,
    mine: false,
    names,
    ranking: null,
    refreshing: false,
    upcoming: (items ?? [])
      .filter((item) => item.rank === null && item.date >= pragueNow().dateKey)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((item) => ({ categories: [item.label], city: item.city, date: item.date, id: item.id, title: item.title })),
  };
}

export function getCoupleProfile(username: string | null | undefined, competitorId: number): CoupleProfile | null {
  if (competitorId < 0) {
    return getWdsfProfile(username, competitorId);
  }

  const { favourite, idt, mine } = profileIdt(username, competitorId);
  const entry = favourite || mine ? null : findEntry(competitorId);
  const idts = idt ? [idt] : [];
  const athlete = idts[0] ? readCache<StoredAthlete>(`athlete:${idts[0]}`)?.data : undefined;
  const partner = athlete?.ranking?.find((item) => item.competitorId === competitorId)?.partner;
  const names =
    favourite?.names ?? entry?.names ?? findEntry(competitorId)?.names ?? [athlete?.name, partner].filter(Boolean).join(" & ");

  if (!names) {
    return null;
  }

  const data = getWeekendCompetitions(username);
  const history = idts[0] ? (readCache<StoredHistory>(`history:${idts[0]}`)?.data ?? null) : null;

  return {
    favourite: Boolean(favourite),
    // ČSTS has the dancer's results; what was danced solo is not the couple's.
    history:
      names.includes(" & ") && history
        ? history
            .map((event) => ({ ...event, items: event.items.filter((item) => !/(^| )Sólo( |$)/.test(item.label)) }))
            .filter((event) => event.items.length > 0)
        : history,
    id: competitorId,
    mine,
    names,
    ranking: athlete?.ranking ? rankingOf(athlete, competitorId) : null,
    refreshing: idts[0] ? wanted.has(`athlete:${idts[0]}`) || wanted.has(`history:${idts[0]}`) : false,
    upcoming: [...data.events, ...data.upcoming].flatMap((event) => {
      const couple = event.couples.find((item) => item.id === competitorId);
      return couple ? [{ categories: couple.categories, city: event.city, date: event.dateFrom, id: event.id, title: event.title }] : [];
    }),
  };
}

// --- Entries closing soon, for the linked couples ---

const ageNames = [...new Set(Object.values(ages))].sort((a, b) => b.length - a.length);
// Who dances in one may (or from January has to) dance in the next one.
const ageOrder = ["Do 8 let", "Děti-1", "Děti-2", "Junioři-1", "Junioři-2", "Mládež", "Do 21 let", "Dospělí"];
const shortDisciplines: Record<string, string> = {
  "10 tanců": "10T",
  "Latinskoamerické tance": "LAT",
  "Standardní tance": "STT",
};

function closesWithin(deadline: string | null | undefined, hours: number, now = Date.now()) {
  const at = deadline ? Date.parse(deadline) : NaN;
  return at > now && at - now <= hours * 60 * 60_000;
}

// categoryLabel() taken apart again: "Junioři-1 D Sólo STT".
export function labelParts(label: string) {
  const age = ageNames.find((name) => label === name || label.startsWith(`${name} `)) ?? "";
  const words = label.slice(age.length).trim().split(" ");
  const className = /^([A-E]|M|Open|Entry)$/.test(words[0]) ? (words.shift() ?? "") : "";
  const solo = words[0] === "Sólo";

  return { age, className, discipline: words.slice(solo ? 1 : 0).join(" "), solo };
}

// The ages the dancer may compete in, from this year's competitions (before
// the first one from the last one); empty: not known.
function agesOf(history: StoredHistory, today: string) {
  const thisYear = history.filter((event) => event.date.startsWith(today.slice(0, 4)));
  const known = (thisYear.length > 0 ? thisYear : history.slice(0, 1)).flatMap((event) =>
    event.items.map((item) => labelParts(item.label).age).filter(Boolean),
  );

  return new Set(
    known.flatMap((age) => {
      const index = ageOrder.indexOf(age);
      return [age, ...(index >= 0 ? ageOrder.slice(index + 1, index + 2) : []), ...(age === "Mládež" ? ["Dospělí"] : [])];
    }),
  );
}

// Is the category for somebody of these ages and classes?
export function suitsCouple(label: string, ranking: CoupleRanking[], history: StoredHistory, today: string) {
  const category = labelParts(label);
  const known = agesOf(history, today);

  // "Junioři" is for both Junioři-1 and Junioři-2.
  if (category.age && known.size > 0 && ![...known].some((age) => age === category.age || age.startsWith(`${category.age}-`))) {
    return false;
  }

  return ranking
    .filter((item) => !item.partner === category.solo)
    .some((item) => {
      const discipline = shortDisciplines[item.discipline] ?? item.discipline;
      const isBoth = !["LAT", "STT"].includes(category.discipline);

      return (
        (isBoth || discipline === category.discipline) &&
        (!category.className || category.className === "Open" || category.className === item.class)
      );
    });
}

function closingEvents(username: string | null | undefined, events: StoredCalendarEvent[], date: Date): ClosingEvent[] {
  const idt = getLinkedIdt(username);
  const athlete = idt ? readCache<StoredAthlete>(`athlete:${idt}`)?.data : null;

  if (!idt || !athlete?.found) {
    return [];
  }

  const today = pragueNow(date).dateKey;
  const own = new Set(athlete.competitorIds);
  const history = readCache<StoredHistory>(`history:${idt}`)?.data ?? [];
  const all = sortedRanking(athlete).filter((item) => !item.series);
  // The present couple only, not the former ones.
  const coupleId = all.find((item) => item.partner)?.competitorId;
  const ranking = all.filter((item) => !item.partner || item.competitorId === coupleId);
  const yearAgo = addDays(today, -365);

  // Not for trainers and judges who no longer compete (or never did).
  if (history.length === 0 && !ranking.some((item) => (item.at ?? "") >= yearAgo)) {
    return [];
  }

  return [...new Map(events.map((event) => [event.id, event])).values()]
    .flatMap((event): ClosingEvent[] => {
      const stored = readCache<StoredEvent>(`event:${event.id}`)?.data;

      if (!event.deadline || !stored?.categories.length || !closesWithin(event.deadline, closingDays * 24, date.getTime())) {
        return [];
      }

      const starts = event.competitionIds.map((id) => readCache<StoredStart[]>(`starts:${event.id}:${id}`)?.data);
      const entries = starts.flatMap((list) => list ?? []).filter((entry) => own.has(entry.competitorId));
      const entered = new Set(entries.filter((entry) => !entry.excused).map((entry) => entry.competitionId));

      // Not known yet who is entered, or they have withdrawn.
      if (starts.includes(undefined) || (entries.length > 0 && entered.size === 0)) {
        return [];
      }

      const categories = stored.categories.filter((category) =>
        entered.size > 0 ? entered.has(category.id) : ranking.length > 0 && suitsCouple(category.label, ranking, history, today),
      );

      // Nothing for them there. Without a known class they see every one.
      if (entered.size === 0 && categories.length === 0 && ranking.length > 0) {
        return [];
      }

      return [
        {
          categories: entered.size > 0 || agesOf(history, today).size > 0 ? [...new Set(categories.map((category) => category.label))] : [],
          city: stored.city || event.city || "",
          dateFrom: event.dateFrom,
          dateTo: event.dateTo,
          deadline: event.deadline,
          entered: entered.size > 0,
          id: event.id,
          link: `${webBase}/kalendar_akci/event/${event.id}/competition/${event.competitionIds[0]}/soutezici`,
          title: stored.title || event.title || "Soutěž ČSTS",
        },
      ];
    })
    .sort((a, b) => Date.parse(a.deadline) - Date.parse(b.deadline) || a.dateFrom.localeCompare(b.dateFrom));
}

const deadlineDay = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", timeZone: "Europe/Prague" });
const deadlineTime = new Intl.DateTimeFormat("cs-CZ", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Prague" });

// "Kometa Series do 6. 1. a 2 další"
function closingText(closing: ClosingEvent[]) {
  const [first, ...others] = closing.filter((event) => !event.entered);

  if (!first) {
    return null;
  }

  const more = others.length === 0 ? "" : ` a ${others.length} ${others.length < 5 ? "další" : "dalších"}`;
  return `${first.title} do ${deadlineDay.format(new Date(first.deadline))}${more}`;
}

// One notification about all that close within two days and the couple is not
// entered in, each only once.
async function remindOfClosing(username: string, closing: ClosingEvent[]) {
  const stateKey = (event: ClosingEvent) => `csts-closing:${event.id}:${username}`;
  const due = closing.filter((event) => !event.entered && closesWithin(event.deadline, closingPushHours) && !readPushState(stateKey(event)));

  if (due.length === 0) {
    return;
  }

  for (const event of due) {
    writePushState(stateKey(event), new Date().toISOString());
  }

  const until = (event: ClosingEvent) => `${deadlineDay.format(new Date(event.deadline))} v ${deadlineTime.format(new Date(event.deadline))}`;
  const [first] = due;

  await sendToUsers([username], {
    body:
      due.length === 1
        ? `Podle ČSTS zatím nemáš přihlášku.${first.categories.length > 0 ? ` Tvoje kategorie: ${first.categories.slice(0, 4).join(", ")}` : ""}`
        : due.map((event) => `${event.title}: do ${until(event)}`).join("\n"),
    tag: "csts-closing",
    title: due.length === 1 ? `Přihlášky na ${first.title} končí ${until(first)}` : `Končí přihlášky na ${due.length} ${due.length < 5 ? "soutěže" : "soutěží"}`,
    url: "/info#souteze",
  });
}

// --- Reminders: entries closing, judging tomorrow ---

const reminderState = globalThis as typeof globalThis & { __cstsRemindersAt?: number };

export async function runCstsReminders() {
  if (process.env.CSTS_RESULTS === "off" || Date.now() - (reminderState.__cstsRemindersAt ?? 0) < 5 * 60_000) {
    return;
  }

  reminderState.__cstsRemindersAt = Date.now();
  const now = pragueNow();

  // Results already loaded, for accounts linked after them.
  syncCompetitionDiaries();

  // Not at night.
  if (now.minutes < 8 * 60 || now.minutes >= 21 * 60) {
    return;
  }

  const users = new Set([...allLinks().map((link) => link.username), ...favouriteUsers()]);
  const later = readCache<StoredCalendar>("cal:upcoming")?.data.events ?? [];
  const weekend = readCache<StoredCalendar>(`cal:${weekendWindow().from}`)?.data.events ?? [];
  const tomorrow = addDays(now.dateKey, 1);

  for (const username of users) {
    const data = getWeekendCompetitions(username);
    const watched = defaultFollowed(username);
    const watchedNames = getFavourites(username);

    await remindOfClosing(username, data.closing);

    // Entries closing within a day, of a competition with the club's
    // couples: who of the account's couples is entered and who is not.
    for (const event of [...data.events, ...data.upcoming]) {
      const deadline = event.deadline ? Date.parse(event.deadline) : NaN;

      if (!Number.isFinite(deadline) || deadline - Date.now() > 24 * 60 * 60_000 || deadline < Date.now()) {
        continue;
      }

      const entered = event.couples.filter((couple) => watched.has(couple.id));
      const missing = watchedNames.filter((favourite) => favourite.id > 0 && !event.couples.some((couple) => couple.id === favourite.id));

      // Only competitions where some of them go.
      if (entered.length === 0) {
        continue;
      }

      const stateKey = `csts-deadline:${event.id}:${username}`;

      if (readPushState(stateKey)) {
        continue;
      }

      writePushState(stateKey, new Date().toISOString());
      const time = new Intl.DateTimeFormat("cs-CZ", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Prague" }).format(
        new Date(deadline),
      );
      const day = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", timeZone: "Europe/Prague" }).format(
        new Date(deadline),
      );

      await sendToUsers([username], {
        body: [
          entered.length > 0 ? `Přihlášeni: ${entered.map((couple) => couple.names).join(", ")}` : null,
          missing.length > 0 ? `Zatím ne: ${missing.map((couple) => couple.names).join(", ")}` : null,
        ]
          .filter(Boolean)
          .join("\n"),
        tag: `csts-deadline-${event.id}`,
        title: `Přihlášky na ${event.title} končí ${day} v ${time}`,
        url: "/info#souteze",
      });
    }

    // Judging tomorrow (in the evening before).
    if (now.minutes >= 17 * 60) {
      for (const item of judgingOf(getLinkedIdt(username), [...weekend, ...later], now.dateKey)) {
        const stateKey = `csts-judging:${item.id}:${username}`;

        if (item.date !== tomorrow || readPushState(stateKey)) {
          continue;
        }

        writePushState(stateKey, new Date().toISOString());
        await sendToUsers([username], {
          body: `${item.title}${item.city ? `, ${item.city}` : ""} · ${item.roles.join(", ")}`,
          tag: `csts-judging-${item.id}`,
          title: "Zítra porotuješ",
          url: "/info#souteze",
        });
      }
    }
  }
}

// --- The account's calendar (iCalendar, subscribed to by a secret link) ---

// The account's secret for its calendars; `calendarOwner` is the other way.
export function calendarToken(username: string) {
  const key = normalizeUsername(username);
  const row = getDb().prepare("SELECT token FROM csts_calendars WHERE username = ?").get(key) as { token: string } | undefined;
  const token = row?.token ?? randomBytes(18).toString("base64url");

  if (!row) {
    getDb().prepare("INSERT INTO csts_calendars (username, token, created_at) VALUES (?, ?, ?)").run(key, token, new Date().toISOString());
  }

  return token;
}

export function calendarOwner(token: string) {
  const row = getDb().prepare("SELECT username FROM csts_calendars WHERE token = ?").get(token) as { username: string } | undefined;

  return row?.username ?? null;
}

export function calendarBase() {
  return (process.env.PUBLIC_WEB_URL ?? "https://sal.tkkoskovi.cz").replace(/\/$/, "");
}

const calendarUrl = (username: string) => `${calendarBase()}/api/souteze/kalendar/${calendarToken(username)}`;

// Where the account dances itself and where it judges, for its calendar.
export function ownCompetitions(username: string) {
  const data = getWeekendCompetitions(username);
  const own = ownCompetitorIds(username);

  return {
    competitions: [...data.events, ...data.upcoming].flatMap((event) => {
      const couples = event.couples.filter((couple) => own.has(couple.id));
      return couples.length > 0 ? [{ couples, event }] : [];
    }),
    judging: data.judging,
  };
}

export function allCompetitions() {
  const data = getWeekendCompetitions();

  return new Map([...data.events, ...data.upcoming].map((event) => [event.id, event]));
}

export function icsText(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

// The own couple's and the favourites' competitions and the judging, as all
// day events; null for an unknown link.
export function getCalendarIcs(token: string) {
  const row = getDb().prepare("SELECT username FROM csts_calendars WHERE token = ?").get(token) as { username: string } | undefined;

  if (!row) {
    return null;
  }

  const data = getWeekendCompetitions(row.username);
  const watched = defaultFollowed(row.username);
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const day = (key: string) => key.replace(/-/g, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//TK Koskovi//Souteze//CS", "CALSCALE:GREGORIAN", "X-WR-CALNAME:Soutěže TK Koškovi"];
  const add = (uid: string, from: string, to: string, summary: string, place: string, description: string, url: string) => {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${uid}@sal.tkkoskovi.cz`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${day(from)}`,
      `DTEND;VALUE=DATE:${day(addDays(to, 1))}`,
      `SUMMARY:${icsText(summary)}`,
      ...(place ? [`LOCATION:${icsText(place)}`] : []),
      ...(description ? [`DESCRIPTION:${icsText(description)}`] : []),
      `URL:${url}`,
      "END:VEVENT",
    );
  };

  for (const event of [...data.events, ...data.upcoming]) {
    const couples = event.couples.filter((couple) => watched.has(couple.id));

    if (couples.length > 0) {
      add(
        `csts-${event.id}`,
        event.dateFrom,
        event.dateTo,
        `Soutěž: ${event.title}`,
        event.city,
        couples.map((couple) => `${couple.names}: ${couple.categories.join(", ")}`).join("\n"),
        event.link,
      );
    }
  }

  for (const item of data.judging) {
    add(`csts-judging-${item.id}`, item.date, item.date, `${item.roles.join(", ")}: ${item.title}`, item.city, "", item.link);
  }

  lines.push("END:VCALENDAR");
  // Lines of an iCalendar end with CRLF.
  return `${lines.join("\r\n")}\r\n`;
}

// --- Live Activity on a trainer's iPhone on the day of a competition ---
// From 7:00 on a competition day, an iPhone whose account follows couples
// other than its own (a trainer: bells or favourites) shows the day on the
// lock screen and in the Dynamic Island: the latest result, what is on, how
// many of the categories are over. It ends after the last one (at 22:00 at
// the latest). The app reports the token of each running one
// (/api/souteze/aktivita).

type LiveState = CompetitionActivityPush["contentState"];

function liveStateOf(username: string, event: WeekendEvent, today: string): LiveState | null {
  const own = ownCompetitorIds(username);
  const followed = new Set(event.following.filter((id) => !own.has(id)));
  const categories = event.categories.filter(
    (category) => category.date === today && category.entries.some((entry) => followed.has(entry.id) && !entry.excused),
  );

  if (categories.length === 0) {
    return null;
  }

  const lineOf = (category: WeekendCategory) =>
    category.entries
      .filter((entry) => followed.has(entry.id) && !entry.excused)
      .map((entry) => `${category.label} · ${entry.names}: ${entry.summary}`);
  const done = categories
    .filter((category) => category.status === "done")
    .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
  const waiting = categories.filter((category) => category.status !== "done");
  const latest = done[0]?.entries.find((entry) => followed.has(entry.id) && !entry.excused);
  const next = waiting[0];

  return {
    done: done.length,
    headline: latest
      ? `${latest.names}: ${latest.summary}`
      : next?.status === "running" || next?.status === "finished"
        ? `Probíhá ${next.label}`
        : next?.checkInEnd
          ? `${next.label} · prezence do ${next.checkInEnd}`
          : `Dnes ${categories.length} ${categories.length === 1 ? "kategorie" : categories.length < 5 ? "kategorie" : "kategorií"}`,
    // What is on and next, then the latest results.
    lines: [...waiting.flatMap(lineOf), ...done.flatMap(lineOf)].slice(0, 4).map((line) => line.slice(0, 100)),
    total: categories.length,
  };
}

const liveJob = globalThis as typeof globalThis & { __cstsLiveRunning?: boolean };

export async function runCstsLive() {
  if (!getRelayUrl() || liveJob.__cstsLiveRunning) {
    return;
  }

  liveJob.__cstsLiveRunning = true;

  try {
    await updateLiveActivities();
  } finally {
    liveJob.__cstsLiveRunning = false;
  }
}

async function updateLiveActivities() {
  const db = getDb();
  const now = pragueNow();
  const today = now.dateKey;
  const nowSeconds = Math.floor(Date.now() / 1000);

  // Activities of past days are over (Apple ends them after 8 hours anyway).
  db.prepare("DELETE FROM csts_activities WHERE created_at < ?").run(new Date(Date.now() - 20 * 60 * 60_000).toISOString());

  const starters = new Map<string, string[]>();

  for (const row of db
    .prepare("SELECT username, csts_live_token FROM native_push_devices WHERE platform = 'ios' AND username IS NOT NULL AND csts_live_token IS NOT NULL")
    .all() as Array<{ csts_live_token: string; username: string }>) {
    starters.set(row.username, [...(starters.get(row.username) ?? []), row.csts_live_token]);
  }

  const running = db.prepare("SELECT token, username, event_id FROM csts_activities").all() as Array<{
    event_id: number;
    token: string;
    username: string;
  }>;

  for (const username of new Set([...starters.keys(), ...running.map((row) => row.username)])) {
    const data = getWeekendCompetitions(username);

    for (const event of data.events.filter((item) => item.dateFrom <= today && item.dateTo >= today)) {
      const state = liveStateOf(username, event, today);
      const key = `csts-live:${event.id}:${today}:${username}`;
      const sent = readPushState(key);

      if (!state || sent === "ended") {
        continue;
      }

      const finished = state.done >= state.total;
      const text = JSON.stringify(state);

      if (!sent) {
        const tokens = starters.get(username) ?? [];

        if (finished || tokens.length === 0 || now.minutes < 7 * 60 || now.minutes >= 21 * 60) {
          continue;
        }

        writePushState(key, text);
        const results = await sendThroughRelay(
          tokens.map((token) => ({ platform: "ios-live" as const, token })),
          {
            activity: {
              alert: true,
              attributes: { city: event.city, eventId: event.id, title: event.title },
              contentState: state,
              event: "start",
              type: "CompetitionActivityAttributes",
            },
            body: state.headline,
            title: `Dnes soutěží: ${event.title}`,
          },
        );

        for (const token of tokens) {
          if (results.get(token) === "gone") {
            db.prepare("UPDATE native_push_devices SET csts_live_token = NULL WHERE csts_live_token = ?").run(token);
          }
        }

        continue;
      }

      const late = now.minutes >= 22 * 60;

      if (sent === text && !late) {
        continue;
      }

      const end = finished || late;
      writePushState(key, end ? "ended" : text);
      const tokens = running.filter((row) => row.username === username && row.event_id === event.id).map((row) => row.token);

      if (tokens.length === 0) {
        continue;
      }

      const results = await sendThroughRelay(
        tokens.map((token) => ({ platform: "ios-activity" as const, token })),
        {
          activity: {
            contentState: state,
            // Stays on the lock screen for an hour after the last result.
            ...(end ? { dismissalDate: nowSeconds + 60 * 60 } : {}),
            event: end ? "end" : "update",
            type: "CompetitionActivityAttributes",
          },
          body: state.headline,
          title: event.title,
        },
      );

      for (const token of tokens) {
        if (end || results.get(token) === "gone") {
          db.prepare("DELETE FROM csts_activities WHERE token = ?").run(token);
        }
      }
    }
  }
}

// The token of a Live Activity the app shows (to update and end it).
export function saveLiveActivity(username: string, eventId: number, token: string) {
  const key = normalizeUsername(username);
  const db = getDb();
  db.prepare(
    `INSERT INTO csts_activities (token, username, event_id, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(token) DO UPDATE SET username = excluded.username, event_id = excluded.event_id`,
  ).run(token, key, eventId, new Date().toISOString());
  // A handful per account at most.
  db.prepare(
    `DELETE FROM csts_activities WHERE username = ? AND token NOT IN
       (SELECT token FROM csts_activities WHERE username = ? ORDER BY created_at DESC LIMIT 6)`,
  ).run(key, key);
}

// --- The couple's diary: its competitions, and sending results to trainers ---

// "Dospělí C STT" → stt; single dances by the dance.
function diaryStyleOf(label: string): "stt" | "lat" | "both" | "none" {
  if (/\b(KOMB|10T)\b/.test(label)) {
    return "both";
  }

  if (/\bLAT\b/.test(label) || /Cha-cha|Rumba|Samba|Paso doble|Jive/.test(label)) {
    return "lat";
  }

  if (/\bSTT\b/.test(label) || /Waltz|Tango|Valčík|Slowfox|Quickstep/.test(label)) {
    return "stt";
  }

  return "none";
}

function roundsText(count: number) {
  return `${count} ${count === 1 ? "kolo" : count >= 2 && count <= 4 ? "kola" : "kol"}`;
}

// A competition of a linked member's couple goes to the couple's diary
// (once: both partners linked write the same entry).
function writeCompetitionDiary(event: StoredEvent, category: StoredCategory, rows: CompetitionResultRow[], preliminary: boolean) {
  if (preliminary || rows.length === 0) {
    return;
  }

  for (const link of allLinks()) {
    const own = ownCompetitorIds(link.username);
    const row = rows.find((candidate) => own.has(candidate.id));
    const couple = row ? getOwnCouple(link.username) : null;

    if (!row || !couple) {
      continue;
    }

    const rounds = row.rounds.length > 0 ? row.rounds : row.lastRound ? [row.lastRound] : [];

    addEntry(couple, link.username, {
      date: category.date,
      intensity: 0,
      kind: "soutez",
      // About 10 minutes danced in a round (can be changed in the diary).
      minutes: Math.max(1, rounds.length) * 10,
      note: [
        [event.title, event.city].filter(Boolean).join(", "),
        `${category.label}: ${resultSentence(row)}`,
        rounds.length > 0 ? `Tančili ${roundsText(rounds.length)}: ${rounds.join(" → ")}` : "",
        `Na startu ${rows.length}.`,
        "Zapsáno automaticky z výsledků ČSTS.",
      ]
        .filter(Boolean)
        .join("\n"),
      source: `csts|${category.id}|${row.id}`,
      style: diaryStyleOf(category.label),
    });
  }
}

function syncCompetitionDiaries() {
  if (allLinks().length === 0) {
    return;
  }

  for (const item of readCache<StoredCalendar>(`cal:${weekendWindow().from}`)?.data.events ?? []) {
    const event = readCache<StoredEvent>(`event:${item.id}`)?.data;

    for (const category of event?.categories ?? []) {
      const result = readCache<StoredResult>(`result:${category.id}`)?.data;

      if (event && result) {
        writeCompetitionDiary(event, category, result.rows, result.preliminary);
      }
    }
  }
}

// The own couple's results at a competition to the trainers chosen in its
// diary (to their phones; the diary has them anyway). A string: what is
// wrong; otherwise the message for the dancer.
export async function sendResultsToTrainers(username: string, eventId: number, note = "") {
  const couple = getOwnCouple(username);

  if (!couple) {
    return { error: "Deník a trenéři jsou jen pro pár – přidej partnera v Účtu." };
  }

  const trainers = getChosenTrainers(couple.key);

  if (trainers.length === 0) {
    return { error: "Nejdřív si v Deníku vyber trenéry." };
  }

  const data = getWeekendCompetitions(username);
  const event = [...data.events, ...data.upcoming].find((item) => item.id === eventId);
  const own = ownCompetitorIds(username);
  const lines = (event?.categories ?? [])
    .filter((category) => category.status === "done")
    .flatMap((category) =>
      category.entries
        .filter((entry) => own.has(entry.id) && !entry.excused)
        .map((entry) => `${category.label}: ${entry.summary}`),
    );

  if (!event || lines.length === 0) {
    return { error: "U téhle soutěže zatím nemáš výsledek." };
  }

  const message = note.replace(/\s+/g, " ").trim().slice(0, 300);
  await sendToUsers(
    trainers.map((trainer) => trainer.username),
    {
      body: [...lines, message ? `„${message}“` : ""].filter(Boolean).join("\n"),
      tag: `csts-trainer-${eventId}`,
      title: `${couple.name} · ${event.title}`,
      url: `/denik?par=${encodeURIComponent(couple.key)}`,
    },
  );

  return {
    message: `Posláno: ${trainers.map((trainer) => trainer.name).join(", ")}. Výsledek mají i v deníku.`,
  };
}
