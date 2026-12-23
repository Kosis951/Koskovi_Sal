import { getDb } from "@/lib/db";
import { readPushState, sendToTopic, writePushState } from "@/lib/push";

// The club's couples at international competitions of the World DanceSport
// Federation, from its public pages (worlddancesport.org; its API needs a
// federation's login). The pages are read slowly by a background job and
// kept in the database; the apps only read that copy.
//
// Order of work: the calendar of the next weeks → each event's competitions →
// who has entered each of them (names and country). Czech couples with a
// dancer of the club (known from the ČSTS competitions, csts.ts) are kept,
// and their own pages are then read every day: their entries ("Registered")
// and results, which also send the notification ("results").

const base = "https://www.worlddancesport.org";
const userAgent = "TK-Koskovi-Sal/1.0 (+https://sal.tkkoskovi.cz)";
// One page at a time, no more often than this.
const requestGapMs = 20_000;
const failureBackoffMs = 30 * 60_000;
// Entries are usually published a few weeks before the competition.
const lookAheadDays = 35;
const country = "CZE";

// --- What is kept (table wdsf_cache) ---

type StoredCalendarEvent = { dateFrom: string; dateTo: string; id: number; path: string };
type StoredParticipant = { coupleId: number; names: string[]; path: string };
// rank null: entered, not danced yet.
type StoredResult = { competitionId: number; date: string; discipline: string; event: string; category: string; location: string; path: string; rank: string | null };

// --- What the apps get (with GET /api/souteze) ---

export type InternationalEvent = {
  city: string;
  couples: Array<{
    categories: Array<{ date: string; label: string; link: string; rank: string | null }>;
    id: number;
    link: string;
    names: string;
  }>;
  dateFrom: string;
  dateTo: string;
  id: string;
  link: string;
  title: string;
};

// --- Cache ---

function readCache<T>(key: string): { data: T; fetchedAt: number } | null {
  const row = getDb().prepare("SELECT data, fetched_at FROM wdsf_cache WHERE key = ?").get(key) as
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
      `INSERT INTO wdsf_cache (key, data, fetched_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET data = excluded.data, fetched_at = excluded.fetched_at`,
    )
    .run(key, JSON.stringify(data), new Date().toISOString());
}

function isFresh(entry: { fetchedAt: number } | null, maxAgeMs: number) {
  return entry !== null && Date.now() - entry.fetchedAt < maxAgeMs;
}

// --- Dates ---

function today() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" }).format(new Date());
}

function addDays(dateKey: string, days: number) {
  const date = new Date(`${dateKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);

  return date.toISOString().slice(0, 10);
}

const months = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

// "17 January 2027" → "2027-01-17"
function parseDate(text: string) {
  const match = /(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/.exec(text);
  const month = match ? months.indexOf(match[2].toLowerCase()) : -1;

  return match && month >= 0 ? `${match[3]}-${String(month + 1).padStart(2, "0")}-${match[1].padStart(2, "0")}` : "";
}

// "15012027" → "2027-01-15"
function slugDate(text: string) {
  return `${text.slice(4, 8)}-${text.slice(2, 4)}-${text.slice(0, 2)}`;
}

// --- Reading the pages ---

function decode(text: string) {
  return text
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

// Events of a month: "/Events/Wuppertal-Germany-15012027-17012027-8787".
export function parseCalendar(html: string): StoredCalendarEvent[] {
  const events = new Map<number, StoredCalendarEvent>();

  for (const match of html.matchAll(/href="(\/Events\/[^"]+?-(\d{8})(?:-(\d{8}))?-(\d+))(?:#[^"]*)?"/g)) {
    const id = Number(match[4]);
    const dateFrom = slugDate(match[2]);
    const dateTo = match[3] ? slugDate(match[3]) : dateFrom;
    const known = events.get(id);

    events.set(id, {
      dateFrom: known && known.dateFrom < dateFrom ? known.dateFrom : dateFrom,
      dateTo: known && known.dateTo > dateTo ? known.dateTo : dateTo,
      id,
      path: known?.path ?? decode(match[1]),
    });
  }

  return [...events.values()];
}

// The competitions of an event: "/Competitions/Detail/Open-Wuppertal-Youth-Standard-67673".
export function parseEvent(html: string) {
  return [...new Set([...html.matchAll(/href="\/Competitions\/Detail\/([^"]+-\d+)"/g)].map((match) => decode(match[1])))];
}

// Who has entered: only the Czech couples are kept.
export function parseParticipants(html: string): StoredParticipant[] {
  const body = /<tbody>([\s\S]*?)<\/tbody>/.exec(html)?.[1] ?? "";

  return [...body.matchAll(/<tr[\s\S]*?<\/tr>/g)].flatMap(([row]) => {
    const couple = /href="(\/Couples\/[^"]+-(\d+))"/.exec(row);
    const nation = /ranking__country">\s*([A-Z]{3})/.exec(row)?.[1];
    const names = [...row.matchAll(/href="\/Athletes\/[^"]+">([^<]+)<\/a>/g)].map((match) => decode(match[1]));

    return couple && nation === country && names.length > 0 ? [{ coupleId: Number(couple[2]), names, path: decode(couple[1]) }] : [];
  });
}

// A couple's competitions: entered ("Registered") and danced (with the rank).
export function parseCouple(html: string): StoredResult[] {
  const table = /js-ranking-table[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/.exec(html)?.[1] ?? "";

  return [...table.matchAll(/<tr[\s\S]*?<\/tr>/g)].flatMap(([row]) => {
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((match) => match[1]);
    const link = /href="\/Competitions\/[A-Za-z]+\/([^"]+-(\d+))"/.exec(row);
    const isRegistered = /colspan="2"/.test(row);
    const rest = isRegistered ? cells.slice(1) : cells.slice(2);
    const date = parseDate(decode(rest[0] ?? ""));

    if (!link || !date) {
      return [];
    }

    const rank = isRegistered ? null : decode(cells[0] ?? "") || "–";

    return [
      {
        category: decode(rest[3] ?? ""),
        competitionId: Number(link[2]),
        date,
        discipline: decode(rest[2] ?? ""),
        event: decode(rest[1] ?? ""),
        location: decode(rest[4] ?? ""),
        path: `/Competitions/Ranking/${decode(link[1])}`,
        rank,
      },
    ];
  });
}

// --- The job (every 20 seconds from instrumentation-node.ts) ---

type JobState = { failedAt: Map<string, number>; nextAt: number; running: boolean };
type Task = { key: string; run: () => Promise<void> };

const globalJob = globalThis as typeof globalThis & { __wdsfJob?: JobState };
const job: JobState = (globalJob.__wdsfJob ??= { failedAt: new Map(), nextAt: 0, running: false });

async function fetchPage(path: string) {
  job.nextAt = Date.now() + requestGapMs;

  const response = await fetch(`${base}${encodeURI(path)}`, {
    cache: "no-store",
    headers: { Accept: "text/html", "User-Agent": userAgent },
    signal: AbortSignal.timeout(30_000),
  });

  if (response.status === 429 || response.status === 503) {
    job.nextAt = Date.now() + 15 * 60_000;
    throw new Error(`WDSF ${path}: HTTP ${response.status}, další pokus za 15 min`);
  }

  // Entries not published yet, or the page is gone.
  if (response.status === 404) {
    return "";
  }

  if (!response.ok) {
    throw new Error(`WDSF ${path}: HTTP ${response.status}`);
  }

  return response.text();
}

// `clubDancers`: the club's dancers (csts.ts, dancerKey); `dancerKey` makes
// the same key of a name.
export async function runWdsfCheck(clubDancers: () => Set<string>, dancerKey: (name: string) => string) {
  if (process.env.WDSF_RESULTS === "off" || job.running || Date.now() < job.nextAt) {
    return;
  }

  job.running = true;

  try {
    findCouples(clubDancers(), dancerKey);

    const task = nextTask();

    if (task) {
      try {
        await task.run();
        job.failedAt.delete(task.key);
      } catch (error) {
        job.failedAt.set(task.key, Date.now());
        console.error("[wdsf]", error instanceof Error ? error.message : error);
      }
    }
  } finally {
    job.running = false;
  }
}

// The Czech couples entered somewhere with a dancer of the club.
function findCouples(dancers: Set<string>, dancerKey: (name: string) => string) {
  if (dancers.size === 0) {
    return;
  }

  const rows = getDb().prepare("SELECT data FROM wdsf_cache WHERE key LIKE 'entries:%'").all() as Array<{ data: string }>;
  const known = new Set(
    (getDb().prepare("SELECT couple_id FROM wdsf_couples").all() as Array<{ couple_id: number }>).map((row) => row.couple_id),
  );
  const insert = getDb().prepare("INSERT OR IGNORE INTO wdsf_couples (couple_id, path, names, found_at) VALUES (?, ?, ?, ?)");

  for (const row of rows) {
    let participants: StoredParticipant[] = [];

    try {
      participants = JSON.parse(row.data) as StoredParticipant[];
    } catch {
      continue;
    }

    for (const couple of participants) {
      if (!known.has(couple.coupleId) && couple.names.some((name) => dancers.has(dancerKey(name)))) {
        known.add(couple.coupleId);
        insert.run(couple.coupleId, couple.path, couple.names.join(" & "), new Date().toISOString());
      }
    }
  }
}

function clubCouples() {
  return getDb().prepare("SELECT couple_id, path, names FROM wdsf_couples").all() as Array<{
    couple_id: number;
    names: string;
    path: string;
  }>;
}

function nextTask(): Task | null {
  const now = today();
  const until = addDays(now, lookAheadDays);
  const candidates: Array<Task & { priority: number }> = [];
  const recentlyFailed = (key: string) => Date.now() - (job.failedAt.get(key) ?? 0) < failureBackoffMs;

  // The couples' own pages: every 12 hours, around their competitions every
  // half an hour (results).
  for (const couple of clubCouples()) {
    const key = `couple:${couple.couple_id}`;
    const stored = readCache<StoredResult[]>(key);
    const isCompeting = (stored?.data ?? []).some((item) => item.rank === null && item.date >= addDays(now, -2) && item.date <= now);

    if (!isFresh(stored, isCompeting ? 30 * 60_000 : 12 * 60 * 60_000)) {
      candidates.push({ key, priority: stored ? (isCompeting ? 1 : 5) : 2, run: () => loadCouple(key, couple) });
    }
  }

  // The calendar of the months of the next weeks.
  const monthKeys = [...new Set([now, addDays(now, lookAheadDays)].map((date) => date.slice(0, 7)))];
  const events: StoredCalendarEvent[] = [];

  for (const month of monthKeys) {
    const key = `calendar:${month}`;
    const stored = readCache<StoredCalendarEvent[]>(key);

    events.push(...(stored?.data ?? []));

    if (!isFresh(stored, 24 * 60 * 60_000)) {
      candidates.push({ key, priority: stored ? 6 : 0, run: () => loadCalendar(key, month) });
    }
  }

  // Each event's competitions, then who has entered them.
  for (const event of events.filter((item) => item.dateTo >= now && item.dateFrom <= until)) {
    const key = `event:${event.id}`;
    const stored = readCache<string[]>(key);

    if (!isFresh(stored, 3 * 24 * 60 * 60_000)) {
      candidates.push({ key, priority: stored ? 7 : 3, run: () => loadEvent(key, event.path) });
    }

    const isSoon = event.dateFrom <= addDays(now, 7);

    for (const slug of stored?.data ?? []) {
      const entriesKey = `entries:${slug.split("-").at(-1)}`;
      const entries = readCache<StoredParticipant[]>(entriesKey);

      if (!isFresh(entries, (isSoon ? 12 : 24) * 60 * 60_000)) {
        candidates.push({ key: entriesKey, priority: entries ? 8 : 4, run: () => loadEntries(entriesKey, slug) });
      }
    }
  }

  return candidates.filter((task) => !recentlyFailed(task.key)).sort((a, b) => a.priority - b.priority)[0] ?? null;
}

async function loadCalendar(key: string, month: string) {
  const html = await fetchPage(`/Calendar/Competitions?Month=${Number(month.slice(5, 7))}&Year=${month.slice(0, 4)}`);

  writeCache(key, parseCalendar(html));
  pruneCache();
}

async function loadEvent(key: string, path: string) {
  writeCache(key, parseEvent(await fetchPage(path)));
}

async function loadEntries(key: string, slug: string) {
  writeCache(key, parseParticipants(await fetchPage(`/Competitions/Participants/${slug}`)));
}

async function loadCouple(key: string, couple: { couple_id: number; names: string; path: string }) {
  const html = await fetchPage(couple.path);
  const results = parseCouple(html);

  writeCache(key, results);
  await notifyResults(couple, results);
}

// What is older than any competition still shown.
function pruneCache() {
  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60_000).toISOString();
  getDb().prepare("DELETE FROM wdsf_cache WHERE fetched_at < ? AND key NOT LIKE 'couple:%'").run(cutoff);
}

// One notification for each result of a couple, in the first days after it.
async function notifyResults(couple: { couple_id: number; names: string }, results: StoredResult[]) {
  for (const item of results.filter((result) => result.rank !== null && result.date >= addDays(today(), -3))) {
    const stateKey = `wdsf:${couple.couple_id}:${item.competitionId}`;

    if (readPushState(stateKey)) {
      continue;
    }

    writePushState(stateKey, new Date().toISOString());
    await sendToTopic("results", {
      body: `${couple.names}: ${item.rank === "–" ? "bez umístění" : `${item.rank} místo`}`,
      tag: `wdsf-${item.competitionId}`,
      title: `${categoryLabel(item)} · WDSF ${item.event} ${item.location.split(",")[0]}`,
      url: "/info#souteze",
    });
  }
}

function categoryLabel(item: Pick<StoredResult, "category" | "discipline">) {
  return [item.category, item.discipline].filter(Boolean).join(" ");
}

// --- For the apps ---

// The club's couples at international competitions: the next weeks and the
// last two weeks (results).
export function getInternationalEvents(): InternationalEvent[] {
  const now = today();
  const from = addDays(now, -14);
  const items = clubCouples().flatMap((couple) =>
    (readCache<StoredResult[]>(`couple:${couple.couple_id}`)?.data ?? [])
      .filter((item) => item.date >= from)
      .map((item) => ({ couple, item })),
  );
  const events: Array<InternationalEvent & { names: Set<string> }> = [];

  for (const { couple, item } of items.sort((a, b) => a.item.date.localeCompare(b.item.date))) {
    // One place within a few days is one event.
    let event = events.find((candidate) => candidate.city === item.location && item.date <= addDays(candidate.dateTo, 3));

    if (!event) {
      event = {
        city: item.location,
        couples: [],
        dateFrom: item.date,
        dateTo: item.date,
        id: `${item.location}|${item.date}`,
        link: `${base}${encodeURI(item.path)}`,
        names: new Set(),
        title: "",
      };
      events.push(event);
    }

    event.dateTo = item.date > event.dateTo ? item.date : event.dateTo;
    event.names.add(item.event);

    let entry = event.couples.find((candidate) => candidate.id === couple.couple_id);

    if (!entry) {
      entry = { categories: [], id: couple.couple_id, link: `${base}${encodeURI(couple.path)}`, names: couple.names };
      event.couples.push(entry);
    }

    entry.categories.push({ date: item.date, label: categoryLabel(item), link: `${base}${encodeURI(item.path)}`, rank: item.rank });
  }

  return events.map(({ names, ...event }) => ({ ...event, title: `WDSF ${[...names].filter(Boolean).join(", ")}`.trim() }));
}
