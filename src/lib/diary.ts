// The training diary of a dancing couple: shared by the server and the pages.

export const diaryKinds = [
  { label: "Trénink", value: "trenink" },
  { label: "Lekce", value: "lekce" },
  { label: "Soutěž", value: "soutez" },
  { label: "Kondice", value: "kondice" },
  { label: "Tréninkový plán", value: "plan" },
  { label: "Jiné", value: "jine" },
] as const;

export type DiaryKind = (typeof diaryKinds)[number]["value"];

export const diaryStyles = [
  { label: "Standard", value: "stt" },
  { label: "Latina", value: "lat" },
  { label: "Obojí", value: "both" },
  { label: "Bez tance", value: "none" },
] as const;

export type DiaryStyle = (typeof diaryStyles)[number]["value"];

export const maxDiaryNoteLength = 3000;

export type DiaryEntry = {
  author: string;
  authorName: string;
  // A trainer's note to the entry, who wrote it and when.
  coachAt?: string;
  coachName?: string;
  coachNote: string;
  createdAt: string;
  date: string;
  // Who changed it later (names), the last one at editedAt.
  editedAt?: string;
  editors: string[];
  id: number;
  // How hard it was, 1–10; 0: not said.
  intensity: number;
  // Whether the author is one of the trainers (not of the couple).
  isTrainer: boolean;
  kind: DiaryKind;
  minutes: number;
  note: string;
  // A lesson it was made from ("lesson|…", "rozpis|…", "camp|…").
  source?: string;
  style: DiaryStyle;
};

// A lesson or a camp of the couple, to put in the diary or to look forward to.
export type DiaryItem = {
  date: string;
  end: string;
  // The last day of a camp.
  last?: string;
  // Days of a camp ("pá 8. 1. – ne 10. 1."); then nothing to put in the diary.
  range?: string;
  source: string;
  start: string;
  title: string;
};

export type DiaryWeek = { lat: number; load: number; minutes: number; start: string; stt: number; units: number };

export type DiaryStats = {
  // The last four weeks.
  averageIntensity: number;
  lat: number;
  load: number;
  minutes: number;
  stt: number;
  units: number;
  // The last eight weeks, oldest first.
  weeks: DiaryWeek[];
};

export function kindLabel(kind: string) {
  return diaryKinds.find((item) => item.value === kind)?.label ?? "Jiné";
}

export function styleLabel(style: string) {
  return diaryStyles.find((item) => item.value === style)?.label ?? "";
}

function addDays(key: string, days: number) {
  const date = new Date(`${key}T12:00:00Z`);

  date.setUTCDate(date.getUTCDate() + days);

  return date.toISOString().slice(0, 10);
}

// The Monday of the week.
export function weekStart(key: string) {
  const day = new Date(`${key}T12:00:00Z`).getUTCDay();

  return addDays(key, -((day + 6) % 7));
}

// What was trained (plans do not count): units, minutes, standard and latin
// (both counts half for each), the load (minutes × how hard).
export function diaryStats(entries: DiaryEntry[], todayKey: string): DiaryStats {
  const done = entries.filter((entry) => entry.kind !== "plan" && entry.date <= todayKey);
  const add = (target: Omit<DiaryWeek, "start">, entry: DiaryEntry) => {
    const share = entry.style === "both" ? 0.5 : 1;

    target.units += 1;
    target.minutes += entry.minutes;
    target.stt += entry.style === "stt" || entry.style === "both" ? entry.minutes * share : 0;
    target.lat += entry.style === "lat" || entry.style === "both" ? entry.minutes * share : 0;
    target.load += entry.minutes * entry.intensity;
  };
  const thisWeek = weekStart(todayKey);
  const weeks: DiaryWeek[] = Array.from({ length: 8 }, (_, index) => ({
    lat: 0,
    load: 0,
    minutes: 0,
    start: addDays(thisWeek, (index - 7) * 7),
    stt: 0,
    units: 0,
  }));
  const recent = { lat: 0, load: 0, minutes: 0, stt: 0, units: 0 };
  const from = addDays(todayKey, -27);
  let rated = 0;
  let intensity = 0;

  for (const entry of done) {
    const week = weeks.find((item) => item.start === weekStart(entry.date));

    if (week) {
      add(week, entry);
    }

    if (entry.date >= from) {
      add(recent, entry);

      if (entry.intensity > 0) {
        rated += 1;
        intensity += entry.intensity;
      }
    }
  }

  return {
    averageIntensity: rated > 0 ? Math.round((intensity / rated) * 10) / 10 : 0,
    ...recent,
    weeks,
  };
}

// "45 % standard, 55 % latina"
export function shareText(stats: Pick<DiaryStats, "lat" | "stt">) {
  const total = stats.stt + stats.lat;

  if (total === 0) {
    return "";
  }

  const standard = Math.round((stats.stt / total) * 100);

  return `${standard} % standard, ${100 - standard} % latina`;
}
