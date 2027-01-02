import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);

export type Statement = {
  all: (...parameters: unknown[]) => unknown[];
  get: (...parameters: unknown[]) => unknown;
  run: (...parameters: unknown[]) => { changes: number; lastInsertRowid: number | bigint };
};

export type Database = {
  exec: (source: string) => void;
  pragma: (source: string, options?: { simple?: boolean }) => unknown;
  prepare: (source: string) => Statement;
  transaction: <T extends (...args: never[]) => unknown>(fn: T) => T & { immediate: T };
};

const schemaVersion = 59;

// Regular trainings that existed before they became editable. `weekday` is
// ISO (1 = Monday … 7 = Sunday); `alternate_title` is used every other week.
const defaultTrainings = [
  { key: "deti", title: "Děti", weekday: 1, start: "15:15", end: "17:00" },
  { key: "prvni-krucky", title: "První krůčky", weekday: 2, start: "15:45", end: "16:30" },
  { key: "juniori-utery", title: "Junioři", weekday: 2, start: "16:30", end: "17:15" },
  { key: "practise", title: "Practise", weekday: 2, start: "17:30", end: "19:30" },
  { key: "latino-ladies", title: "Latino Ladies", weekday: 2, start: "20:00", end: "21:00" },
  { key: "pohybovka", title: "Pohybovka", weekday: 4, start: "17:15", end: "18:00" },
  {
    alternateTitle: "Společná STT",
    key: "spolecna",
    title: "Společná LAT",
    weekday: 4,
    start: "18:00",
    end: "19:30",
  },
  { key: "juniori-patek", title: "Junioři", weekday: 5, start: "16:00", end: "17:00" },
];
const legacyDataDir = path.join(process.cwd(), "data");

let database: Database | null = null;

// One SQLite file holds everything. DATABASE_PATH overrides the default
// location (use a path outside the app folder in production).
export function getDb() {
  if (database) {
    return database;
  }

  const databasePath =
    process.env.DATABASE_PATH?.trim() || path.join(legacyDataDir, "koskovi.sqlite");

  mkdirSync(path.dirname(databasePath), { recursive: true });

  const Sqlite = require("better-sqlite3") as new (filename: string) => Database;
  const db = new Sqlite(databasePath);

  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  migrate(db);
  database = db;

  return db;
}

function migrate(db: Database) {
  const version = db.pragma("user_version", { simple: true }) as number;

  if (version >= schemaVersion) {
    return;
  }

  db.transaction(() => {
    if (version < 1) {
      migrateToV1(db);
    }

    if (version < 2) {
      migrateToV2(db);
    }

    if (version < 3) {
      migrateToV3(db);
    }

    if (version < 4) {
      migrateToV4(db);
    }

    if (version < 5) {
      migrateToV5(db);
    }

    if (version < 6) {
      migrateToV6(db);
    }

    if (version < 7) {
      migrateToV7(db);
    }

    if (version < 8) {
      migrateToV8(db);
    }

    if (version < 9) {
      migrateToV9(db);
    }

    if (version < 10) {
      migrateToV10(db);
    }

    if (version < 11) {
      migrateToV11(db);
    }

    if (version < 12) {
      migrateToV12(db);
    }

    if (version < 13) {
      migrateToV13(db);
    }

    if (version < 14) {
      migrateToV14(db);
    }

    if (version < 15) {
      migrateToV15(db);
    }

    if (version < 16) {
      migrateToV16(db);
    }

    if (version < 17) {
      migrateToV17(db);
    }

    if (version < 18) {
      migrateToV18(db);
    }

    if (version < 19) {
      migrateToV19(db);
    }

    if (version < 20) {
      migrateToV20(db);
    }

    if (version < 21) {
      migrateToV21(db);
    }

    if (version < 22) {
      migrateToV22(db);
    }

    if (version < 23) {
      migrateToV23(db);
    }

    if (version < 24) {
      migrateToV24(db);
    }

    if (version < 25) {
      db.exec("ALTER TABLE camp_registrations ADD COLUMN is_external INTEGER NOT NULL DEFAULT 0;");
    }

    if (version < 26) {
      db.exec("ALTER TABLE camp_registrations ADD COLUMN health TEXT NOT NULL DEFAULT '';");
    }

    if (version < 27) {
      db.exec("ALTER TABLE camp_registrations ADD COLUMN diet TEXT NOT NULL DEFAULT '';");
    }

    // The timetables of the camps' lessons (JSON, see camp-plan.ts).
    if (version < 28) {
      db.exec("CREATE TABLE camp_plans (camp_id TEXT PRIMARY KEY, data TEXT NOT NULL);");
    }

    // The couples' training diaries (diary-db.ts).
    if (version < 29) {
      db.exec(`
        CREATE TABLE diary_entries (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          couple TEXT NOT NULL,
          date TEXT NOT NULL,
          kind TEXT NOT NULL,
          style TEXT NOT NULL,
          minutes INTEGER NOT NULL,
          intensity INTEGER NOT NULL,
          note TEXT NOT NULL,
          source TEXT,
          author TEXT NOT NULL,
          created_at TEXT NOT NULL,
          editors TEXT NOT NULL,
          edited_at TEXT
        );
        CREATE INDEX diary_entries_couple ON diary_entries (couple, date);
        CREATE TABLE diary_trainers (couple TEXT NOT NULL, trainer TEXT NOT NULL, PRIMARY KEY (couple, trainer));
      `);
    }

    // Links for a new password sent by e-mail (password-reset.ts).
    if (version < 30) {
      db.exec(
        "CREATE TABLE password_resets (token_hash TEXT PRIMARY KEY, username TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL);",
      );
    }

    // A trainer's note to an entry of the couple's diary.
    if (version < 31) {
      db.exec(`
        ALTER TABLE diary_entries ADD COLUMN coach_note TEXT NOT NULL DEFAULT '';
        ALTER TABLE diary_entries ADD COLUMN coach_by TEXT;
        ALTER TABLE diary_entries ADD COLUMN coach_at TEXT;
      `);
    }

    // Two couples swapping their lessons in the visiting trainer's schedule
    // (schedule-swaps-db.ts).
    if (version < 32) {
      db.exec(`
        CREATE TABLE schedule_swaps (
          id TEXT PRIMARY KEY,
          a_date TEXT NOT NULL,
          a_start TEXT NOT NULL,
          a_text TEXT NOT NULL,
          b_date TEXT NOT NULL,
          b_start TEXT NOT NULL,
          b_text TEXT NOT NULL,
          requester TEXT NOT NULL,
          needed TEXT NOT NULL,
          confirmed TEXT NOT NULL,
          status TEXT NOT NULL,
          created_at TEXT NOT NULL,
          done_at TEXT
        );
      `);
    }

    // Lessons moved to fill gaps in a trainer's time (lessons-db.ts).
    if (version < 33) {
      db.exec(`
        ALTER TABLE trainer_lessons ADD COLUMN moved_from TEXT;
        ALTER TABLE trainer_lessons ADD COLUMN move_until TEXT;
        ALTER TABLE trainer_lessons ADD COLUMN move_state TEXT;
      `);
    }

    // More visiting trainers' schedules at once (was only id 1).
    if (version < 34) {
      db.exec(`
        CREATE TABLE public_schedule_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          title TEXT NOT NULL,
          body TEXT NOT NULL,
          published INTEGER NOT NULL DEFAULT 0,
          updated_at TEXT,
          updated_by TEXT,
          published_at TEXT,
          cancel_trainings INTEGER NOT NULL DEFAULT 0
        );
        INSERT INTO public_schedule_new (id, title, body, published, updated_at, updated_by, published_at, cancel_trainings)
          SELECT id, title, body, published, updated_at, updated_by, published_at, cancel_trainings FROM public_schedule;
        DROP TABLE public_schedule;
        ALTER TABLE public_schedule_new RENAME TO public_schedule;
      `);
    }

    // A visiting trainer's own time from the schedule is no seminar (only its GROUP blocks are).
    if (version < 35) {
      db.exec(`
        UPDATE bookings SET event_type = NULL
          WHERE id LIKE 'rozpis-%' AND id NOT LIKE '%-seminar-%' AND event_type = 'seminar';
      `);
    }

    // Problems and ideas people send from the app (feedback-db.ts).
    if (version < 36) {
      db.exec(`
        CREATE TABLE feedback (
          id TEXT PRIMARY KEY,
          kind TEXT NOT NULL CHECK (kind IN ('problem', 'idea')),
          message TEXT NOT NULL,
          username TEXT,
          author_name TEXT,
          contact TEXT,
          platform TEXT,
          status TEXT NOT NULL CHECK (status IN ('new', 'done')),
          created_at TEXT NOT NULL,
          done_at TEXT,
          done_by TEXT
        );
      `);
    }

    if (version < 37) {
      migrateToV37(db);
    }

    // A vote under an announcement ("Přijdu / Nepřijdu"): its options as a
    // JSON array, one answer per account (announcements-db.ts).
    if (version < 38) {
      db.exec(`
        ALTER TABLE announcements ADD COLUMN poll TEXT;
        CREATE TABLE announcement_votes (
          announcement_id TEXT NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
          username TEXT NOT NULL,
          choice INTEGER NOT NULL,
          voted_at TEXT NOT NULL,
          PRIMARY KEY (announcement_id, username)
        );
      `);
    }

    // Answers of the ČSTS API (competition results of the club's couples,
    // csts.ts), refreshed by the background job.
    if (version < 39) {
      db.exec("CREATE TABLE csts_cache (key TEXT PRIMARY KEY, data TEXT NOT NULL, fetched_at TEXT NOT NULL);");
    }

    // Who follows which of the club's couples at which competition (and gets
    // a notification of their results), csts.ts.
    if (version < 40) {
      db.exec(`
        CREATE TABLE csts_follows (
          username TEXT NOT NULL,
          event_id INTEGER NOT NULL,
          competitor_id INTEGER NOT NULL,
          created_at TEXT NOT NULL,
          PRIMARY KEY (username, event_id, competitor_id)
        );
      `);
    }

    // An account linked to a ČSTS member (by IDT): its own couple's
    // competitions and results, where it judges (csts.ts).
    if (version < 41) {
      db.exec("CREATE TABLE csts_links (username TEXT PRIMARY KEY, idt INTEGER NOT NULL, linked_at TEXT NOT NULL);");
    }

    // Couples an account keeps an eye on (followed at every competition),
    // and its secret link to the calendar of its competitions (csts.ts).
    if (version < 42) {
      db.exec(`
        CREATE TABLE csts_favourites (
          username TEXT NOT NULL,
          competitor_id INTEGER NOT NULL,
          names TEXT NOT NULL,
          idts TEXT NOT NULL,
          created_at TEXT NOT NULL,
          PRIMARY KEY (username, competitor_id)
        );
        CREATE TABLE csts_calendars (username TEXT PRIMARY KEY, token TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL);
      `);
    }

    // A trainer's iPhone: Apple's token for starting the competition-day Live
    // Activity, and the tokens of the running ones (csts.ts).
    if (version < 43) {
      db.exec(`
        ALTER TABLE native_push_devices ADD COLUMN csts_live_token TEXT;
        CREATE TABLE csts_activities (
          token TEXT PRIMARY KEY,
          username TEXT NOT NULL,
          event_id INTEGER NOT NULL,
          created_at TEXT NOT NULL
        );
      `);
    }

    // A vote under an announcement that no longer takes answers.
    if (version < 44) {
      db.exec("ALTER TABLE announcements ADD COLUMN poll_closed_at TEXT;");
    }

    // International (WDSF) competitions of the club's couples (wdsf.ts): the
    // club's dancers seen at ČSTS competitions (csts.ts), the pages read from
    // worlddancesport.org and the couples found there.
    if (version < 45) {
      db.exec(`
        CREATE TABLE csts_club_dancers (name_key TEXT PRIMARY KEY, name TEXT NOT NULL, idt INTEGER, seen_at TEXT NOT NULL);
        CREATE TABLE wdsf_cache (key TEXT PRIMARY KEY, data TEXT NOT NULL, fetched_at TEXT NOT NULL);
        CREATE TABLE wdsf_couples (couple_id INTEGER PRIMARY KEY, path TEXT NOT NULL, names TEXT NOT NULL, found_at TEXT NOT NULL);
      `);
    }

    // The secret links to one trainer's lessons at a camp.
    if (version < 46) {
      db.exec(`
        CREATE TABLE camp_trainer_links (
          token TEXT PRIMARY KEY,
          camp_id TEXT NOT NULL,
          trainer_id TEXT NOT NULL,
          created_at TEXT NOT NULL,
          UNIQUE (camp_id, trainer_id)
        );
      `);
    }

    // Couples of other clubs a trainer keeps an eye on (csts.ts, wdsf.ts):
    // shown and announced only to those who added them.
    if (version < 47) {
      db.exec(`
        ALTER TABLE csts_favourites ADD COLUMN guest INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE csts_favourites ADD COLUMN club TEXT NOT NULL DEFAULT '';
        ALTER TABLE wdsf_couples ADD COLUMN guest INTEGER NOT NULL DEFAULT 0;
      `);
    }

    // The account that shows a camp trainer's lessons (camp-plan-db.ts).
    if (version < 48) {
      db.exec("ALTER TABLE camp_trainer_links ADD COLUMN username TEXT;");
    }

    // The countdowns of camp trainers on iPhones (trainer-timer-db.ts).
    if (version < 49) {
      db.exec(`
        CREATE TABLE camp_trainer_activities (
          push_token TEXT PRIMARY KEY,
          link_token TEXT NOT NULL,
          sent TEXT,
          created_at TEXT NOT NULL
        );
      `);
    }

    // Registrations their sender does not want in Moje přihlášky.
    if (version < 50) {
      db.exec("ALTER TABLE camp_registrations ADD COLUMN is_hidden INTEGER NOT NULL DEFAULT 0;");
    }

    // The secret links of couples without an account to their lessons at a
    // camp (camp-guests-db.ts); names is a JSON array.
    if (version < 51) {
      db.exec("CREATE TABLE camp_guests (token TEXT PRIMARY KEY, camp_id TEXT NOT NULL, names TEXT NOT NULL, created_at TEXT NOT NULL);");
    }

    // The children whose lessons a parent's account shows (children-db.ts).
    if (version < 52) {
      db.exec("CREATE TABLE account_children (account TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY (account, name));");
    }

    // Accounts from a camp's registration, until its end (temporary-accounts-db.ts).
    if (version < 53) {
      db.exec("CREATE TABLE temporary_accounts (account TEXT PRIMARY KEY, until TEXT NOT NULL);");
    }

    // People signing up for the visiting trainer's free times by themselves
    // (schedule-signup.ts); signup_limit: the most lessons of one of them.
    if (version < 54) {
      db.exec(`
        ALTER TABLE public_schedule ADD COLUMN signup INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE public_schedule ADD COLUMN signup_limit INTEGER;
        ALTER TABLE public_schedule ADD COLUMN hide_names INTEGER NOT NULL DEFAULT 0;
        CREATE TABLE schedule_signups (
          id INTEGER PRIMARY KEY,
          schedule_id INTEGER NOT NULL,
          date TEXT NOT NULL,
          start TEXT NOT NULL,
          name TEXT NOT NULL,
          account TEXT NOT NULL,
          created_at TEXT NOT NULL,
          UNIQUE (schedule_id, date, start)
        );
      `);
    }

    // A button under an announcement that opens a web page.
    if (version < 55) {
      db.exec(`
        ALTER TABLE announcements ADD COLUMN link_url TEXT;
        ALTER TABLE announcements ADD COLUMN link_label TEXT;
      `);
    }

    // The trainer whose lessons an announcement about lessons opens.
    if (version < 56) {
      db.exec("ALTER TABLE announcements ADD COLUMN trainer TEXT;");
    }

    // The problems and ideas as tickets: a priority only the managers see, and
    // a chat with whoever sent it (feedback-db.ts). What came before counts as
    // read.
    if (version < 57) {
      db.exec(`
        ALTER TABLE feedback ADD COLUMN priority TEXT NOT NULL DEFAULT 'normal';
        ALTER TABLE feedback ADD COLUMN staff_read_at TEXT;
        ALTER TABLE feedback ADD COLUMN user_read_at TEXT;
        UPDATE feedback SET staff_read_at = created_at;
        CREATE TABLE feedback_messages (
          id TEXT PRIMARY KEY,
          feedback_id TEXT NOT NULL REFERENCES feedback(id) ON DELETE CASCADE,
          author TEXT NOT NULL,
          author_name TEXT NOT NULL,
          from_staff INTEGER NOT NULL,
          message TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE INDEX feedback_messages_feedback ON feedback_messages (feedback_id, created_at);
      `);
    }

    // E-mails sent and not sent, without their text (mail-log.ts).
    if (version < 58) {
      db.exec(`
        CREATE TABLE mail_log (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          created_at TEXT NOT NULL,
          recipient TEXT NOT NULL,
          subject TEXT NOT NULL,
          sent INTEGER NOT NULL,
          reason TEXT
        );
      `);
    }

    // When those interested in lessons can come (announcements-db.ts), who waits
    // for a free time of the visiting trainer (schedule-waitlist.ts), how many
    // lessons are paid (schedule-payments.ts), who comes to a training
    // (attendance-db.ts), and events people add to their calendar: one event,
    // and the people who go (calendar-events-db.ts).
    if (version < 59) {
      db.exec(`
        ALTER TABLE announcement_votes ADD COLUMN times TEXT;
        ALTER TABLE public_schedule ADD COLUMN lesson_price INTEGER;
        CREATE TABLE schedule_waitlist (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          schedule_id INTEGER NOT NULL,
          account TEXT NOT NULL,
          name TEXT NOT NULL,
          created_at TEXT NOT NULL,
          offer_date TEXT,
          offer_start TEXT,
          offer_until TEXT,
          UNIQUE (schedule_id, account)
        );
        CREATE TABLE schedule_payments (
          schedule_id INTEGER NOT NULL,
          name_key TEXT NOT NULL,
          paid INTEGER NOT NULL,
          updated_at TEXT NOT NULL,
          updated_by TEXT NOT NULL,
          PRIMARY KEY (schedule_id, name_key)
        );
        CREATE TABLE training_attendance (
          booking_id TEXT NOT NULL,
          account TEXT NOT NULL,
          date TEXT NOT NULL,
          coming INTEGER NOT NULL,
          updated_at TEXT NOT NULL,
          PRIMARY KEY (booking_id, account)
        );
        CREATE INDEX training_attendance_date ON training_attendance (date);
        CREATE TABLE calendar_events (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          source TEXT UNIQUE,
          title TEXT NOT NULL,
          place TEXT NOT NULL DEFAULT '',
          date_from TEXT NOT NULL,
          date_to TEXT NOT NULL,
          start TEXT,
          "end" TEXT,
          link TEXT,
          created_by TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE INDEX calendar_events_dates ON calendar_events (date_to);
        CREATE TABLE calendar_event_people (
          event_id INTEGER NOT NULL REFERENCES calendar_events(id) ON DELETE CASCADE,
          account TEXT NOT NULL,
          added_at TEXT NOT NULL,
          PRIMARY KEY (event_id, account)
        );
        CREATE INDEX calendar_event_people_account ON calendar_event_people (account);
      `);
    }

    db.pragma(`user_version = ${schemaVersion}`);
  })();
}

// Devices with the native app that receive notifications: iPhones by their
// APNs token (platform "ios"), Android phones by their Firebase token
// ("android"); topics as in push_subscriptions.
// What all camps share (the club's account), as JSON in one row.
function migrateToV24(db: Database) {
  db.exec("CREATE TABLE camp_settings (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL);");
}

// Camp registrations: coming later or leaving earlier, and what a cancelled
// one costs (the percentage is null when the organizer cancelled it).
function migrateToV23(db: Database) {
  db.exec(`
    ALTER TABLE camp_registrations ADD COLUMN arrival TEXT NOT NULL DEFAULT 'day';
    ALTER TABLE camp_registrations ADD COLUMN departure TEXT NOT NULL DEFAULT 'day';
    ALTER TABLE camp_registrations ADD COLUMN cancel_percent INTEGER;
    ALTER TABLE camp_registrations ADD COLUMN cancel_fee INTEGER NOT NULL DEFAULT 0;
  `);
}

// Members of the club, and camp registrations with own accommodation, meals
// and an amount still to be agreed.
function migrateToV22(db: Database) {
  db.exec(`
    ALTER TABLE admin_users ADD COLUMN club_member INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE camp_registrations ADD COLUMN accommodation TEXT NOT NULL DEFAULT 'camp';
    ALTER TABLE camp_registrations ADD COLUMN meals TEXT NOT NULL DEFAULT '[]';
    ALTER TABLE camp_registrations ADD COLUMN amount_open INTEGER NOT NULL DEFAULT 0;
  `);
}

// Training camps (their settings as JSON, see camps.ts) and the registrations
// for them; `token` is the secret address of somebody's own registration.
function migrateToV21(db: Database) {
  db.exec(`
    CREATE TABLE camps (
      id TEXT PRIMARY KEY,
      data TEXT NOT NULL,
      is_open INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      updated_by TEXT NOT NULL
    );
    CREATE TABLE camp_registrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      camp_id TEXT NOT NULL,
      token TEXT NOT NULL UNIQUE,
      username TEXT,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      club TEXT NOT NULL,
      partner_name TEXT NOT NULL,
      is_couple INTEGER NOT NULL,
      days TEXT NOT NULL,
      lessons TEXT NOT NULL,
      note TEXT NOT NULL,
      amount INTEGER NOT NULL,
      variable_symbol TEXT NOT NULL,
      paid_at TEXT,
      cancelled_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX camp_registrations_camp ON camp_registrations (camp_id);
  `);
}

// Announcements in Info; whoever already has notifications on gets the new
// topic "news" too (it can be switched off like the others).
function migrateToV20(db: Database) {
  db.exec(`
    CREATE TABLE announcements (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      kind TEXT NOT NULL,
      audience TEXT NOT NULL,
      pinned INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT
    );
    UPDATE push_subscriptions SET topics = topics || ',news' WHERE topics <> '';
    UPDATE native_push_devices SET topics = topics || ',news' WHERE topics <> '';
  `);
}

// What each account may do, section by section (see permissions.ts; empty:
// the role's preset), and a trainer's request from the registration.
function migrateToV19(db: Database) {
  db.exec(`
    ALTER TABLE admin_users ADD COLUMN permissions TEXT;
    ALTER TABLE admin_users ADD COLUMN trainer_request TEXT;
    ALTER TABLE admin_users ADD COLUMN trainer_request_at TEXT;
  `);
}

// First name and surname of the account (lessons in the visiting trainer's
// schedule are linked by them), whether the dancer confirmed that link
// ("confirmed" / "declined"), and partnerships between two accounts that then
// share their lessons.
function migrateToV18(db: Database) {
  db.exec(`
    ALTER TABLE admin_users ADD COLUMN first_name TEXT;
    ALTER TABLE admin_users ADD COLUMN last_name TEXT;
    ALTER TABLE admin_users ADD COLUMN schedule_link TEXT;
    CREATE TABLE partnerships (
      id TEXT PRIMARY KEY,
      from_user TEXT NOT NULL,
      to_user TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      decided_at TEXT
    );
  `);
}

// Which account a phone with the app belongs to (for reminders of the
// dancer's own lessons) and, on iPhones, the token that starts the lesson
// countdown on the lock screen and in the Dynamic Island.
function migrateToV17(db: Database) {
  db.exec(`
    ALTER TABLE native_push_devices ADD COLUMN username TEXT;
    ALTER TABLE native_push_devices ADD COLUMN live_token TEXT;
  `);
}

// How the account's dancer is written in the visiting trainer's schedule
// ("Novák"), so the app can show them their lessons from it.
function migrateToV16(db: Database) {
  db.exec("ALTER TABLE admin_users ADD COLUMN schedule_name TEXT;");
}

// The account's e-mail (registration, later messages and password reset).
function migrateToV15(db: Database) {
  db.exec("ALTER TABLE admin_users ADD COLUMN email TEXT;");
}

function migrateToV14(db: Database) {
  db.exec(`
    CREATE TABLE native_push_devices (
      token TEXT PRIMARY KEY,
      platform TEXT NOT NULL,
      topics TEXT NOT NULL,
      failures INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
}

// Saved phone numbers of schedule people were keyed by a broken name key;
// key them again by the name (case and spaces ignored), the newest wins.
function migrateToV13(db: Database) {
  const rows = db
    .prepare("SELECT name_key, name, updated_at FROM contact_phones ORDER BY updated_at")
    .all() as Array<{ name: string; name_key: string; updated_at: string | null }>;

  for (const row of rows) {
    const key = row.name.replace(/\s+/g, " ").trim().toLowerCase();

    if (key !== row.name_key) {
      db.prepare("DELETE FROM contact_phones WHERE name_key = ?").run(key);
      db.prepare("UPDATE contact_phones SET name_key = ? WHERE name_key = ?").run(key, row.name_key);
    }
  }
}

// When the public schedule was published: requests to cancel or move a
// lesson are accepted for a day from then. A schedule published before gets
// its last save as the time.
function migrateToV12(db: Database) {
  db.exec(`
    ALTER TABLE public_schedule ADD COLUMN published_at TEXT;
    UPDATE public_schedule SET published_at = updated_at WHERE published = 1;
  `);
}

// Phone numbers for WhatsApp messages (only prepared, sent by hand): the
// account's own in its profile, one for a lesson written in for a guest, and
// the people in the visiting trainer's schedule by name (seen by managers).
// schedule_requests: requests from the public schedule to cancel or move a
// lesson; managers deal with them by hand.
function migrateToV11(db: Database) {
  db.exec(`
    ALTER TABLE admin_users ADD COLUMN phone TEXT;
    ALTER TABLE trainer_lessons ADD COLUMN guest_phone TEXT;
    CREATE TABLE contact_phones (
      name_key TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      updated_at TEXT,
      updated_by TEXT
    );
    CREATE TABLE schedule_requests (
      id TEXT PRIMARY KEY,
      date TEXT NOT NULL,
      start TEXT NOT NULL,
      "end" TEXT NOT NULL,
      lesson_name TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('cancel', 'move')),
      preferred TEXT,
      requester_name TEXT NOT NULL,
      phone TEXT,
      note TEXT,
      status TEXT NOT NULL CHECK (status IN ('pending', 'done')),
      created_at TEXT NOT NULL,
      done_at TEXT,
      done_by TEXT
    );
  `);
}

// Whether the schedule's blocks in the hall calendar cancel the regular
// trainings at that time (otherwise both are shown).
function migrateToV10(db: Database) {
  db.exec("ALTER TABLE public_schedule ADD COLUMN cancel_trainings INTEGER NOT NULL DEFAULT 0;");
}

// The public schedule of a visiting trainer: one row, plain text as entered.
function migrateToV9(db: Database) {
  db.exec(`
    CREATE TABLE public_schedule (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      published INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT,
      updated_by TEXT
    );
  `);
}

// A lesson the trainer wrote in for somebody without an account: guest_name
// is who comes, requester is then the trainer's own account.
function migrateToV8(db: Database) {
  db.exec("ALTER TABLE trainer_lessons ADD COLUMN guest_name TEXT;");
}


function migrateToV7(db: Database) {
  db.exec(`
    ALTER TABLE admin_users ADD COLUMN display_name TEXT;
    ALTER TABLE admin_users ADD COLUMN partner_name TEXT;
    ALTER TABLE trainer_lessons ADD COLUMN partner_name TEXT;
  `);
}

// Two people with confirmed lessons on the same day can swap them: one asks
// (lesson_a is theirs), the owner of lesson_b accepts or declines.
function migrateToV6(db: Database) {
  db.exec(`
    CREATE TABLE lesson_swaps (
      id TEXT PRIMARY KEY,
      trainer TEXT NOT NULL,
      lesson_a TEXT NOT NULL,
      lesson_b TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
      created_at TEXT NOT NULL,
      decided_at TEXT
    );
    CREATE INDEX lesson_swaps_trainer_status ON lesson_swaps (trainer, status);
  `);
}

// Trainers' own lesson calendars (independent of the hall): when a trainer
// can teach (weekly or one-off windows cut into lessons), lesson requests
// with their approval state, and the trainer's invite link token that lets
// people register.
function migrateToV5(db: Database) {
  db.exec(`
    CREATE TABLE trainer_windows (
      id TEXT PRIMARY KEY,
      trainer TEXT NOT NULL,
      weekday INTEGER CHECK (weekday BETWEEN 1 AND 7),
      date TEXT,
      start TEXT NOT NULL,
      "end" TEXT NOT NULL,
      lesson_minutes INTEGER NOT NULL,
      valid_from TEXT,
      valid_until TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX trainer_windows_trainer ON trainer_windows (trainer);
    CREATE TABLE trainer_lessons (
      id TEXT PRIMARY KEY,
      trainer TEXT NOT NULL,
      date TEXT NOT NULL,
      start TEXT NOT NULL,
      "end" TEXT NOT NULL,
      requester TEXT NOT NULL,
      note TEXT,
      status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled')),
      created_at TEXT NOT NULL,
      decided_at TEXT,
      decided_by TEXT
    );
    CREATE INDEX trainer_lessons_trainer_date ON trainer_lessons (trainer, date);
    CREATE TABLE trainer_invites (
      trainer TEXT PRIMARY KEY,
      token TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL
    );
  `);
}

function migrateToV37(db: Database) {
  db.exec(`
    CREATE TABLE lesson_market_offers (
      id TEXT PRIMARY KEY,
      lesson_id TEXT NOT NULL REFERENCES trainer_lessons(id) ON DELETE CASCADE,
      owner_key TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('swap', 'transfer')),
      price INTEGER CHECK (price > 0),
      candidate_key TEXT,
      candidate_name TEXT,
      request_id TEXT,
      candidate_lesson TEXT REFERENCES trainer_lessons(id) ON DELETE SET NULL,
      candidate_partner TEXT,
      closed_at TEXT,
      CHECK (kind = 'transfer' OR price IS NULL)
    );
    CREATE UNIQUE INDEX lesson_market_active_lesson
      ON lesson_market_offers (lesson_id) WHERE closed_at IS NULL;
    CREATE UNIQUE INDEX lesson_market_active_candidate
      ON lesson_market_offers (candidate_lesson) WHERE closed_at IS NULL AND candidate_lesson IS NOT NULL;
    CREATE TABLE lesson_market_follows (
      username TEXT NOT NULL,
      trainer TEXT NOT NULL,
      PRIMARY KEY (username, trainer)
    );
    CREATE INDEX lesson_market_follows_trainer ON lesson_market_follows (trainer, username);
    ALTER TABLE push_subscriptions ADD COLUMN market_user TEXT;

    -- If a lesson is cancelled, reassigned or moved, the old terms can no
    -- longer be accepted. A changed counteroffer releases the original slot.
    CREATE TRIGGER lesson_market_changed AFTER UPDATE OF date, start, "end", status, requester, guest_name, move_state
      ON trainer_lessons
      WHEN OLD.date IS NOT NEW.date OR OLD.start IS NOT NEW.start OR OLD."end" IS NOT NEW."end"
        OR OLD.status IS NOT NEW.status OR OLD.requester IS NOT NEW.requester
        OR OLD.guest_name IS NOT NEW.guest_name OR NEW.move_state = 'asked'
    BEGIN
      UPDATE lesson_market_offers SET closed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE closed_at IS NULL AND lesson_id = NEW.id;
      UPDATE lesson_market_offers
        SET candidate_key = NULL, candidate_name = NULL, request_id = NULL, candidate_lesson = NULL, candidate_partner = NULL
        WHERE closed_at IS NULL AND candidate_lesson = NEW.id;
    END;
  `);
}

// Regular trainings can be limited: to a period (valid_from / valid_until),
// to a number of lessons counted from valid_from (courses), and paused for a
// while (paused_from / paused_until). All empty = runs every week as before.
function migrateToV4(db: Database) {
  db.exec(`
    ALTER TABLE recurring_trainings ADD COLUMN valid_from TEXT;
    ALTER TABLE recurring_trainings ADD COLUMN valid_until TEXT;
    ALTER TABLE recurring_trainings ADD COLUMN lesson_count INTEGER;
    ALTER TABLE recurring_trainings ADD COLUMN paused_from TEXT;
    ALTER TABLE recurring_trainings ADD COLUMN paused_until TEXT;
  `);
}

// Push notifications: devices that subscribed (per topic) and small state
// records (what was already announced, today's last announced schedule).
function migrateToV3(db: Database) {
  db.exec(`
    CREATE TABLE push_subscriptions (
      endpoint TEXT PRIMARY KEY,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      topics TEXT NOT NULL,
      failures INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE push_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
}

// Regular trainings move from code into the database so they can be added,
// edited and removed; user accounts gain a "deleted" flag for accounts that
// come from server configuration and cannot be removed from it.
function migrateToV2(db: Database) {
  db.exec(`
    CREATE TABLE recurring_trainings (
      key TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      alternate_title TEXT,
      weekday INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7),
      start TEXT NOT NULL,
      "end" TEXT NOT NULL,
      trainer TEXT,
      created_at TEXT,
      updated_at TEXT
    );
    ALTER TABLE admin_users ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0;
  `);

  const trainers = new Map(
    (
      db.prepare("SELECT training_key, trainer FROM recurring_trainers").all() as Array<{
        trainer: string;
        training_key: string;
      }>
    ).map((row) => [row.training_key, row.trainer]),
  );
  const insert = db.prepare(`
    INSERT INTO recurring_trainings
      (key, title, alternate_title, weekday, start, "end", trainer, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const now = new Date().toISOString();

  for (const training of defaultTrainings) {
    insert.run(
      training.key,
      training.title,
      training.alternateTitle ?? null,
      training.weekday,
      training.start,
      training.end,
      trainers.get(training.key) ?? null,
      now,
    );
  }

  db.exec("DROP TABLE recurring_trainers");
}

function migrateToV1(db: Database) {
  {
    db.exec(`
      CREATE TABLE IF NOT EXISTS bookings (
        id TEXT PRIMARY KEY,
        date TEXT NOT NULL,
        start TEXT NOT NULL,
        "end" TEXT NOT NULL,
        title TEXT NOT NULL,
        organizer TEXT NOT NULL,
        status TEXT NOT NULL,
        booking_kind TEXT,
        event_type TEXT,
        trainer TEXT,
        note TEXT,
        cleanup_required INTEGER NOT NULL DEFAULT 0,
        cleaned_at TEXT,
        cleaned_by TEXT,
        created_at TEXT,
        created_by TEXT,
        updated_at TEXT,
        updated_by TEXT
      );
      CREATE INDEX IF NOT EXISTS bookings_date ON bookings (date, start);

      CREATE TABLE IF NOT EXISTS recurring_cancellations (id TEXT PRIMARY KEY);

      CREATE TABLE IF NOT EXISTS recurring_overrides (
        id TEXT PRIMARY KEY,
        title TEXT,
        original_title TEXT,
        start TEXT,
        "end" TEXT,
        original_start TEXT,
        original_end TEXT,
        trainer TEXT
      );

      CREATE TABLE IF NOT EXISTS recurring_trainers (
        training_key TEXT PRIMARY KEY,
        trainer TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS recurring_holidays (
        id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        start TEXT NOT NULL,
        "end" TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS admin_users (
        username_key TEXT PRIMARY KEY,
        username TEXT NOT NULL,
        password_hash TEXT,
        role TEXT,
        lesson_filter TEXT,
        created_at TEXT,
        created_by TEXT,
        updated_at TEXT,
        updated_by TEXT
      );

      CREATE TABLE IF NOT EXISTS audit_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp TEXT NOT NULL,
        action TEXT NOT NULL,
        actor TEXT NOT NULL,
        booking_id TEXT,
        details TEXT
      );
    `);

    importLegacyData(db);
  }
}

// Earlier versions stored each collection as one JSON document, either in
// data/*.json files or in a `json_store` table. Import them once.
function importLegacyData(db: Database) {
  const hasJsonStore = Boolean(
    db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'json_store'")
      .get(),
  );

  function readLegacy(key: string) {
    if (hasJsonStore) {
      const row = db.prepare("SELECT value FROM json_store WHERE key = ?").get(key) as
        | { value?: string }
        | undefined;

      if (row?.value) {
        return row.value;
      }
    }

    const filePath = path.join(legacyDataDir, key);

    return existsSync(filePath) ? readFileSync(filePath, "utf8") : null;
  }

  function parseLegacy<T>(key: string): T | null {
    const content = readLegacy(key);

    try {
      return content ? (JSON.parse(content) as T) : null;
    } catch {
      return null;
    }
  }

  const bookings = parseLegacy<Array<Record<string, unknown>>>("bookings.json") ?? [];
  const insertBooking = db.prepare(`
    INSERT OR IGNORE INTO bookings (id, date, start, "end", title, organizer, status,
      booking_kind, event_type, trainer, note, cleanup_required, cleaned_at, cleaned_by,
      created_at, created_by, updated_at, updated_by)
    VALUES (@id, @date, @start, @end, @title, @organizer, @status, @bookingKind,
      @eventType, @trainer, @note, @cleanupRequired, @cleanedAt, @cleanedBy,
      @createdAt, @createdBy, @updatedAt, @updatedBy)
  `);

  for (const booking of Array.isArray(bookings) ? bookings : []) {
    if (typeof booking?.id === "string" && !booking.id.startsWith("recurring-")) {
      insertBooking.run(bookingToRow(booking));
    }
  }

  const cancellations = parseLegacy<string[]>("recurring-cancellations.json") ?? [];

  for (const id of Array.isArray(cancellations) ? cancellations : []) {
    db.prepare("INSERT OR IGNORE INTO recurring_cancellations (id) VALUES (?)").run(id);
  }

  const overrides =
    parseLegacy<Record<string, Record<string, string>>>("recurring-overrides.json") ?? {};

  for (const [id, override] of Object.entries(overrides)) {
    db.prepare(`
      INSERT OR IGNORE INTO recurring_overrides
        (id, title, original_title, start, "end", original_start, original_end, trainer)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      override.title ?? null,
      override.originalTitle ?? null,
      override.start ?? null,
      override.end ?? null,
      override.originalStart ?? null,
      override.originalEnd ?? null,
      override.trainer ?? null,
    );
  }

  const trainers = parseLegacy<Record<string, string>>("recurring-trainers.json") ?? {};

  for (const [key, trainer] of Object.entries(trainers)) {
    if (typeof trainer === "string" && trainer.trim()) {
      db.prepare(
        "INSERT OR IGNORE INTO recurring_trainers (training_key, trainer) VALUES (?, ?)",
      ).run(key, trainer.trim());
    }
  }

  const holidays = parseLegacy<Array<Record<string, string>>>("recurring-holidays.json") ?? [];

  for (const holiday of Array.isArray(holidays) ? holidays : []) {
    db.prepare(
      'INSERT OR IGNORE INTO recurring_holidays (id, label, start, "end") VALUES (?, ?, ?, ?)',
    ).run(holiday.id, holiday.label ?? "Prázdniny", holiday.start, holiday.end);
  }

  const users = parseLegacy<Array<Record<string, unknown>>>("admin-users.json") ?? [];

  for (const user of Array.isArray(users) ? users : []) {
    if (typeof user?.username !== "string") {
      continue;
    }

    db.prepare(`
      INSERT OR IGNORE INTO admin_users (username_key, username, password_hash, role,
        lesson_filter, created_at, created_by, updated_at, updated_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      user.username.trim().toLocaleLowerCase("cs-CZ"),
      user.username.trim(),
      user.passwordHash ?? null,
      user.role ?? null,
      user.lessonFilter ? JSON.stringify(user.lessonFilter) : null,
      user.createdAt ?? null,
      user.createdBy ?? null,
      user.updatedAt ?? null,
      user.updatedBy ?? null,
    );
  }

  const auditLog = readLegacy("audit-log.jsonl") ?? "";
  const insertAudit = db.prepare(
    "INSERT INTO audit_log (timestamp, action, actor, booking_id, details) VALUES (?, ?, ?, ?, ?)",
  );

  for (const line of auditLog.split("\n")) {
    try {
      const entry = JSON.parse(line) as Record<string, unknown>;

      insertAudit.run(
        entry.timestamp,
        entry.action,
        entry.actor,
        entry.bookingId ?? null,
        entry.details ? JSON.stringify(entry.details) : null,
      );
    } catch {
      // Skip blank or broken lines.
    }
  }

  if (hasJsonStore) {
    db.exec("DROP TABLE json_store");
  }
}

export function bookingToRow(booking: Record<string, unknown>) {
  return {
    bookingKind: booking.bookingKind ?? null,
    cleanedAt: booking.cleanedAt ?? null,
    cleanedBy: booking.cleanedBy ?? null,
    cleanupRequired: booking.cleanupRequired ? 1 : 0,
    createdAt: booking.createdAt ?? null,
    createdBy: booking.createdBy ?? null,
    date: booking.date,
    end: booking.end,
    eventType: booking.eventType ?? null,
    id: booking.id,
    note: booking.note ?? null,
    organizer: booking.organizer ?? booking.title,
    start: booking.start,
    status: booking.status ?? "confirmed",
    title: booking.title,
    trainer: booking.trainer ?? null,
    updatedAt: booking.updatedAt ?? null,
    updatedBy: booking.updatedBy ?? null,
  };
}
