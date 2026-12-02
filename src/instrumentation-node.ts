import { runLessonShifts } from "@/lib/lessons-db";
import { isPushConfigured, sendToUsers } from "@/lib/push";
import { runPushChecks } from "@/lib/push-notifications";
import { getRelayUrl } from "@/lib/push-relay";

// Push notification check (morning summary, changes to today, pending
// cleanup, reminders of own lessons) every minute, so the VPS needs no extra
// cron job. Does nothing without VAPID keys or the relay. Loaded from
// instrumentation.ts on the Node.js server.
// Lessons moved to fill gaps, 24 hours before (lessons-db.ts).
setInterval(
  () =>
    void runLessonShifts((usernames, title, body) => sendToUsers(usernames, { body, title, url: "/lekce" })).catch((error) =>
      console.error("[lekce] posun:", error),
    ),
  60_000,
);

if (isPushConfigured() || getRelayUrl()) {
  setTimeout(() => void runPushChecks(), 15_000);
  setInterval(() => void runPushChecks(), 60_000);
}
