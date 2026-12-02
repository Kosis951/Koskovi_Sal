import { createNameLookup, normalizeUsername, readStoredAdminUsersSync } from "@/lib/auth";
import { ownPlanLessons } from "@/lib/camp-plan";
import { getCampPlan } from "@/lib/camp-plan-db";
import { formatCampRange, sortedDays } from "@/lib/camps";
import { campTodayKey, getCamp } from "@/lib/camps-db";
import { getDb } from "@/lib/db";
import {
  diaryKinds,
  diaryStats,
  diaryStyles,
  maxDiaryNoteLength,
  type DiaryEntry,
  type DiaryItem,
} from "@/lib/diary";
import { getTrainers } from "@/lib/lessons-db";
import { myLessonKeys } from "@/lib/my-lessons";
import { addDaysToKey, parseSchedule } from "@/lib/public-schedule";
import { getPublicSchedule } from "@/lib/public-schedule-db";
import { getPartnerMap } from "@/lib/partners-db";

// The diary is the couple's: its key is both accounts (normalised, sorted),
// so it comes back when the same two dancers pair up again. Who sees it: the
// two of them and the trainers they chose.

type EntryRow = {
  author: string;
  coach_at: string | null;
  coach_by: string | null;
  coach_note: string;
  couple: string;
  created_at: string;
  date: string;
  edited_at: string | null;
  editors: string;
  id: number;
  intensity: number;
  kind: string;
  minutes: number;
  note: string;
  source: string | null;
  style: string;
};

export type DiaryCouple = { key: string; members: string[]; name: string };

export function coupleKey(left: string, right: string) {
  return [normalizeUsername(left), normalizeUsername(right)].sort().join("|");
}

// The account's couple, or null without an accepted partner.
export function getOwnCouple(username: string): DiaryCouple | null {
  const partner = getPartnerMap().get(normalizeUsername(username));

  return partner ? describe(coupleKey(username, partner), [username, partner]) : null;
}

function describe(key: string, members: string[]): DiaryCouple {
  const names = createNameLookup();

  return { key, members, name: members.map((member) => names.name(member)).join(" a ") };
}

// The couples whose diary the trainer may see (an ended partnership: no more).
export function getStudents(trainer: string): DiaryCouple[] {
  const partners = getPartnerMap();
  const rows = getDb()
    .prepare("SELECT couple FROM diary_trainers WHERE trainer = ?")
    .all(normalizeUsername(trainer)) as { couple: string }[];

  return rows
    .map((row) => row.couple.split("|"))
    .filter(([left, right]) => partners.has(left) && normalizeUsername(partners.get(left) as string) === right)
    .map(([left, right]) => describe(coupleKey(left, right), [displayUsername(left), displayUsername(right)]))
    .sort((left, right) => left.name.localeCompare(right.name, "cs"));
}

function displayUsername(key: string) {
  return readStoredAdminUsersSync().find((user) => !user.deleted && normalizeUsername(user.username) === key)?.username ?? key;
}

// The couple the account may open: its own, or one of its students. Null: no.
export function findCouple(username: string, key: string | null) {
  const own = getOwnCouple(username);

  if (!key || key === own?.key) {
    return own ? { couple: own, isMember: true } : null;
  }

  const student = getStudents(username).find((couple) => couple.key === key);

  return student ? { couple: student, isMember: false } : null;
}

export function getChosenTrainers(key: string) {
  const names = createNameLookup();

  return (getDb().prepare("SELECT trainer FROM diary_trainers WHERE couple = ?").all(key) as { trainer: string }[]).map(
    (row) => ({ name: names.name(row.trainer), username: displayUsername(row.trainer) }),
  );
}

// Accounts with an own lesson calendar.
export async function getTrainerOptions(couple: DiaryCouple) {
  const names = createNameLookup();
  const members = couple.members.map(normalizeUsername);

  return (await getTrainers())
    .filter((trainer) => !members.includes(normalizeUsername(trainer)))
    .map((trainer) => ({ name: names.name(trainer), username: trainer }))
    .sort((left, right) => left.name.localeCompare(right.name, "cs"));
}

export async function setChosenTrainers(couple: DiaryCouple, wanted: string[]) {
  const options = new Set((await getTrainerOptions(couple)).map((option) => normalizeUsername(option.username)));
  const chosen = [...new Set(wanted.map(normalizeUsername))].filter((trainer) => options.has(trainer));
  const db = getDb();

  db.transaction(() => {
    db.prepare("DELETE FROM diary_trainers WHERE couple = ?").run(couple.key);

    for (const trainer of chosen) {
      db.prepare("INSERT INTO diary_trainers (couple, trainer) VALUES (?, ?)").run(couple.key, trainer);
    }
  })();
}

function toEntry(row: EntryRow, members: string[], names = createNameLookup()): DiaryEntry {
  const editors = JSON.parse(row.editors || "[]") as string[];

  return {
    author: row.author,
    authorName: names.name(row.author),
    coachAt: row.coach_at ?? undefined,
    coachName: row.coach_by ? names.name(row.coach_by) : undefined,
    coachNote: row.coach_note ?? "",
    createdAt: row.created_at,
    date: row.date,
    editedAt: row.edited_at ?? undefined,
    editors: editors.map((editor) => names.name(editor)),
    id: row.id,
    intensity: row.intensity,
    isTrainer: !members.some((member) => normalizeUsername(member) === normalizeUsername(row.author)),
    kind: (diaryKinds.find((kind) => kind.value === row.kind)?.value ?? "jine") as DiaryEntry["kind"],
    minutes: row.minutes,
    note: row.note,
    source: row.source ?? undefined,
    style: (diaryStyles.find((style) => style.value === row.style)?.value ?? "none") as DiaryEntry["style"],
  };
}

export function getEntries(couple: DiaryCouple) {
  const names = createNameLookup();

  return (
    getDb()
      .prepare("SELECT * FROM diary_entries WHERE couple = ? ORDER BY date DESC, id DESC LIMIT 600")
      .all(couple.key) as EntryRow[]
  ).map((row) => toEntry(row, couple.members, names));
}

export type DiaryInput = Pick<DiaryEntry, "date" | "intensity" | "kind" | "minutes" | "note" | "source" | "style">;

// What was sent; a string says what is wrong.
export function parseEntry(value: unknown): DiaryInput | string {
  const input = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const date = typeof input.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : "";
  const kind = diaryKinds.find((item) => item.value === input.kind)?.value;
  const style = diaryStyles.find((item) => item.value === input.style)?.value ?? "none";
  const minutes = typeof input.minutes === "number" ? Math.round(input.minutes) : 0;
  const intensity = typeof input.intensity === "number" ? Math.round(input.intensity) : 0;
  const note = typeof input.note === "string" ? input.note.replace(/\r\n?/g, "\n").trim().slice(0, maxDiaryNoteLength) : "";

  if (!date) {
    return "Vyber den.";
  }

  if (!kind) {
    return "Vyber, co to bylo.";
  }

  if (minutes < 0 || minutes > 720 || (kind !== "plan" && minutes === 0)) {
    return "Vyplň, kolik minut to trvalo.";
  }

  if (intensity < 0 || intensity > 10) {
    return "Náročnost je 1 až 10.";
  }

  if (kind === "plan" && !note) {
    return "Napiš, co v plánu je.";
  }

  return {
    date,
    intensity,
    kind,
    minutes,
    note,
    source: typeof input.source === "string" && /^[\w|:.-]{1,120}$/.test(input.source) ? input.source : undefined,
    style,
  };
}

export function addEntry(couple: DiaryCouple, author: string, input: DiaryInput) {
  if (input.source && getDb().prepare("SELECT 1 FROM diary_entries WHERE couple = ? AND source = ?").get(couple.key, input.source)) {
    return null;
  }

  const row = getDb()
    .prepare(
      `INSERT INTO diary_entries (couple, date, kind, style, minutes, intensity, note, source, author, created_at, editors)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]') RETURNING id`,
    )
    .get(
      couple.key,
      input.date,
      input.kind,
      input.style,
      input.minutes,
      input.intensity,
      input.note,
      input.source ?? null,
      author,
      new Date().toISOString(),
    );

  return (row as { id: number }).id;
}

function getRow(couple: DiaryCouple, id: number) {
  return getDb().prepare("SELECT * FROM diary_entries WHERE couple = ? AND id = ?").get(couple.key, id) as EntryRow | undefined;
}

// The couple may change any entry, a trainer only theirs (to the couple's
// ones they add a note, setCoachNote); who changed it stays written.
export function updateEntry(couple: DiaryCouple, id: number, editor: string, input: DiaryInput, isMember: boolean) {
  const row = getRow(couple, id);

  if (!row || (!isMember && normalizeUsername(row.author) !== normalizeUsername(editor))) {
    return false;
  }

  const editors = JSON.parse(row.editors || "[]") as string[];
  const isAuthor = normalizeUsername(row.author) === normalizeUsername(editor);
  const next = isAuthor || editors.some((name) => normalizeUsername(name) === normalizeUsername(editor)) ? editors : [...editors, editor];

  getDb()
    .prepare(
      `UPDATE diary_entries SET date = ?, kind = ?, style = ?, minutes = ?, intensity = ?, note = ?, editors = ?, edited_at = ?
       WHERE id = ?`,
    )
    .run(input.date, input.kind, input.style, input.minutes, input.intensity, input.note, JSON.stringify(next), new Date().toISOString(), id);

  return true;
}

// A trainer's note to an entry ("" removes it).
export function setCoachNote(couple: DiaryCouple, id: number, trainer: string, note: string) {
  if (!getRow(couple, id)) {
    return false;
  }

  const text = note.replace(/\r\n?/g, "\n").trim().slice(0, maxDiaryNoteLength);

  getDb()
    .prepare("UPDATE diary_entries SET coach_note = ?, coach_by = ?, coach_at = ? WHERE id = ?")
    .run(text, text ? trainer : null, text ? new Date().toISOString() : null, id);

  return true;
}

// The couple may delete anything in their diary, a trainer only what they wrote.
export function deleteEntry(couple: DiaryCouple, id: number, username: string, isMember: boolean) {
  const row = getRow(couple, id);

  if (!row || (!isMember && normalizeUsername(row.author) !== normalizeUsername(username))) {
    return false;
  }

  getDb().prepare("DELETE FROM diary_entries WHERE id = ?").run(id);

  return true;
}

function plusMinutes(time: string, minutes: number) {
  const [hours, rest] = time.split(":").map(Number);
  const total = Math.min(hours * 60 + rest + minutes, 24 * 60 - 1);

  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

// The couple's lessons (booked with trainers, in the visiting trainer's
// schedule, at camps) and camps: what is coming, and what is over and not yet
// in the diary.
export function getCoupleItems(couple: DiaryCouple, logged: Set<string>) {
  const today = campTodayKey();
  const from = addDaysToKey(today, -21);
  const to = addDaysToKey(today, 30);
  const members = couple.members.map(normalizeUsername);
  const names = createNameLookup();
  const items: DiaryItem[] = [];
  const db = getDb();

  for (const row of db
    .prepare(`SELECT id, trainer, date, start, "end", requester FROM trainer_lessons WHERE status = 'confirmed' AND date BETWEEN ? AND ?`)
    .all(from, to) as Array<{ date: string; end: string; id: string; requester: string; start: string; trainer: string }>) {
    if (members.includes(normalizeUsername(row.requester))) {
      items.push({ date: row.date, end: row.end, source: `lesson|${row.id}`, start: row.start, title: `Lekce · ${names.name(row.trainer)}` });
    }
  }

  const schedule = getPublicSchedule();

  if (schedule.published) {
    const days = parseSchedule(schedule.body, today);
    const keys = new Set(myLessonKeys(couple.members[0], days));

    for (const day of days) {
      for (const row of day.rows) {
        if (row.kind === "lesson" && row.start && day.dateKey && keys.has(`${day.dateKey}|${row.start}`) && day.dateKey >= from && day.dateKey <= to) {
          items.push({
            date: day.dateKey,
            end: row.end ?? plusMinutes(row.start, 45),
            source: `rozpis|${day.dateKey}|${row.start}`,
            start: row.start,
            title: `Lekce · ${schedule.title || "rozpis"}`,
          });
        }
      }
    }
  }

  const registrations = db
    .prepare("SELECT id, camp_id, username FROM camp_registrations WHERE cancelled_at IS NULL AND username IS NOT NULL")
    .all() as Array<{ camp_id: string; id: number; username: string }>;

  for (const registration of registrations.filter((row) => members.includes(normalizeUsername(row.username)))) {
    const camp = getCamp(registration.camp_id);
    const days = camp ? sortedDays(camp) : [];

    if (!camp || days.length === 0 || (days.at(-1)?.date ?? "") < from || days[0].date > to) {
      continue;
    }

    items.push({
      date: days[0].date,
      end: "",
      last: days.at(-1)?.date,
      range: formatCampRange(camp),
      source: `campdays|${camp.id}`,
      start: "",
      title: camp.title,
    });

    for (const lesson of ownPlanLessons(camp, getCampPlan(camp), registration.id)) {
      items.push({
        date: lesson.date,
        end: lesson.end,
        source: `camp|${camp.id}|${lesson.date}|${lesson.start}`,
        start: lesson.start,
        title: `${camp.title} · ${lesson.trainer}`,
      });
    }
  }

  // Both of the couple registered: once.
  const unique = [...new Map(items.map((item) => [item.source, item])).values()].sort(
    (left, right) => left.date.localeCompare(right.date) || left.start.localeCompare(right.start),
  );
  const now = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", minute: "2-digit", timeZone: "Europe/Prague" }).format(new Date());
  const isOver = (item: DiaryItem) => item.date < today || (item.date === today && item.end !== "" && item.end <= now);

  return {
    toLog: unique.filter((item) => !item.range && isOver(item) && !logged.has(item.source)).reverse(),
    upcoming: unique.filter((item) => (item.last ? item.last >= today : !isOver(item))),
  };
}

export async function getDiary(username: string, found: { couple: DiaryCouple; isMember: boolean }) {
  const entries = getEntries(found.couple);

  return {
    couple: { ...found.couple, isMember: found.isMember },
    entries,
    stats: diaryStats(entries, campTodayKey()),
    ...getCoupleItems(found.couple, new Set(entries.flatMap((entry) => (entry.source ? [entry.source] : [])))),
    trainers: getChosenTrainers(found.couple.key),
    trainerOptions: found.isMember ? await getTrainerOptions(found.couple) : [],
    username,
  };
}
