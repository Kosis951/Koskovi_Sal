import type { ScheduleDay } from "@/lib/public-schedule";

// The countdown of a camp trainer's day: what goes on now, until when, and
// what comes next. The apps work it out the same way (TrainerTimer.swift,
// TrainerTimer.kt); the server only moves the iPhone's lock screen on
// (trainer-timer-db.ts).

export type TimerStep = {
  // Unix seconds.
  from: number;
  // A lesson, seminar or break under way; else the wait for the next one.
  isRunning: boolean;
  time: string;
  title: string;
  until: number;
};

// How long before the first lesson of the day the countdown to it starts.
const waitSeconds = 60 * 60;

export function timerSteps(day: ScheduleDay | undefined, epoch: (time: string) => number): TimerStep[] {
  const blocks: Array<{ end: string; kind: string; start: string; title: string }> = [];

  for (const row of day?.rows ?? []) {
    if (row.kind === "note" || !row.start || !row.end) {
      continue;
    }

    const last = blocks.at(-1);

    // Two lessons of the same couple in a row are one.
    if (last && row.kind === "lesson" && last.kind === "lesson" && last.title === row.text && last.end === row.start) {
      last.end = row.end;
    } else {
      blocks.push({ end: row.end, kind: row.kind, start: row.start, title: row.text });
    }
  }

  return blocks.flatMap((block, index) => {
    const from = epoch(block.start);
    const next = blocks[index + 1];
    const until = next ? Math.min(epoch(block.end), epoch(next.start)) : epoch(block.end);
    const before = index > 0 ? epoch(blocks[index - 1].end) : from - waitSeconds;
    const step = { time: `${block.start}–${block.end}`, title: block.title };

    return [
      ...(before < from ? [{ ...step, from: before, isRunning: false, until: from }] : []),
      { ...step, from, isRunning: true, until },
    ];
  });
}

// What the iPhone's countdown shows (TrainerLessonAttributes.ContentState).
// The relay on the NAS passes only the fields of the competition day, so it
// uses the same ones: `done` 1 = under way, `headline` = the title, `lines` =
// time, until, the next title and "under way|time|until" of the next.
export function timerState(steps: TimerStep[], now: number) {
  const index = steps.findIndex((step) => step.from <= now && now < step.until);

  if (index < 0) {
    return null;
  }

  const step = steps[index];
  const next = steps[index + 1];

  return {
    contentState: {
      done: step.isRunning ? 1 : 0,
      headline: step.title.slice(0, 120),
      lines: [
        step.time,
        String(step.until),
        next?.title.slice(0, 100) ?? "",
        next ? `${next.isRunning ? 1 : 0}|${next.time}|${next.until}` : "",
      ],
      total: 0,
    },
    until: step.until,
  };
}
