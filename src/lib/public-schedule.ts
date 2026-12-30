// The public lesson schedule of a visiting trainer, written as plain text the
// way it is usually sent around:
//
//   5.11.
//   10:00–10:45 – Bílý
//   13:00–13:45 – Oběd
//   18:00-19:00 - GROUP
//   19:00–19:45 – volno
//
// A line with a date starts a day; "from–to name" lines are rows (any dash,
// the dash before the name is optional). Anything else is kept as a note.
// Shared by the public page and the editor's preview.

// "free" is a time nobody has yet; people sign up for it themselves when the
// schedule allows it (schedule-signup.ts).
export type ScheduleRowKind = "break" | "free" | "group" | "lesson" | "note";
export type ScheduleRow = {
  end?: string;
  kind: ScheduleRowKind;
  start?: string;
  text: string;
};
export type ScheduleDay = {
  // Missing when rows come before the first date.
  dateKey?: string;
  rows: ScheduleRow[];
};

// What a free time says in the text; no name at all means the same.
export const freeName = "volno";
// What the others' lessons say while their names are hidden.
export const hiddenName = "obsazeno";

// Who comes, from the schedule's title: "Externí trenér – Massimo",
// "Novotný - 1200 lekce" (the rest is the detail). The apps do the same.
export function scheduleTrainer(title: string) {
  const rest = title.replace(/^\s*(?:externí trenér|lekce|rozpis)\s*[-–—:]\s*/i, "").trim();
  const [name, ...detail] = rest.split(/\s+[-–—]\s+/);

  return { detail: detail.join(" – "), name: name || "Externí trenér" };
}

export const maxScheduleTitleLength = 80;
export const maxScheduleBodyLength = 8000;

// A dancer can ask to cancel a lesson until a week before the visiting
// trainer's first day, and to move or swap one until four hours before the
// lesson. A swap can be confirmed until two hours before the earlier lesson
// (so everybody can get ready). Later only in person with the organiser.
export const cancelDaysBefore = 7;
export const moveHoursBefore = 4;
export const confirmHoursBefore = 2;

// Who signed up can also sign off until the last day for cancelling, or within
// this many minutes after signing up (a mistake).
export const signOffMinutes = 60;
// How long before their lesson people are to be there.
export const arriveMinutes = 15;

export type LessonRequestKinds = { cancel: boolean; move: boolean };

export function addDaysToKey(key: string, days: number) {
  const date = new Date(`${key}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// The schedule's first day; undefined without dates.
export function firstDayKey(days: ScheduleDay[]) {
  return days
    .map((day) => day.dateKey)
    .filter((key): key is string => Boolean(key))
    .sort()[0];
}

// The last day lessons can be asked to be cancelled (a week before the
// schedule's first day); undefined without dates.
export function cancelUntilKey(days: ScheduleDay[]) {
  const first = firstDayKey(days);

  return first ? addDaysToKey(first, -cancelDaysBefore) : undefined;
}

const toMinutes = (time: string) => {
  const [hours, minutes] = time.split(":").map(Number);
  return (hours || 0) * 60 + (minutes || 0);
};

// Minutes from now (`todayKey` `nowTime`, Prague time) to `start` on `dateKey`.
export function minutesUntil(dateKey: string, start: string, todayKey: string, nowTime: string) {
  const dayDiff = Math.round((Date.parse(`${dateKey}T12:00:00Z`) - Date.parse(`${todayKey}T12:00:00Z`)) / 86_400_000);
  return dayDiff * 24 * 60 + toMinutes(start) - toMinutes(nowTime);
}

// Whether a lesson at `dateKey` `start` can still be asked to be moved or
// swapped (or, with `hours` = confirmHoursBefore, a swap confirmed).
export function canStillMove(dateKey: string, start: string, todayKey: string, nowTime: string, hours = moveHoursBefore) {
  return minutesUntil(dateKey, start, todayKey, nowTime) >= hours * 60;
}

// What a dancer can still ask for a lesson on `dateKey` at `start`, now being
// `todayKey` `nowTime`.
export function lessonRequestKinds(
  days: ScheduleDay[],
  dateKey: string,
  start: string,
  todayKey: string,
  nowTime: string,
): LessonRequestKinds {
  const cancelUntil = cancelUntilKey(days);

  return {
    cancel: Boolean(cancelUntil && todayKey <= cancelUntil),
    move: canStillMove(dateKey, start, todayKey, nowTime),
  };
}

const requestDay = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", weekday: "short" });

// "pá 13. 11."
export function formatDayKey(key: string) {
  return requestDay.format(new Date(`${key}T12:00:00`));
}

const dateLine =
  /^\s*(?:[\p{L}]+\s+)?(\d{1,2})\.\s*(\d{1,2})\.?(?:\s*(\d{4}))?\s*:?\s*$/u;
const timeLine =
  /^\s*(\d{1,2})[:.](\d{2})\s*[-–—]\s*(\d{1,2})[:.](\d{2})\s*(?:[-–—:]\s*)?(.*)$/;
const breakWords = /oběd|obed|coffee|káva|kafe|pauza|přestávka|prestavka|break|svačina/i;
// A lesson for everybody ("GROUP", "Seminář LAT"…), not one person's.
const groupWords = /group|skupin|semin[aá][rř]/i;
const freeWords = /^(?:voln[oýáéi]|free|[-–—])?$/i;

export function rowKind(text: string): Exclude<ScheduleRowKind, "note"> {
  return freeWords.test(text) ? "free" : breakWords.test(text) ? "break" : groupWords.test(text) ? "group" : "lesson";
}

// Whether a schedule row is the dancer's: their name as a whole word, without
// case and diacritics ("Novák" finds "Novák / Dvořáková", not "Nováková").
export function rowBelongsTo(text: string, name: string) {
  const fold = (value: string) => value.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase();
  const target = fold(name).trim().replace(/\s+/g, " ");

  if (!target) {
    return false;
  }

  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}])${escaped}($|[^\\p{L}])`, "u").test(fold(text));
}

// `todayKey` (YYYY-MM-DD) picks the year for dates written without one: the
// one that puts the date closest to today.
export function parseSchedule(body: string, todayKey: string): ScheduleDay[] {
  const days: ScheduleDay[] = [];
  let current: ScheduleDay | null = null;

  for (const line of body.split(/\r?\n/)) {
    if (!line.trim()) {
      continue;
    }

    const date = dateLine.exec(line);

    if (date) {
      const dateKey = toDateKey(Number(date[1]), Number(date[2]), date[3] ? Number(date[3]) : null, todayKey);

      if (dateKey) {
        current = { dateKey, rows: [] };
        days.push(current);
        continue;
      }
    }

    if (!current) {
      current = { rows: [] };
      days.push(current);
    }

    const time = timeLine.exec(line);

    if (time && isTime(time[1], time[2]) && isTime(time[3], time[4])) {
      const text = time[5].trim();

      current.rows.push({
        end: formatTime(time[3], time[4]),
        kind: rowKind(text),
        start: formatTime(time[1], time[2]),
        text,
      });
    } else {
      current.rows.push({ kind: "note", text: line.trim() });
    }
  }

  return days.filter((day) => day.rows.length > 0 || day.dateKey);
}

type Place = { date: string; start: string };
type TimedRow = Place & { end: string; text: string };

export const placeKey = (place: Place) => `${place.date}|${place.start}`;

// The day a line with a date starts; null for any other line.
function lineDate(line: string, todayKey: string) {
  const date = dateLine.exec(line);

  return date ? toDateKey(Number(date[1]), Number(date[2]), date[3] ? Number(date[3]) : null, todayKey) : null;
}

// Goes through the timed rows of dated days; what `change` returns replaces the
// row's text (undefined leaves it), everything else stays as it was written.
function mapRows(body: string, todayKey: string, change: (row: TimedRow) => string | undefined) {
  let date: string | undefined;

  return body
    .split(/\r?\n/)
    .map((line) => {
      const key = lineDate(line, todayKey);

      if (key) {
        date = key;
        return line;
      }

      const time = timeLine.exec(line);

      if (!date || !time || !isTime(time[1], time[2]) || !isTime(time[3], time[4])) {
        return line;
      }

      const text = time[5].trim();
      const next = change({ date, end: formatTime(time[3], time[4]), start: formatTime(time[1], time[2]), text });

      if (next === undefined || next === text) {
        return line;
      }

      const times = line.slice(0, line.length - time[5].length).trimEnd();

      return `${times}${/[-–—:]$/.test(times) ? "" : " –"} ${next}`;
    })
    .join("\n");
}

// The schedule with the names of two lessons swapped (the times stay); null
// when either is not there any more with that name.
export function swapLessonTexts(
  body: string,
  todayKey: string,
  a: Place & { text: string },
  b: Place & { text: string },
) {
  const found = new Set<string>();
  const next = mapRows(body, todayKey, (row) => {
    for (const [lesson, other] of [[a, b], [b, a]]) {
      if (row.date === lesson.date && row.start === lesson.start && row.text === lesson.text) {
        found.add(placeKey(lesson));
        return other.text;
      }
    }

    return undefined;
  });

  return found.size === 2 ? next : null;
}

// The schedule with another name at one place; the place has to be in it.
export function setLessonText(body: string, todayKey: string, place: Place, text: string) {
  return mapRows(body, todayKey, (row) => (row.date === place.date && row.start === place.start ? text : undefined));
}

// The schedule for somebody who is to see only their own lessons (`mine`:
// placeKey) and the free times.
export function hideNames(body: string, todayKey: string, mine: ReadonlySet<string>) {
  return mapRows(body, todayKey, (row) => (rowKind(row.text) === "lesson" && !mine.has(placeKey(row)) ? hiddenName : undefined));
}

function lessonTexts(body: string, todayKey: string) {
  const texts = new Map<string, string>();

  mapRows(body, todayKey, (row) => {
    texts.set(placeKey(row), row.text);
    return undefined;
  });

  return texts;
}

// What an editor saves, with what changed in the stored text since they opened
// it (`base`): somebody signed up or off, or two lessons were swapped. Where
// both changed the same row, the editor's counts. Without `base` (older apps)
// at least nobody who signed up (`signed`: placeKey) gets lost.
export function mergeSchedule(
  { base, incoming, signed, stored }: { base: string | null; incoming: string; signed: ReadonlySet<string>; stored: string },
  todayKey: string,
) {
  const before = base === null ? null : lessonTexts(base, todayKey);
  const now = lessonTexts(stored, todayKey);

  return mapRows(incoming, todayKey, (row) => {
    const key = placeKey(row);
    const isUntouched = before ? before.get(key) === row.text : signed.has(key) && rowKind(row.text) === "free";

    return isUntouched ? now.get(key) : undefined;
  });
}

export type SlotsInput = {
  date: string;
  from: string;
  // How long one lesson is.
  minutes: number;
  // A break nobody can have a lesson in.
  pauseFrom?: string;
  pauseTo?: string;
  to: string;
};

const fromMinutes = (total: number) => `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;

// Writes free times one after another from `from` to `to` into the schedule,
// around the break and around what already is there that day.
export function addSlots(body: string, input: SlotsInput, todayKey: string) {
  // The text by days, each with its own lines.
  const parts: Array<{ date?: string; lines: string[] }> = [{ lines: [] }];

  for (const line of body.split(/\r?\n/)) {
    const date = lineDate(line, todayKey);

    if (date) {
      parts.push({ date, lines: [line] });
    } else {
      parts[parts.length - 1].lines.push(line);
    }
  }

  let day = parts.find((part) => part.date === input.date);

  if (!day) {
    const [year, month, date] = input.date.split("-").map(Number);
    const short = `${date}.${month}.`;

    // The year only where the date alone would mean another one.
    day = { date: input.date, lines: [toDateKey(date, month, null, todayKey) === input.date ? short : `${short} ${year}`] };

    const next = parts.findIndex((part) => part.date !== undefined && part.date > input.date);

    parts.splice(next < 0 ? parts.length : next, 0, day);
  }

  const timeOf = (line: string) => {
    const time = timeLine.exec(line);

    return time && isTime(time[1], time[2]) && isTime(time[3], time[4])
      ? { from: toMinutes(`${time[1]}:${time[2]}`), to: toMinutes(`${time[3]}:${time[4]}`) }
      : null;
  };
  const taken = day.lines.flatMap((line) => timeOf(line) ?? []);
  const overlaps = (from: number, to: number) => taken.find((item) => item.from < to && from < item.to);
  const added: Array<{ from: number; line: string }> = [];
  const add = (from: number, to: number, text: string) => {
    taken.push({ from, to });
    added.push({ from, line: `${fromMinutes(from)}–${fromMinutes(to)} – ${text}` });
  };
  const end = toMinutes(input.to);

  if (input.pauseFrom && input.pauseTo && input.pauseFrom < input.pauseTo && !overlaps(toMinutes(input.pauseFrom), toMinutes(input.pauseTo))) {
    const from = toMinutes(input.pauseFrom);

    // Around noon it is lunch.
    add(from, toMinutes(input.pauseTo), from >= 11 * 60 && from < 14 * 60 ? "Oběd" : "Pauza");
  }

  let slots = 0;

  for (let from = toMinutes(input.from); from + input.minutes <= end; ) {
    const other = overlaps(from, from + input.minutes);

    if (other) {
      from = other.to;
    } else {
      add(from, from + input.minutes, freeName);
      from += input.minutes;
      slots += 1;
    }
  }

  for (const item of added.sort((left, right) => left.from - right.from)) {
    const later = day.lines.findIndex((line) => (timeOf(line)?.from ?? -1) > item.from);

    if (later >= 0) {
      day.lines.splice(later, 0, item.line);
    } else {
      const last = day.lines.findLastIndex((line) => line.trim() !== "");

      day.lines.splice(last + 1, 0, item.line);
    }
  }

  return {
    added: slots,
    body: parts
      .map((part) => part.lines.join("\n").trim())
      .filter(Boolean)
      .join("\n\n"),
  };
}

export type ScheduleBlock = {
  date: string;
  end: string;
  // Unique within the schedule: the date, plus the start time for the
  // day's other blocks.
  key: string;
  start: string;
  // A seminar's own name; the trainer's blocks are named after the schedule.
  title?: string;
};

// Blocks for the hall calendar. The trainer's time from the first lesson to
// the end of the last one is one block, breaks included; a seminar ("GROUP")
// is a block of its own and the trainer's time is cut around it.
export function getScheduleBlocks(days: ScheduleDay[]): ScheduleBlock[] {
  return days.flatMap((day) => {
    const date = day.dateKey;

    if (!date) {
      return [];
    }

    const timed = day.rows
      .filter((row) => row.start && row.end && row.start < row.end)
      .sort((a, b) => (a.start as string).localeCompare(b.start as string));
    const seminars = timed.filter((row) => row.kind === "group");
    const runs: ScheduleRow[][] = [[]];

    for (const row of timed) {
      if (row.kind === "group") {
        runs.push([]);
      } else {
        runs[runs.length - 1].push(row);
      }
    }

    const blocks: ScheduleBlock[] = [];

    // A run of only breaks is no time of the trainer's.
    for (const run of runs.filter((items) => items.some((row) => row.kind !== "break"))) {
      let start = run.map((row) => row.start as string).sort()[0];
      let end = run.map((row) => row.end as string).sort().at(-1) as string;

      for (const seminar of seminars) {
        const from = seminar.start as string;
        const until = seminar.end as string;

        if (from < end && until > start) {
          if (from <= start) {
            start = until;
          } else {
            end = from;
          }
        }
      }

      if (start < end) {
        blocks.push({ date, end, key: blocks.length === 0 ? date : `${date}-${start.replace(":", "")}`, start });
      }
    }

    for (const seminar of seminars) {
      const base = `${date}-seminar-${(seminar.start as string).replace(":", "")}`;
      const key = blocks.some((block) => block.key === base) ? `${base}-${blocks.length}` : base;

      blocks.push({ date, end: seminar.end as string, key, start: seminar.start as string, title: rowLabel(seminar) });
    }

    return blocks.sort((a, b) => a.start.localeCompare(b.start));
  });
}

// Names compare without case and extra spaces ("Novák" = "novák ").
export function nameKey(name: string) {
  return name.replace(/\s+/g, " ").trim().toLowerCase();
}

// One lesson row of the schedule: day, start and name.
export function lessonKey(lesson: { date: string; lessonName: string; start: string }) {
  return `${lesson.date}|${lesson.start}|${nameKey(lesson.lessonName)}`;
}

// What a row shows: "GROUP" is called a seminar ("GROUP LAT" → "Seminář LAT").
export function rowLabel(row: ScheduleRow) {
  if (row.kind === "free") {
    return "Volno";
  }

  return row.kind === "group" ? row.text.replace(/\bgroup\b/gi, "Seminář") : row.text;
}

function isTime(hours: string, minutes: string) {
  return Number(hours) < 24 && Number(minutes) < 60;
}

function formatTime(hours: string, minutes: string) {
  return `${hours.padStart(2, "0")}:${minutes}`;
}

function toDateKey(day: number, month: number, year: number | null, todayKey: string) {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const todayYear = Number(todayKey.slice(0, 4));
  const today = Date.parse(`${todayKey}T12:00:00Z`);
  const candidates = (year ? [year] : [todayYear - 1, todayYear, todayYear + 1])
    .map((candidate) => new Date(Date.UTC(candidate, month - 1, day, 12)))
    // 31.11. and the like do not exist.
    .filter((date) => date.getUTCDate() === day);

  if (candidates.length === 0) {
    return null;
  }

  const closest = candidates.reduce((best, date) =>
    Math.abs(date.getTime() - today) < Math.abs(best.getTime() - today) ? date : best,
  );

  return closest.toISOString().slice(0, 10);
}
