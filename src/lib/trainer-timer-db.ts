import { getTrainerSchedule } from "@/lib/camp-plan-db";
import { campTodayKey } from "@/lib/camps-db";
import { getDb } from "@/lib/db";
import { pragueEpoch } from "@/lib/prague-time";
import { sendThroughRelay } from "@/lib/push-relay";
import { timerState, timerSteps } from "@/lib/trainer-timer";

// The countdowns of camp trainers on iPhones (Live Activities the app has
// started): the server moves them on to the next couple, as the app cannot
// while it is closed. The sound comes from the phone's own notifications.

const maxPerLink = 10;

export function saveTrainerActivity(linkToken: string, pushToken: string) {
  const db = getDb();
  db.prepare(
    `INSERT INTO camp_trainer_activities (push_token, link_token, created_at) VALUES (?, ?, ?)
     ON CONFLICT(push_token) DO UPDATE SET link_token = excluded.link_token`,
  ).run(pushToken, linkToken, new Date().toISOString());
  db.prepare(
    `DELETE FROM camp_trainer_activities WHERE link_token = ? AND push_token NOT IN (
       SELECT push_token FROM camp_trainer_activities WHERE link_token = ? ORDER BY created_at DESC LIMIT ${maxPerLink})`,
  ).run(linkToken, linkToken);
}

let isRunning = false;
// Those Apple or the relay did not take, tried again in a minute.
const retryAt = new Map<string, number>();

export async function runTrainerTimers(now = Math.floor(Date.now() / 1000)) {
  if (isRunning) {
    return;
  }

  isRunning = true;

  try {
    const db = getDb();
    // iOS ends one after eight hours (twelve on the lock screen).
    db.prepare("DELETE FROM camp_trainer_activities WHERE created_at < ?").run(new Date((now - 13 * 60 * 60) * 1000).toISOString());
    const rows = db.prepare("SELECT push_token, link_token, sent FROM camp_trainer_activities").all() as Array<{
      link_token: string;
      push_token: string;
      sent: string | null;
    }>;
    const today = campTodayKey();

    for (const link of new Set(rows.map((row) => row.link_token))) {
      const schedule = getTrainerSchedule(link);
      const steps = timerSteps(
        schedule?.days.find((day) => day.dateKey === today),
        (time) => pragueEpoch(today, time),
      );
      const state = timerState(steps, now);
      const text = JSON.stringify(state);
      const due = rows.filter((row) => row.link_token === link && row.sent !== text && (retryAt.get(row.push_token) ?? 0) <= now);

      if (due.length === 0) {
        continue;
      }

      const results = await sendThroughRelay(
        due.map((row) => ({ platform: "ios-activity" as const, token: row.push_token })),
        {
          activity: {
            contentState: state?.contentState ?? { done: 0, headline: "", lines: [], total: 0 },
            ...(state ? { staleDate: state.until } : { dismissalDate: now }),
            event: state ? "update" : "end",
            type: "CompetitionActivityAttributes",
          },
          body: state?.contentState.headline ?? "Konec lekcí",
          title: schedule?.trainer ?? "Rozpis trenéra",
        },
      );

      for (const row of due) {
        const result = results.get(row.push_token);
        retryAt.delete(row.push_token);

        if (result === "gone" || (!state && result === "delivered")) {
          db.prepare("DELETE FROM camp_trainer_activities WHERE push_token = ?").run(row.push_token);
        } else if (result === "delivered") {
          db.prepare("UPDATE camp_trainer_activities SET sent = ? WHERE push_token = ?").run(text, row.push_token);
        } else {
          retryAt.set(row.push_token, now + 60);
        }
      }
    }
  } finally {
    isRunning = false;
  }
}
