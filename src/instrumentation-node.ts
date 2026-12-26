import { deletePastGuests } from "@/lib/camp-guests-db";
import { clubDancerKeys, createWatcherLookup, dancerKey, runCstsCheck, runCstsLive, runCstsReminders } from "@/lib/csts";
import { runWdsfCheck } from "@/lib/wdsf";
import { runLessonShifts } from "@/lib/lessons-db";
import { isPushConfigured, sendToUsers } from "@/lib/push";
import { runPushChecks } from "@/lib/push-notifications";
import { getRelayUrl } from "@/lib/push-relay";
import { deletePastAccounts } from "@/lib/temporary-accounts-db";
import { runTrainerTimers } from "@/lib/trainer-timer-db";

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

// The club's results at ČSTS competitions (csts.ts): at most one request to
// ČSTS a minute, the job itself decides what to ask for.
setTimeout(() => void runCstsCheck(), 20_000);
setInterval(() => void runCstsCheck(), 60_000);
// The club's couples at international competitions (wdsf.ts): one page of
// worlddancesport.org at a time, at most one every 20 seconds.
setInterval(() => void runWdsfCheck(clubDancerKeys, dancerKey, createWatcherLookup).catch((error) => console.error("[wdsf]", error)), 20_000);
// Entries closing, judging tomorrow (to the accounts' phones).
setInterval(() => void runCstsReminders().catch((error) => console.error("[csts] připomínky:", error)), 60_000);
// The competition day on trainers' iPhones (Live Activity).
setInterval(() => void runCstsLive().catch((error) => console.error("[csts] živá aktivita:", error)), 60_000);

// The countdown to the end of a camp lesson on trainers' iPhones; often, as it
// moves on to the next couple at the minute.
if (getRelayUrl()) {
  setInterval(() => void runTrainerTimers().catch((error) => console.error("[soustředění] odpočet:", error)), 10_000);
}

// The accesses of couples from other clubs, once their camp is over.
setInterval(() => {
  try {
    deletePastGuests();
  } catch (error) {
    console.error("[soustředění] odkazy párů:", error);
  }

  // The accounts they chose in their registration.
  void deletePastAccounts().catch((error) => console.error("[soustředění] dočasné účty:", error));
}, 60 * 60_000);

if (isPushConfigured() || getRelayUrl()) {
  setTimeout(() => void runPushChecks(), 15_000);
  setInterval(() => void runPushChecks(), 60_000);
}
