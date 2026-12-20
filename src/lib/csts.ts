import { getDb } from "@/lib/db";
import { normalizeUsername } from "@/lib/auth";
import { readPushState, sendToTopic, sendToUsers, writePushState } from "@/lib/push";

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
  couplesOrDuos?: Array<{ name1?: string; name2?: string; surname1?: string; surname2?: string }>;
  persons?: Array<{ name?: string; surname?: string }>;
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

type StoredEntry = { competitionId: number; competitorId: number; excused: boolean; names: string };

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

// The account's link to a ČSTS member.
export type CompetitionMe = {
  idt: number;
  name: string | null;
  state: "linked" | "notFound" | "pending";
};

export type WeekendCompetitions = {
  // Signed in, so it may follow couples.
  canFollow: boolean;
  events: WeekendEvent[];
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

type StoredAthlete = { competitorIds: number[]; found: boolean; idt: number; name: string };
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

  return {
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

  type RawAthlete = { name?: string; rankingPoints?: Array<{ competitorId?: number }> };
  const athlete = data === notFound ? undefined : unwrapList<RawAthlete>(data)[0];

  writeCache(key, {
    competitorIds: [...new Set((athlete?.rankingPoints ?? []).map((item) => item.competitorId ?? 0))].filter(Boolean),
    found: Boolean(athlete),
    idt,
    name: athlete?.name ?? "",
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

  for (const link of allLinks()) {
    if (!followers.has(link.username)) {
      followers.set(link.username, new Set(readCache<StoredAthlete>(`athlete:${link.idt}`)?.data.competitorIds ?? []));
    }
  }

  return followers;
}

// --- Requests to ČSTS (one at a time, shared by every copy of this module) ---

type JobState = { failedAt: Map<string, number>; nextAt: number; running: boolean };

const globalJob = globalThis as typeof globalThis & { __cstsJob?: JobState };
const job: JobState = (globalJob.__cstsJob ??= { failedAt: new Map(), nextAt: 0, running: false });

const notFound = Symbol("notFound");

async function fetchCsts<T>(path: string): Promise<T | null>;
async function fetchCsts<T>(path: string, options: { allowNotFound: true }): Promise<T | typeof notFound | null>;
async function fetchCsts<T>(path: string, { allowNotFound = false } = {}): Promise<T | typeof notFound | null> {
  job.nextAt = Date.now() + requestGapMs;

  const response = await fetch(`${apiBase}${path}`, {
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
    throw new Error(`ČSTS ${path}: HTTP ${response.status}`);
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

  try {
    await task.run();
    job.failedAt.delete(task.key);
  } catch (error) {
    job.failedAt.set(task.key, Date.now());
    console.error("[csts]", error instanceof Error ? error.message : error);
  } finally {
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
  const { from, to } = weekendWindow();
  const now = pragueNow();
  const isDaytime = now.minutes >= 7 * 60 && now.minutes < 23 * 60;
  const calendarKey = `cal:${from}`;
  const calendar = readCache<StoredCalendar>(calendarKey);
  const candidates: Array<Task & { priority: number }> = [];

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

      if (!stored || (!isOver && !isFresh(stored, 3 * 60 * 60_000))) {
        candidates.push({ key, priority: stored ? 5 : 2, run: () => loadEntries(key, event.id, competitionId) });
      }
    }

    const ours = entries.filter((entry) => !entry.excused);

    // Nobody from the club (or not known yet): nothing more to ask about.
    if (ours.length === 0) {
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

    let hasOurs = false;

    for (const competitionId of event.competitionIds) {
      const key = `entries:${event.id}:${competitionId}`;
      const stored = readCache<StoredEntry[]>(key);
      hasOurs ||= (stored?.data ?? []).some((entry) => !entry.excused);

      if (!isFresh(stored, 12 * 60 * 60_000)) {
        candidates.push({ key, priority: stored ? 10 : 8, run: () => loadEntries(key, event.id, competitionId) });
      }
    }

    const eventKey = `event:${event.id}`;
    const stored = readCache<StoredEvent>(eventKey);

    if (hasOurs && !isFresh(stored, 24 * 60 * 60_000)) {
      candidates.push({ key: eventKey, priority: stored ? 10 : 8, run: () => loadEvent(eventKey, event.id) });
    }
  }

  // Linked accounts: their member first of all (just linked), then once a
  // day; where they are officials (only with somebody linked).
  const links = allLinks();

  for (const idt of new Set(links.map((link) => link.idt))) {
    const key = `athlete:${idt}`;
    const stored = readCache<StoredAthlete>(key);

    if (!isFresh(stored, 24 * 60 * 60_000)) {
      candidates.push({ key, priority: stored ? 11 : -1, run: () => loadAthlete(key, idt) });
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

// Only the club's own entries are kept.
async function loadEntries(key: string, eventId: number, eventCompetitionId: number) {
  const data = await fetchCsts<unknown>(`/events/${eventId}/competitors?eventCompetitionId=${eventCompetitionId}`);

  if (data === null) {
    return;
  }

  const entries = unwrapList<RawRegistration>(data)
    .filter((entry) => clubPattern.test(entry.club ?? ""))
    .map((entry) => ({
      competitionId: entry.competitionId,
      competitorId: entry.competitorId,
      excused: entry.registrationState === 0,
      names: registrationNames(entry),
    }));

  writeCache(key, entries satisfies StoredEntry[]);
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

  await notifyResult(event, category, rows);
}

// One notification per category, for all of the club's people in it.
async function notifyResult(event: StoredEvent, category: StoredCategory, rows: CompetitionResultRow[]) {
  const ours = rows.filter((row) => row.ours);
  const stateKey = `csts:${category.id}`;
  const completedAt = Date.parse(category.completedAt ?? "");

  if (
    ours.length === 0 ||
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

  // Those following some of the couples: just about them, to their phones.
  for (const [username, ids] of followersOf(event.id)) {
    const followed = ours.filter((row) => ids.has(row.id));

    if (followed.length > 0) {
      notified.push(username);
      await sendToUsers([username], message(followed));
    }
  }

  // Everybody else who wants all of the club's couples ("results").
  await sendToTopic("results", message(ours), { exceptUsers: notified });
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

export function getWeekendCompetitions(username?: string | null, date = new Date()): WeekendCompetitions {
  const { from, to } = weekendWindow(date);
  const following = getFollowing(username);
  const own = ownCompetitorIds(username);
  const now = pragueNow(date);
  const calendar = readCache<StoredCalendar>(`cal:${from}`);
  const later = readCache<StoredCalendar>("cal:upcoming");
  const stamp = { updatedAt: calendar?.fetchedAt ?? 0 };
  const byDate = (a: WeekendEvent, b: WeekendEvent) =>
    a.dateFrom.localeCompare(b.dateFrom) || a.title.localeCompare(b.title, "cs");
  const events = (calendar?.data.events ?? [])
    .map((item) => buildEvent(item, now, stamp, following, own))
    .filter((event): event is WeekendEvent => event !== null)
    .sort(byDate);
  const upcoming = (later?.data.events ?? [])
    .filter((item) => item.dateFrom > to && item.dateTo >= now.dateKey)
    .map((item) => buildEvent(item, now, stamp, following, own))
    .filter((event): event is WeekendEvent => event !== null)
    .sort(byDate);

  return {
    canFollow: Boolean(username),
    events,
    from,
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
): WeekendEvent | null {
  const entries = item.competitionIds.flatMap(
    (competitionId) => readCache<StoredEntry[]>(`entries:${item.id}:${competitionId}`)?.data ?? [],
  );

  // Nobody from the club, or everybody excused.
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
      const rows = result?.data.rows.map((row) => ({ ...row, final: isFinal(row) })) ?? null;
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
    mine: [...own].some((id) => couples.has(id)),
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
