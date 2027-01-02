import { can, type Permissions } from "@/lib/permissions";
import { randomUUID } from "node:crypto";
import { getAdminUsers, getUserProfile } from "@/lib/admin-users-db";
import { createNameLookup, normalizeUsername, readStoredAdminUsersSync } from "@/lib/auth";
import { getDb } from "@/lib/db";

// Trainers' lesson calendars. A trainer offers windows ("every Tuesday
// 14–16, lessons of 45 minutes" or one day); the windows are cut into lesson
// slots for the next weeks. A signed-in person requests a free slot, the
// trainer confirms or declines. Independent of the hall calendar.

// How far ahead slots are offered.
const horizonDays = 42;
const maxWindowsPerTrainer = 50;
const maxPendingPerRequester = 5;
export const maxLessonNoteLength = 300;
export const maxPartnerNameLength = 60;
export const lessonLengths = [30, 45, 60, 90];

export type TrainerWindow = {
  // One-off windows have a date, weekly ones a weekday (1 = Monday … 7).
  date?: string;
  end: string;
  id: string;
  lessonMinutes: number;
  start: string;
  validFrom?: string;
  validUntil?: string;
  weekday?: number;
};
export type TrainerWindowInput = Omit<TrainerWindow, "id">;

export type LessonStatus = "cancelled" | "confirmed" | "declined" | "pending";
export type TrainerLesson = {
  date: string;
  end: string;
  // Set when the trainer wrote the lesson in for somebody without an account;
  // `requester` is then the trainer's account.
  guest?: string;
  id: string;
  note?: string;
  // Who comes along; empty for a solo lesson.
  partner?: string;
  // Only for the trainer: where a WhatsApp message goes (the requester's
  // profile, or the number written in with a guest).
  phone?: string;
  requester: string;
  start: string;
  status: LessonStatus;
  // Moved to fill a gap: the time before ("16:15–17:00"), until when the
  // dancer may answer, and "asked" | "confirmed" | "declined" | "expired";
  // "kept" = the trainer confirmed the time as it is, it never moves.
  movedFrom?: string;
  moveState?: string;
  moveUntil?: string;
  // Where the lesson moves if the time before it stays free (the viewer's
  // own, or any for the trainer).
  shiftTo?: { end: string; start: string };
};

// "taken" is all other people learn about someone else's lesson.
export type LessonSlotState =
  | "confirmed"
  | "free"
  | "mine-confirmed"
  | "mine-pending"
  | "pending"
  | "taken";
export type LessonSlot = {
  date: string;
  end: string;
  lessonId?: string;
  // Only for the trainer and administrators.
  requester?: string;
  // There is free time before the lesson in it: 24 hours ahead it moves
  // there (the viewer's own, or any for the trainer).
  gap?: boolean;
  // A free time with free time before it: a lesson booked here moves there
  // 24 hours ahead, if nobody takes the earlier time.
  shiftTo?: { end: string; start: string };
  start: string;
  state: LessonSlotState;
};

// Somebody else's confirmed lesson on a day when the viewer has one too –
// the only case in which a dancer learns another dancer's name, so the two
// can swap their times.
export type DayLesson = {
  date: string;
  end: string;
  lessonId: string;
  requester: string;
  start: string;
};

// A swap waiting for an answer, from the viewer's side. "incoming": the other
// person asked and the viewer decides; "outgoing": the viewer asked.
export type LessonSwap = {
  direction: "incoming" | "outgoing";
  id: string;
  mine: { date: string; end: string; id: string; start: string };
  otherName: string;
  theirs: { date: string; end: string; id: string; start: string };
};

export type TrainerCalendar = {
  canManage: boolean;
  dayLessons: DayLesson[];
  // The viewer is this trainer. Anybody else – an administrator who manages
  // the calendar too – may also sign up for a lesson here.
  isOwnCalendar: boolean;
  swaps: LessonSwap[];
  // Confirmed lessons (canManage) with names.
  lessons: TrainerLesson[];
  // The viewer's own requests and lessons.
  mine: TrainerLesson[];
  // Requests waiting for the trainer (canManage).
  requests: TrainerLesson[];
  slots: LessonSlot[];
  // The trainer's account (used in addresses) and the name to show.
  trainer: string;
  trainerName: string;
  // The viewer's usual partner from their profile, to prefill a request.
  viewerPartner?: string;
  windows: TrainerWindow[];
};

type WindowRow = {
  date: string | null;
  end: string;
  id: string;
  lesson_minutes: number;
  start: string;
  valid_from: string | null;
  valid_until: string | null;
  weekday: number | null;
};
type LessonRow = {
  date: string;
  end: string;
  guest_name: string | null;
  guest_phone: string | null;
  id: string;
  note: string | null;
  partner_name: string | null;
  move_state: string | null;
  move_until: string | null;
  moved_from: string | null;
  requester: string;
  start: string;
  status: LessonStatus;
};

const pragueFormatter = new Intl.DateTimeFormat("en-CA", {
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
  minute: "2-digit",
  month: "2-digit",
  timeZone: "Europe/Prague",
  year: "numeric",
});

// Accounts with an own lesson calendar (permissions.ts), by their name.
export async function getTrainers() {
  return (await getAdminUsers())
    .filter((user) => user.permissions.lessons === "trainer")
    .map((user) => user.username);
}

// Trainers with the name to show (profile name, else the account name), as
// the viewer may see them: a trainer only gets their own calendar.
export async function getTrainerList(viewer?: { permissions: Permissions; username: string }) {
  const names = createNameLookup();
  const viewerKey = can.haveLessonCalendar(viewer) ? normalizeUsername(viewer!.username) : null;

  if (viewer && !can.seeLessons(viewer)) {
    return [];
  }

  return (await getTrainers())
    .filter((trainer) => !viewerKey || normalizeUsername(trainer) === viewerKey)
    .map((trainer) => ({ name: names.name(trainer), trainer }));
}

// The trainer's account name as stored, or null when there is no such trainer.
export async function findTrainer(name: string) {
  const key = normalizeUsername(name);

  return (await getTrainers()).find((trainer) => normalizeUsername(trainer) === key) ?? null;
}

export function getTrainerCalendar(
  trainer: string,
  viewer: { canManage: boolean; username: string },
): TrainerCalendar {
  const trainerKey = normalizeUsername(trainer);
  const viewerKey = normalizeUsername(viewer.username);
  const now = getPragueNow();
  const windows = readWindows(trainerKey);
  const lessons = readLessons(trainerKey, now.dateKey);
  const active = lessons.filter(isActive);
  const upcoming = lessons.filter((lesson) => !isPast(lesson, now));
  const isMine = (lesson: TrainerLesson) => isRequestedBy(lesson, viewerKey);
  const names = createNameLookup();
  // What people read for a lesson: the profile name (or the name the trainer
  // wrote in), plus the partner when the lesson is for a couple.
  const label = (lesson: TrainerLesson) => {
    const who = lesson.guest ?? names.name(lesson.requester);

    return lesson.partner ? `${who} a ${lesson.partner}` : who;
  };
  // Days on which the viewer has a confirmed lesson: there (and only there)
  // other people's confirmed lessons show their names, for swapping.
  const myDays = new Set(
    upcoming.filter((lesson) => lesson.status === "confirmed" && isMine(lesson)).map((lesson) => lesson.date),
  );
  const dayLessons = viewer.canManage
    ? []
    : upcoming
        // Not the written-in ones: nobody could answer a swap request there.
        .filter(
          (lesson) =>
            lesson.status === "confirmed" && !lesson.guest && !isMine(lesson) && myDays.has(lesson.date),
        )
        .map(
          (lesson): DayLesson => ({
            date: lesson.date,
            end: lesson.end,
            lessonId: lesson.id,
            requester: label(lesson),
            start: lesson.start,
          }),
        );
  const namedIds = new Set(dayLessons.map((lesson) => lesson.lessonId));
  const generated = generateSlots(windows, now);
  const shifts = plannedShifts(generated, active);
  const freeBefore = earlierFree(generated, active);
  const slots = generated.map((slot): LessonSlot => {
    const lesson = active.find((item) => overlaps(item, slot));

    if (!lesson) {
      return { ...slot, shiftTo: freeBefore.get(`${slot.date}|${slot.start}`), state: "free" };
    }

    if (isMine(lesson)) {
      return {
        ...slot,
        gap: shifts.has(lesson.id) || undefined,
        lessonId: lesson.id,
        state: lesson.status === "pending" ? "mine-pending" : "mine-confirmed",
      };
    }

    if (viewer.canManage) {
      return {
        ...slot,
        gap: shifts.has(lesson.id) || undefined,
        lessonId: lesson.id,
        requester: label(lesson),
        state: lesson.status as "confirmed" | "pending",
      };
    }

    return namedIds.has(lesson.id)
      ? { ...slot, lessonId: lesson.id, requester: label(lesson), state: "taken" }
      : { ...slot, state: "taken" };
  });
  const byId = new Map(upcoming.map((lesson) => [lesson.id, lesson]));
  const swaps = viewer.canManage
    ? []
    : readPendingSwaps(trainerKey).flatMap((swap): LessonSwap[] => {
        const asking = byId.get(swap.lesson_a);
        const asked = byId.get(swap.lesson_b);

        if (!asking || !asked || (!isMine(asking) && !isMine(asked))) {
          return [];
        }

        const [mine, theirs] = isMine(asking) ? [asking, asked] : [asked, asking];
        const pick = ({ date, end, id, start }: TrainerLesson) => ({ date, end, id, start });

        return [
          {
            direction: isMine(asking) ? "outgoing" : "incoming",
            id: swap.id,
            mine: pick(mine),
            otherName: label(theirs),
            theirs: pick(theirs),
          },
        ];
      });

  // Everything above compares account names; in what goes out they are
  // replaced by what people should read.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- left out on purpose
  const named = ({ phone, ...lesson }: TrainerLesson) => ({ ...lesson, requester: label(lesson) });
  // Only the trainer gets the phone number (for a WhatsApp message) – not
  // even the main administrator, who also manages the calendar (GDPR).
  const phones = new Map(
    viewerKey === trainerKey
      ? readStoredAdminUsersSync()
          .filter((user) => !user.deleted && user.phone)
          .map((user) => [normalizeUsername(user.username), user.phone as string])
      : [],
  );
  const forTrainer = (lesson: TrainerLesson) => ({
    ...named(lesson),
    shiftTo: shifts.get(lesson.id),
    phone:
      viewerKey !== trainerKey
        ? undefined
        : lesson.guest
          ? lesson.phone
          : phones.get(normalizeUsername(lesson.requester)),
  });

  return {
    canManage: viewer.canManage,
    dayLessons,
    isOwnCalendar: viewerKey === trainerKey,
    swaps,
    lessons: viewer.canManage
      ? upcoming.filter((lesson) => lesson.status === "confirmed").map(forTrainer)
      : [],
    mine: upcoming
      .filter((lesson) => isMine(lesson) && lesson.status !== "cancelled")
      .map((lesson) => ({ ...named(lesson), shiftTo: shifts.get(lesson.id) })),
    requests: viewer.canManage
      ? upcoming.filter((lesson) => lesson.status === "pending").map(forTrainer)
      : [],
    slots,
    trainer,
    trainerName: names.name(trainer),
    viewerPartner: getStoredPartner(viewerKey),
    windows: viewer.canManage ? windows : [],
  };
}

// The account's confirmed lessons with the club's trainers from that day on: as
// a dancer, a partner's ones and, as a trainer, those they give.
export function getCalendarLessons(username: string, partner: string | undefined, fromDate: string) {
  const own = normalizeUsername(username);
  const keys = [own, ...(partner ? [normalizeUsername(partner)] : [])];
  const names = createNameLookup();
  const rows = getDb()
    .prepare("SELECT * FROM trainer_lessons WHERE status = 'confirmed' AND date >= ? ORDER BY date, start")
    .all(fromDate) as Array<LessonRow & { trainer: string }>;

  return rows.flatMap((row) => {
    const lesson = rowToLesson(row);
    const isGiven = normalizeUsername(row.trainer) === own;

    if (!isGiven && !keys.some((key) => isRequestedBy(lesson, key))) {
      return [];
    }

    const who = [lesson.guest ?? names.name(lesson.requester), lesson.partner].filter(Boolean).join(" a ");

    return [{ date: lesson.date, end: lesson.end, id: lesson.id, isGiven, start: lesson.start, trainer: names.name(row.trainer), trainerAccount: row.trainer, who }];
  });
}

export function addTrainerWindow(trainer: string, input: TrainerWindowInput) {
  const trainerKey = normalizeUsername(trainer);
  const db = getDb();
  const { count } = db
    .prepare("SELECT COUNT(*) AS count FROM trainer_windows WHERE trainer = ?")
    .get(trainerKey) as { count: number };

  if (count >= maxWindowsPerTrainer) {
    return { error: "Je tu už příliš mnoho nabídek, nejdřív nějakou smaž." };
  }

  const isDuplicate = readWindows(trainerKey).some(
    (window) =>
      window.date === input.date &&
      window.weekday === input.weekday &&
      window.start === input.start &&
      window.end === input.end &&
      window.validFrom === input.validFrom &&
      window.validUntil === input.validUntil,
  );

  if (isDuplicate) {
    return { error: "Tuhle nabídku už máš." };
  }

  const id = randomUUID();

  db.prepare(
    `INSERT INTO trainer_windows
       (id, trainer, weekday, date, start, "end", lesson_minutes, valid_from, valid_until, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    trainerKey,
    input.weekday ?? null,
    input.date ?? null,
    input.start,
    input.end,
    input.lessonMinutes,
    input.validFrom ?? null,
    input.validUntil ?? null,
    new Date().toISOString(),
  );

  return { window: { ...input, id } };
}

// Lessons already requested or confirmed in the window stay.
export function deleteTrainerWindow(trainer: string, id: string) {
  return (
    getDb()
      .prepare("DELETE FROM trainer_windows WHERE id = ? AND trainer = ?")
      .run(id, normalizeUsername(trainer)).changes > 0
  );
}

export function requestLesson(input: {
  date: string;
  end: string;
  note?: string;
  // Who comes along; empty for a solo lesson.
  partner?: string;
  requester: string;
  start: string;
  trainer: string;
}) {
  const trainerKey = normalizeUsername(input.trainer);
  const db = getDb();

  if (trainerKey === normalizeUsername(input.requester)) {
    return { error: "O lekci u sebe žádat nejde.", status: 400 };
  }

  // One transaction, so two people cannot take the same slot at once.
  return db.transaction((): { error: string; status: number } | { lesson: TrainerLesson } => {
    const now = getPragueNow();
    const slot = generateSlots(readWindows(trainerKey), now).find(
      (item) => item.date === input.date && item.start === input.start && item.end === input.end,
    );

    if (!slot) {
      return { error: "Tento termín už trenér nenabízí.", status: 409 };
    }

    const lessons = readLessons(trainerKey, now.dateKey).filter(isActive);

    if (lessons.some((lesson) => overlaps(lesson, slot))) {
      return { error: "Termín už je obsazený.", status: 409 };
    }

    const pending = lessons.filter(
      (lesson) =>
        lesson.status === "pending" &&
        normalizeUsername(lesson.requester) === normalizeUsername(input.requester),
    ).length;

    if (pending >= maxPendingPerRequester) {
      return {
        error: `Čeká už ${maxPendingPerRequester} tvých žádostí. Počkej, až je trenér vyřídí.`,
        status: 429,
      };
    }

    const lesson: TrainerLesson = {
      date: slot.date,
      end: slot.end,
      id: randomUUID(),
      note: input.note || undefined,
      partner: input.partner || undefined,
      requester: input.requester,
      start: slot.start,
      status: "pending",
    };

    db.prepare(
      `INSERT INTO trainer_lessons (id, trainer, date, start, "end", requester, note, partner_name, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
    ).run(
      lesson.id,
      trainerKey,
      lesson.date,
      lesson.start,
      lesson.end,
      lesson.requester,
      lesson.note ?? null,
      lesson.partner ?? null,
      new Date().toISOString(),
    );

    return { lesson };
  })();
}

// The trainer writes in a lesson for somebody without an account: any free
// time (not only an offered slot), confirmed right away.
export function addGuestLesson(input: {
  actor: string;
  date: string;
  end: string;
  guest: string;
  note?: string;
  partner?: string;
  phone?: string;
  start: string;
  trainer: string;
}) {
  const trainerKey = normalizeUsername(input.trainer);
  const db = getDb();

  return db.transaction((): { error: string; status: number } | { lesson: TrainerLesson } => {
    const now = getPragueNow();
    const lesson: TrainerLesson = {
      date: input.date,
      end: input.end,
      guest: input.guest,
      id: randomUUID(),
      note: input.note || undefined,
      partner: input.partner || undefined,
      phone: input.phone || undefined,
      requester: trainerKey,
      start: input.start,
      status: "confirmed",
    };

    if (isPast(lesson, now)) {
      return { error: "Tento čas už je pryč.", status: 400 };
    }

    if (readLessons(trainerKey, now.dateKey).some((other) => isActive(other) && overlaps(other, lesson))) {
      return { error: "V tomto čase už máš jinou lekci nebo žádost.", status: 409 };
    }

    const createdAt = new Date().toISOString();

    db.prepare(
      `INSERT INTO trainer_lessons
         (id, trainer, date, start, "end", requester, note, partner_name, guest_name, guest_phone, status, created_at, decided_at, decided_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?)`,
    ).run(
      lesson.id,
      trainerKey,
      lesson.date,
      lesson.start,
      lesson.end,
      lesson.requester,
      lesson.note ?? null,
      lesson.partner ?? null,
      input.guest,
      lesson.phone ?? null,
      createdAt,
      createdAt,
      input.actor,
    );

    return { lesson };
  })();
}

// confirm / decline: the trainer (or an administrator) decides a pending
// request. cancel: the trainer, an administrator or the requester calls off
// a pending request or a confirmed lesson.
export function changeLesson(input: {
  action: "cancel" | "confirm" | "decline";
  actor: string;
  canManage: boolean;
  id: string;
  // Confirmed at this time even with free time before it: never moved.
  keepTime?: boolean;
  trainer: string;
}) {
  const db = getDb();
  const lesson = db
    .prepare('SELECT id, date, start, "end", requester, note, partner_name, guest_name, guest_phone, status, moved_from, move_until, move_state FROM trainer_lessons WHERE id = ? AND trainer = ?')
    .get(input.id, normalizeUsername(input.trainer)) as LessonRow | undefined;

  if (!lesson) {
    return { error: "Lekce nenalezena.", status: 404 };
  }

  const isRequester = isRequestedBy(rowToLesson(lesson), normalizeUsername(input.actor));

  if (input.action === "cancel" ? !input.canManage && !isRequester : !input.canManage) {
    return { error: "Na tuto lekci nemáš oprávnění.", status: 403 };
  }

  const allowedFrom: LessonStatus[] =
    input.action === "cancel" ? ["pending", "confirmed"] : ["pending"];

  if (!allowedFrom.includes(lesson.status)) {
    return { error: "Lekce už je vyřízená.", status: 409 };
  }

  const status: LessonStatus =
    input.action === "confirm" ? "confirmed" : input.action === "decline" ? "declined" : "cancelled";

  db.transaction(() => {
    const now = new Date().toISOString();

    db.prepare(
      "UPDATE trainer_lessons SET status = ?, decided_at = ?, decided_by = ? WHERE id = ?",
    ).run(status, now, input.actor, lesson.id);

    if (status === "confirmed" && input.keepTime) {
      db.prepare("UPDATE trainer_lessons SET move_state = 'kept' WHERE id = ? AND move_state IS NULL").run(lesson.id);
    }

    // A lesson that no longer takes place cannot be swapped.
    if (status !== "confirmed") {
      db.prepare(
        `UPDATE lesson_swaps SET status = 'cancelled', decided_at = ?
         WHERE status = 'pending' AND (lesson_a = ? OR lesson_b = ?)`,
      ).run(now, lesson.id, lesson.id);
    }
  })();

  return {
    lesson: {
      ...rowToLesson(lesson),
      moveState: status === "confirmed" && input.keepTime && !lesson.move_state ? "kept" : (lesson.move_state ?? undefined),
      status,
    },
  };
}

type SwapRow = { id: string; lesson_a: string; lesson_b: string };
type SwapResult = { error: string; status: number } | { swapped: boolean };

function readPendingSwaps(trainerKey: string) {
  return getDb()
    .prepare("SELECT id, lesson_a, lesson_b FROM lesson_swaps WHERE trainer = ? AND status = 'pending'")
    .all(trainerKey) as SwapRow[];
}

function readLesson(trainerKey: string, id: string) {
  const row = getDb()
    .prepare('SELECT id, date, start, "end", requester, note, partner_name, guest_name, guest_phone, status, moved_from, move_until, move_state FROM trainer_lessons WHERE id = ? AND trainer = ?')
    .get(id, trainerKey) as LessonRow | undefined;

  return row ? rowToLesson(row) : null;
}

// Both lessons must be confirmed, on the same day and not over yet.
function canSwap(mine: TrainerLesson | null, theirs: TrainerLesson | null, now: PragueNow) {
  return Boolean(
    mine &&
      theirs &&
      mine.status === "confirmed" &&
      theirs.status === "confirmed" &&
      mine.date === theirs.date &&
      !isPast(mine, now) &&
      !isPast(theirs, now),
  );
}

// Ask the owner of another confirmed lesson on the same day to swap times.
export function requestSwap(input: {
  actor: string;
  myLessonId: string;
  otherLessonId: string;
  trainer: string;
}): SwapResult {
  const trainerKey = normalizeUsername(input.trainer);
  const actorKey = normalizeUsername(input.actor);
  const db = getDb();

  return db.transaction((): SwapResult => {
    const mine = readLesson(trainerKey, input.myLessonId);
    const theirs = readLesson(trainerKey, input.otherLessonId);
    const now = getPragueNow();

    if (!mine || !isRequestedBy(mine, actorKey)) {
      return { error: "Prohodit můžeš jen svoji lekci.", status: 403 };
    }

    if (
      !theirs ||
      theirs.guest ||
      isRequestedBy(theirs, actorKey) ||
      !canSwap(mine, theirs, now)
    ) {
      return { error: "Prohodit jdou jen dvě potvrzené lekce ve stejný den.", status: 409 };
    }

    const isBusy = readPendingSwaps(trainerKey).some((swap) =>
      [swap.lesson_a, swap.lesson_b].some((id) => id === mine.id || id === theirs.id),
    );

    if (isBusy) {
      return { error: "O jedné z těchto lekcí se už jedná v jiné žádosti o prohození.", status: 409 };
    }

    const start = toTime(now.minutes);
    const marketRequest = db.prepare(`
      SELECT 1 FROM lesson_market_offers AS offer
      JOIN trainer_lessons AS slot ON slot.id = offer.lesson_id
      LEFT JOIN trainer_lessons AS counter ON counter.id = offer.candidate_lesson
      WHERE offer.closed_at IS NULL AND offer.candidate_key IS NOT NULL
        AND (slot.date, slot.start) > (?, ?)
        AND (offer.kind = 'transfer' OR (counter.date, counter.start) > (?, ?))
        AND (offer.lesson_id IN (?, ?) OR offer.candidate_lesson IN (?, ?))
    `).get(now.dateKey, start, now.dateKey, start, mine.id, theirs.id, mine.id, theirs.id);
    if (marketRequest) {
      return { error: "O jedné z těchto lekcí už se jedná v burze.", status: 409 };
    }

    db.prepare(
      `INSERT INTO lesson_swaps (id, trainer, lesson_a, lesson_b, status, created_at)
       VALUES (?, ?, ?, ?, 'pending', ?)`,
    ).run(randomUUID(), trainerKey, mine.id, theirs.id, new Date().toISOString());

    return { swapped: false };
  }).immediate();
}

// accept / decline: by the person who was asked. cancel: by the one who asked.
// Accepting exchanges the two people (and their notes) between the two times.
export function changeSwap(input: {
  action: "accept" | "cancel" | "decline";
  actor: string;
  id: string;
  trainer: string;
}): SwapResult {
  const trainerKey = normalizeUsername(input.trainer);
  const actorKey = normalizeUsername(input.actor);
  const db = getDb();

  return db.transaction((): SwapResult => {
    const swap = db
      .prepare("SELECT id, lesson_a, lesson_b FROM lesson_swaps WHERE id = ? AND trainer = ? AND status = 'pending'")
      .get(input.id, trainerKey) as SwapRow | undefined;

    if (!swap) {
      return { error: "Tato žádost o prohození už neplatí.", status: 404 };
    }

    const asking = readLesson(trainerKey, swap.lesson_a);
    const asked = readLesson(trainerKey, swap.lesson_b);
    const decider = input.action === "cancel" ? asking : asked;

    if (!decider || normalizeUsername(decider.requester) !== actorKey) {
      return { error: "Na tuto žádost nemáš oprávnění.", status: 403 };
    }

    const now = new Date().toISOString();
    const finish = (status: string) =>
      db.prepare("UPDATE lesson_swaps SET status = ?, decided_at = ? WHERE id = ?").run(status, now, swap.id);

    if (input.action !== "accept") {
      finish(input.action === "cancel" ? "cancelled" : "declined");
      return { swapped: false };
    }

    if (!asking || !asked || !canSwap(asking, asked, getPragueNow())) {
      finish("cancelled");
      return { error: "Lekce už prohodit nejde (některá se změnila nebo proběhla).", status: 409 };
    }

    const move = db.prepare("UPDATE trainer_lessons SET requester = ?, note = ?, partner_name = ? WHERE id = ?");

    move.run(asked.requester, asked.note ?? null, asked.partner ?? null, asking.id);
    move.run(asking.requester, asking.note ?? null, asking.partner ?? null, asked.id);
    finish("accepted");

    return { swapped: true };
  })();
}

// The trainer an invite link (/pozvanka/<trainer's account>) belongs to. Every
// trainer has one permanent link. Links with a random code, handed out before,
// keep working.
export async function findTrainerByInvite(value: string) {
  const trainer = await findTrainer(value);

  if (trainer || !/^[A-Za-z0-9_-]{16,64}$/.test(value)) {
    return trainer;
  }

  const row = getDb()
    .prepare("SELECT trainer FROM trainer_invites WHERE token = ?")
    .get(value) as { trainer: string } | undefined;

  return row ? findTrainer(row.trainer) : null;
}

function readWindows(trainerKey: string): TrainerWindow[] {
  const rows = getDb()
    .prepare(
      `SELECT id, weekday, date, start, "end", lesson_minutes, valid_from, valid_until
       FROM trainer_windows WHERE trainer = ? ORDER BY weekday IS NULL, weekday, date, start`,
    )
    .all(trainerKey) as WindowRow[];

  return rows.map((row) => ({
    date: row.date ?? undefined,
    end: row.end,
    id: row.id,
    lessonMinutes: row.lesson_minutes,
    start: row.start,
    validFrom: row.valid_from ?? undefined,
    validUntil: row.valid_until ?? undefined,
    weekday: row.weekday ?? undefined,
  }));
}

function readLessons(trainerKey: string, fromDate: string) {
  const rows = getDb()
    .prepare(
      `SELECT id, date, start, "end", requester, note, partner_name, guest_name, guest_phone, status, moved_from, move_until, move_state FROM trainer_lessons
       WHERE trainer = ? AND date >= ? ORDER BY date, start`,
    )
    .all(trainerKey, fromDate) as LessonRow[];

  return rows.map(rowToLesson);
}

function rowToLesson(row: LessonRow): TrainerLesson {
  return {
    date: row.date,
    end: row.end,
    guest: row.guest_name ?? undefined,
    id: row.id,
    note: row.note ?? undefined,
    partner: row.partner_name ?? undefined,
    phone: row.guest_phone ?? undefined,
    movedFrom: row.moved_from ?? undefined,
    moveState: row.move_state ?? undefined,
    moveUntil: row.move_until ?? undefined,
    requester: row.requester,
    start: row.start,
    status: row.status,
  };
}

// Lessons should follow each other from the start of the trainer's time, so
// no gaps are left (one in the morning, one in the evening). Anybody may book
// any time; a lesson with free time before it in the same stretch is moved
// there 24 hours before it (dancers then have an hour to confirm it). The
// trainer's written-in lessons and those moved already stay where they are.
// Lesson id → the time it would move to.
// For each free time with free time before it in the same stretch: the
// earliest of those, where a lesson booked there would move ("date|start").
function earlierFree(slots: Array<{ date: string; end: string; start: string }>, lessons: TrainerLesson[]) {
  const result = new Map<string, { end: string; start: string }>();
  let previous: { date: string; end: string } | null = null;
  let first: { end: string; start: string } | null = null;

  for (const slot of slots) {
    // A new day or a break starts a new stretch.
    if (!previous || previous.date !== slot.date || previous.end < slot.start) {
      first = null;
    }

    if (!lessons.some((lesson) => overlaps(lesson, slot))) {
      if (first) {
        result.set(`${slot.date}|${slot.start}`, { end: first.end, start: first.start });
      } else {
        first = slot;
      }
    }

    previous = slot;
  }

  return result;
}

function plannedShifts(slots: Array<{ date: string; end: string; start: string }>, lessons: TrainerLesson[]) {
  const shifts = new Map<string, { end: string; start: string }>();
  let stretch: Array<{ date: string; end: string; start: string }> = [];

  const settle = () => {
    // Which slot each lesson holds, then the movable ones go to the earliest free.
    const taken = stretch.map((slot) => lessons.find((lesson) => overlaps(lesson, slot)) ?? null);
    const free = stretch.map((_, index) => taken[index] === null);

    taken.forEach((lesson, index) => {
      if (!lesson || lesson.guest || lesson.moveState || lesson.start !== stretch[index].start) {
        return;
      }

      const target = free.findIndex((isFree, position) => isFree && position < index);

      if (target >= 0) {
        free[target] = false;
        free[index] = true;
        shifts.set(lesson.id, { end: stretch[target].end, start: stretch[target].start });
      }
    });
    stretch = [];
  };

  for (const slot of slots) {
    const previous = stretch.at(-1);

    if (previous && (previous.date !== slot.date || previous.end < slot.start)) {
      settle();
    }

    stretch.push(slot);
  }

  settle();

  return shifts;
}

const minute = 60_000;

// Every minute (instrumentation-node.ts): lessons that start within 24 hours
// and have free time before them move there, and the dancers are asked to
// confirm it within an hour; an unanswered move is reported to the trainer.
export async function runLessonShifts(notify: (usernames: string[], title: string, body: string) => Promise<unknown>) {
  const db = getDb();
  const now = getPragueNow();
  const nowMs = Date.now();
  const names = createNameLookup();

  for (const row of db
    .prepare("SELECT id, trainer, requester, date, start, \"end\" FROM trainer_lessons WHERE move_state = 'asked' AND move_until < ?")
    .all(new Date(nowMs).toISOString()) as Array<{ date: string; end: string; id: string; requester: string; start: string; trainer: string }>) {
    db.prepare("UPDATE trainer_lessons SET move_state = 'expired' WHERE id = ?").run(row.id);
    await notify(
      [row.trainer],
      "Posun lekce nepotvrzený",
      `${names.name(row.requester)} nepotvrdil/a posun lekce na ${row.start} (${row.date}). Domluvte se.`,
    );
  }

  const trainers = db.prepare("SELECT DISTINCT trainer FROM trainer_lessons WHERE date BETWEEN ? AND ?").all(
    now.dateKey,
    shiftDayKey(now.dateKey, 1),
  ) as Array<{ trainer: string }>;

  for (const { trainer } of trainers) {
    const lessons = readLessons(trainer, now.dateKey).filter(isActive);
    const shifts = plannedShifts(generateSlots(readWindows(trainer), now), lessons);

    for (const lesson of lessons) {
      const target = shifts.get(lesson.id);
      const startsIn = pragueTimestamp(lesson.date, lesson.start) - nowMs;

      if (!target || startsIn > 24 * 60 * minute || startsIn <= 0) {
        continue;
      }

      const until = new Date(nowMs + 60 * minute).toISOString();

      db.prepare(
        `UPDATE trainer_lessons SET start = ?, "end" = ?, moved_from = ?, move_until = ?, move_state = 'asked'
         WHERE id = ? AND move_state IS NULL`,
      ).run(target.start, target.end, `${lesson.start}–${lesson.end}`, until, lesson.id);
      await notify(
        [lesson.requester],
        "Lekce se posunula",
        `${names.name(trainer)}: lekce z ${lesson.start} je teď v ${target.start} (${lesson.date}). Potvrď to do hodiny v aplikaci, jinak se domluv přímo s trenérem.`,
      );
    }
  }
}

function shiftDayKey(key: string, days: number) {
  const date = new Date(`${key}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// A Prague date and time as a timestamp (summer and winter time).
function pragueTimestamp(dateKey: string, time: string) {
  const guess = Date.parse(`${dateKey}T${time}:00Z`);
  const shown = new Date(guess).toLocaleString("en-US", { hour12: false, timeZone: "Europe/Prague" });
  const offset = Date.parse(`${shown} UTC`) - guess;

  return guess - offset;
}

// The dancer's answer to a move: keep it, or back to the original time.
export function answerShift(input: { accept: boolean; actor: string; id: string; trainer: string }) {
  const trainerKey = normalizeUsername(input.trainer);
  const row = getDb()
    .prepare('SELECT requester, moved_from, move_state, move_until, date FROM trainer_lessons WHERE id = ? AND trainer = ?')
    .get(input.id, trainerKey) as { date: string; move_state: string | null; move_until: string | null; moved_from: string | null; requester: string } | undefined;

  if (!row || normalizeUsername(row.requester) !== normalizeUsername(input.actor)) {
    return { error: "Tohle potvrdit nemůžeš.", status: 403 };
  }

  if (row.move_state !== "asked" || !row.move_until || row.move_until < new Date().toISOString()) {
    return { error: "Na potvrzení už je pozdě, domluv se přímo s trenérem.", status: 409 };
  }

  if (input.accept) {
    getDb().prepare("UPDATE trainer_lessons SET move_state = 'confirmed' WHERE id = ?").run(input.id);
    return { message: "Posun je potvrzený." };
  }

  const [start, end] = (row.moved_from ?? "").split("–");
  const taken = readLessons(trainerKey, row.date)
    .filter(isActive)
    .some((lesson) => lesson.id !== input.id && lesson.date === row.date && overlaps(lesson, { date: row.date, end, start }));

  if (!start || !end || taken) {
    getDb().prepare("UPDATE trainer_lessons SET move_state = 'declined' WHERE id = ?").run(input.id);
    return { message: "Původní čas už je obsazený. Domluv se přímo s trenérem." };
  }

  getDb()
    .prepare('UPDATE trainer_lessons SET start = ?, "end" = ?, move_state = \'declined\' WHERE id = ?')
    .run(start, end, input.id);

  return { message: "Lekce zůstává v původním čase." };
}

// Future lesson slots from the windows, earliest first, without overlaps.
function generateSlots(windows: TrainerWindow[], now: PragueNow) {
  const slots: Array<{ date: string; end: string; start: string }> = [];
  const today = new Date(`${now.dateKey}T12:00:00Z`);

  for (let offset = 0; offset <= horizonDays; offset += 1) {
    const date = new Date(today);
    date.setUTCDate(today.getUTCDate() + offset);
    const dateKey = date.toISOString().slice(0, 10);
    const weekday = date.getUTCDay() || 7;
    const daySlots: Array<{ date: string; end: string; start: string }> = [];

    for (const window of windows) {
      const applies = window.date
        ? window.date === dateKey
        : window.weekday === weekday &&
          (!window.validFrom || dateKey >= window.validFrom) &&
          (!window.validUntil || dateKey <= window.validUntil);

      if (!applies) {
        continue;
      }

      const windowEnd = toMinutes(window.end);

      for (
        let start = toMinutes(window.start);
        start + window.lessonMinutes <= windowEnd;
        start += window.lessonMinutes
      ) {
        if (offset === 0 && start <= now.minutes) {
          continue;
        }

        daySlots.push({
          date: dateKey,
          end: toTime(start + window.lessonMinutes),
          start: toTime(start),
        });
      }
    }

    daySlots.sort((left, right) => left.start.localeCompare(right.start));

    for (const slot of daySlots) {
      const previous = slots[slots.length - 1];

      // Two windows covering the same time offer it only once.
      if (!previous || previous.date !== slot.date || previous.end <= slot.start) {
        slots.push(slot);
      }
    }
  }

  return slots;
}

// The linked partner (their own account).
function getStoredPartner(usernameKey: string) {
  return getUserProfile(usernameKey).partnerName;
}

// A lesson the trainer wrote in belongs to no account.
function isRequestedBy(lesson: TrainerLesson, usernameKey: string) {
  return !lesson.guest && normalizeUsername(lesson.requester) === usernameKey;
}

function isActive(lesson: TrainerLesson) {
  return lesson.status === "pending" || lesson.status === "confirmed";
}

function isPast(lesson: TrainerLesson, now: PragueNow) {
  return lesson.date < now.dateKey || (lesson.date === now.dateKey && toMinutes(lesson.end) <= now.minutes);
}

function overlaps(
  left: { date: string; end: string; start: string },
  right: { date: string; end: string; start: string },
) {
  return left.date === right.date && left.start < right.end && right.start < left.end;
}

type PragueNow = { dateKey: string; minutes: number };

export function getPragueNow(): PragueNow {
  const parts = Object.fromEntries(
    pragueFormatter.formatToParts(new Date()).map((part) => [part.type, part.value]),
  );

  return {
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

function toMinutes(time: string) {
  const [hours, minutes] = time.split(":").map(Number);

  return hours * 60 + minutes;
}

function toTime(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}
