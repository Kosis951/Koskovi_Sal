import { createNameLookup, normalizeUsername } from "@/lib/auth";
import { getDb } from "@/lib/db";

// Events people add to their calendar (a competition, a workshop elsewhere…).
// Each is there once with the list of those who go; `source` ("csts:123")
// says it is a known competition, so it cannot be there twice.
export type SharedEvent = {
  dateFrom: string;
  dateTo: string;
  end: string | null;
  id: number;
  link: string | null;
  // The viewer goes.
  mine: boolean;
  people: string[];
  place: string;
  source: string | null;
  start: string | null;
  title: string;
};

export type NewSharedEvent = Pick<SharedEvent, "dateFrom" | "dateTo" | "end" | "link" | "place" | "source" | "start" | "title">;

type Row = {
  date_from: string;
  date_to: string;
  end: string | null;
  id: number;
  link: string | null;
  place: string;
  source: string | null;
  start: string | null;
  title: string;
};

// The events that are not over before `from`.
export function getSharedEvents(username: string, from: string): SharedEvent[] {
  const db = getDb();
  const own = normalizeUsername(username);
  const names = createNameLookup();
  const people = new Map<number, string[]>();

  for (const row of db
    .prepare(
      `SELECT people.event_id, people.account FROM calendar_event_people people
       JOIN calendar_events events ON events.id = people.event_id WHERE events.date_to >= ? ORDER BY people.added_at`,
    )
    .all(from) as Array<{ account: string; event_id: number }>) {
    people.set(row.event_id, [...(people.get(row.event_id) ?? []), row.account]);
  }

  return (db.prepare("SELECT * FROM calendar_events WHERE date_to >= ? ORDER BY date_from, start, title").all(from) as Row[]).map((row) => {
    const accounts = people.get(row.id) ?? [];

    return {
      dateFrom: row.date_from,
      dateTo: row.date_to,
      end: row.end,
      id: row.id,
      link: row.link,
      mine: accounts.includes(own),
      people: accounts.map((account) => names.fullName(account)),
      place: row.place,
      source: row.source,
      start: row.start,
      title: row.title,
    };
  });
}

const same = (value: string) => value.replace(/\s+/g, " ").trim().toLowerCase();

// Adds the person to the event; the event itself is made only when there is
// none like it (the same source, or the same name on the same days and time).
export function addSharedEvent(username: string, event: NewSharedEvent) {
  const db = getDb();

  return db.transaction(() => {
    const existing = (db.prepare("SELECT * FROM calendar_events WHERE date_from = ? AND date_to = ?").all(event.dateFrom, event.dateTo) as Row[]).find(
      (row) =>
        event.source !== null || row.source !== null
          ? row.source === event.source
          : same(row.title) === same(event.title) && row.start === event.start && row.end === event.end,
    );
    const bySource = event.source
      ? (db.prepare("SELECT * FROM calendar_events WHERE source = ?").get(event.source) as Row | undefined)
      : undefined;
    const found = bySource ?? existing;
    const id =
      found?.id ??
      Number(
        db
          .prepare(
            `INSERT INTO calendar_events (source, title, place, date_from, date_to, start, "end", link, created_by, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            event.source,
            event.title,
            event.place,
            event.dateFrom,
            event.dateTo,
            event.start,
            event.end,
            event.link,
            normalizeUsername(username),
            new Date().toISOString(),
          ).lastInsertRowid,
      );

    joinSharedEvent(username, id);

    return { id, joined: Boolean(found) };
  })();
}

export function joinSharedEvent(username: string, id: number) {
  const db = getDb();

  if (!db.prepare("SELECT 1 FROM calendar_events WHERE id = ?").get(id)) {
    return false;
  }

  db.prepare("INSERT OR IGNORE INTO calendar_event_people (event_id, account, added_at) VALUES (?, ?, ?)").run(
    id,
    normalizeUsername(username),
    new Date().toISOString(),
  );

  return true;
}

// An event nobody goes to any more is gone.
export function leaveSharedEvent(username: string, id: number) {
  const db = getDb();

  return db.transaction(() => {
    const left = db.prepare("DELETE FROM calendar_event_people WHERE event_id = ? AND account = ?").run(id, normalizeUsername(username)).changes > 0;

    db.prepare("DELETE FROM calendar_events WHERE id = ? AND NOT EXISTS (SELECT 1 FROM calendar_event_people WHERE event_id = ?)").run(id, id);

    return left;
  })();
}
