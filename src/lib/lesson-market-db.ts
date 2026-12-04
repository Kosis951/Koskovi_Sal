import { randomUUID } from "node:crypto";
import { normalizeUsername } from "@/lib/auth";
import { getDb } from "@/lib/db";
import type { MarketBoard, MarketKind, MarketLesson } from "@/lib/lesson-market";
import { getPragueNow } from "@/lib/lessons-db";

type Trainer = { trainer: string; name: string };
type LessonRow = MarketLesson & {
  requester: string;
  note: string | null;
  partner_name: string | null;
};
type OfferRow = {
  id: string;
  lesson_id: string;
  owner_key: string;
  kind: MarketKind;
  price: number | null;
  candidate_key: string | null;
  candidate_name: string | null;
  request_id: string | null;
  candidate_lesson: string | null;
  candidate_partner: string | null;
};
type Mutation = {
  message: string;
  notify?: { users: string[]; title: string; body: string };
} | { error: string; status: number };

const pendingReset = "candidate_key = NULL, candidate_name = NULL, request_id = NULL, candidate_lesson = NULL, candidate_partner = NULL";
const unavailable = { error: "Tahle nabídka už není dostupná.", status: 409 };
const invalidLesson = { error: "Vyber svoji budoucí potvrzenou lekci.", status: 409 };

function futureLessons() {
  const { dateKey, minutes } = getPragueNow();
  const start = `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

  return getDb().prepare(
    `SELECT id, trainer, date, start, "end", requester, note, partner_name
     FROM trainer_lessons
     WHERE status = 'confirmed' AND guest_name IS NULL AND move_state IS NOT 'asked'
       AND (date, start) > (?, ?)
     ORDER BY date, start`,
  ).all(dateKey, start) as LessonRow[];
}

function openOffers() {
  return getDb().prepare("SELECT * FROM lesson_market_offers WHERE closed_at IS NULL").all() as OfferRow[];
}

function term({ id, trainer, date, start, end }: MarketLesson): MarketLesson {
  return { id, trainer, date, start, end };
}

function pending(offer: OfferRow, lessons: Map<string, LessonRow>) {
  return offer.candidate_key !== null &&
    (offer.kind === "transfer" || (offer.candidate_lesson !== null && lessons.has(offer.candidate_lesson)));
}

export function marketBoard(viewer: string, trainers: Trainer[]): MarketBoard {
  const username = normalizeUsername(viewer);
  const allowed = new Set(trainers.map(({ trainer }) => normalizeUsername(trainer)));
  const rows = futureLessons().filter(({ trainer }) => allowed.has(trainer));
  const lessons = new Map(rows.map((lesson) => [lesson.id, lesson]));
  const offers = openOffers();
  const used = new Set<string>();
  const following = new Set((getDb().prepare(
    "SELECT trainer FROM lesson_market_follows WHERE username = ?",
  ).all(username) as Array<{ trainer: string }>).map(({ trainer }) => trainer));

  const visibleOffers: MarketBoard["offers"] = [];
  for (const offer of offers) {
    const lesson = lessons.get(offer.lesson_id);
    if (!lesson) continue;

    const mine = offer.owner_key === username;
    const reserved = pending(offer, lessons);
    const requestedByMe = reserved && offer.candidate_key === username;
    const other = reserved && offer.candidate_lesson ? lessons.get(offer.candidate_lesson) : undefined;
    used.add(lesson.id);
    if (other) used.add(other.id);
    visibleOffers.push({
      id: offer.id,
      lesson: term(lesson),
      kind: offer.kind,
      price: offer.price,
      mine,
      reserved,
      requestedByMe,
      requestId: reserved && (mine || requestedByMe) ? (offer.request_id ?? undefined) : undefined,
      counterpart: mine && reserved && offer.candidate_name
        ? { name: offer.candidate_name, lesson: other ? term(other) : undefined }
        : undefined,
    });
  }

  return {
    offers: visibleOffers.sort((a, b) => `${a.lesson.date} ${a.lesson.start}`.localeCompare(`${b.lesson.date} ${b.lesson.start}`)),
    myLessons: rows.filter((lesson) => normalizeUsername(lesson.requester) === username && !used.has(lesson.id)).map(term),
    trainers: trainers.map(({ trainer, name }) => ({
      trainer: normalizeUsername(trainer), name, following: following.has(normalizeUsername(trainer)),
    })),
  };
}

export function setMarketFollow(username: string, trainer: string, enabled: boolean) {
  getDb().prepare(enabled
    ? "INSERT OR IGNORE INTO lesson_market_follows (username, trainer) VALUES (?, ?)"
    : "DELETE FROM lesson_market_follows WHERE username = ? AND trainer = ?",
  ).run(normalizeUsername(username), trainer);
}

function marketplaceTransaction(work: (lessons: Map<string, LessonRow>) => Mutation) {
  const db = getDb();

  return db.transaction(() => {
    const lessons = new Map(futureLessons().map((lesson) => [lesson.id, lesson]));
    for (const offer of openOffers()) {
      if (!lessons.has(offer.lesson_id)) {
        db.prepare("UPDATE lesson_market_offers SET closed_at = ? WHERE id = ?").run(new Date().toISOString(), offer.id);
      } else if (offer.candidate_key && !pending(offer, lessons)) {
        db.prepare(`UPDATE lesson_market_offers SET ${pendingReset} WHERE id = ?`).run(offer.id);
      }
    }

    return work(lessons);
  }).immediate();
}

function activeForLesson(id: string) {
  return getDb().prepare(
    "SELECT 1 FROM lesson_market_offers WHERE closed_at IS NULL AND (lesson_id = ? OR candidate_lesson = ?)",
  ).get(id, id);
}

function directRequest(id: string) {
  return getDb().prepare(
    "SELECT 1 FROM lesson_swaps WHERE status = 'pending' AND (lesson_a = ? OR lesson_b = ?)",
  ).get(id, id);
}

export function publishMarketOffer(actor: string, trainerNames: Map<string, string>, lessonId: string, kind: MarketKind, price: number | null): Mutation {
  const owner = normalizeUsername(actor);
  return marketplaceTransaction((lessons) => {
    const lesson = lessons.get(lessonId);
    if (!lesson || !trainerNames.has(lesson.trainer) || normalizeUsername(lesson.requester) !== owner) return invalidLesson;
    if (activeForLesson(lessonId) || directRequest(lessonId)) {
      return { error: "Tahle lekce už je v nabídce nebo čeká na výměnu.", status: 409 };
    }

    const db = getDb();
    db.prepare(`
      INSERT INTO lesson_market_offers (id, lesson_id, owner_key, kind, price)
      VALUES (?, ?, ?, ?, ?)
    `).run(randomUUID(), lessonId, owner, kind, price);
    const users = (db.prepare(
      "SELECT username FROM lesson_market_follows WHERE trainer = ? AND username <> ?",
    ).all(lesson.trainer, owner) as Array<{ username: string }>).map(({ username }) => username);

    return {
      message: "Nabídka je v burze.",
      notify: {
        users,
        title: "Nová nabídka v burze lekcí",
        body: `${trainerNames.get(lesson.trainer)} · ${lesson.start}–${lesson.end}. Podrobnosti najdeš v burze.`,
      },
    };
  });
}

export function requestMarketOffer(input: {
  actor: string;
  actorName: string;
  id: string;
  lessonId: string | null;
  partner: string | null;
  trainers: Map<string, string>;
}): Mutation {
  const key = normalizeUsername(input.actor);
  return marketplaceTransaction((lessons) => {
    const db = getDb();
    const offer = openOffers().find(({ id }) => id === input.id);
    const lesson = offer && lessons.get(offer.lesson_id);
    if (!offer || !lesson || !input.trainers.has(lesson.trainer) || offer.owner_key === key || offer.candidate_key) return unavailable;
    if (directRequest(lesson.id)) return { error: "O lekci už se jedná v jiné výměně.", status: 409 };

    let counter: LessonRow | undefined;
    if (offer.kind === "swap") {
      counter = input.lessonId ? lessons.get(input.lessonId) : undefined;
      if (!counter || counter.trainer !== lesson.trainer || normalizeUsername(counter.requester) !== key ||
          activeForLesson(counter.id) || directRequest(counter.id)) {
        return { error: "Nabídni svoji volnou potvrzenou lekci u stejného trenéra.", status: 409 };
      }
    }

    db.prepare(`
      UPDATE lesson_market_offers
      SET candidate_key = ?, candidate_name = ?, request_id = ?, candidate_lesson = ?, candidate_partner = ?
      WHERE id = ?
    `).run(key, input.actorName, randomUUID(), counter?.id ?? null, offer.kind === "transfer" ? input.partner : null, offer.id);

    return {
      message: "Žádost je odeslaná. Počkej, až ji majitel potvrdí.",
      notify: { users: [offer.owner_key], title: "Zájem o lekci v burze", body: "V burze čeká nová žádost o tvoji lekci." },
    };
  });
}

function conflicts(username: string, target: MarketLesson, excluded: string[]) {
  return (getDb().prepare(`
    SELECT id, requester FROM trainer_lessons
    WHERE date = ? AND start < ? AND "end" > ? AND status IN ('confirmed', 'pending') AND guest_name IS NULL
  `).all(target.date, target.end, target.start) as Array<{ id: string; requester: string }>)
    .some((row) => !excluded.includes(row.id) && normalizeUsername(row.requester) === username);
}

export function changeMarketOffer(input: {
  actor: string;
  action: "accept" | "decline" | "withdraw" | "cancel";
  id: string;
  requestId: string | null;
  trainers: Map<string, string>;
}): Mutation {
  const key = normalizeUsername(input.actor);
  return marketplaceTransaction((lessons) => {
    const db = getDb();
    const offer = openOffers().find(({ id }) => id === input.id);
    const lesson = offer && lessons.get(offer.lesson_id);
    if (!offer || !lesson || !input.trainers.has(lesson.trainer)) return unavailable;
    if (input.action !== "withdraw" && (!input.requestId || offer.request_id !== input.requestId)) {
      return { error: "Žádost se mezitím změnila. Obnov burzu a zkus to znovu.", status: 409 };
    }
    const close = () => db.prepare("UPDATE lesson_market_offers SET closed_at = ? WHERE id = ?").run(new Date().toISOString(), offer.id);

    if (input.action === "cancel") {
      if (offer.candidate_key !== key) return unavailable;
      db.prepare(`UPDATE lesson_market_offers SET ${pendingReset} WHERE id = ?`).run(offer.id);
      return { message: "Žádost je zrušená." };
    }
    if (offer.owner_key !== key) return { error: "Tuhle nabídku může upravit jen její majitel.", status: 403 };
    if (input.action === "decline" || input.action === "withdraw") {
      if (input.action === "withdraw") close();
      else if (!offer.candidate_key) return unavailable;
      else db.prepare(`UPDATE lesson_market_offers SET ${pendingReset} WHERE id = ?`).run(offer.id);
      return {
        message: input.action === "withdraw" ? "Nabídka je stažená." : "Žádost je odmítnutá. Nabídka zůstává v burze.",
        notify: offer.candidate_key
          ? { users: [offer.candidate_key], title: "Změna v burze lekcí", body: "Žádost o lekci nebyla přijata." }
          : undefined,
      };
    }

    if (!offer.candidate_key || !offer.candidate_name) return unavailable;
    const counter = offer.candidate_lesson ? lessons.get(offer.candidate_lesson) : undefined;
    if (offer.kind === "swap" && (!counter || counter.trainer !== lesson.trainer ||
        normalizeUsername(counter.requester) !== offer.candidate_key)) return unavailable;
    if (directRequest(lesson.id) || (counter && directRequest(counter.id))) {
      return { error: "Nejdřív vyřeš čekající žádost o prohození v kalendáři.", status: 409 };
    }
    const affected = counter ? [lesson.id, counter.id] : [lesson.id];
    if (conflicts(offer.candidate_key, lesson, affected) || (counter && conflicts(key, counter, affected))) {
      return { error: "Nový termín se překrývá s jinou lekcí. Žádost můžeš odmítnout.", status: 409 };
    }

    close();
    const reassign = db.prepare(`
      UPDATE trainer_lessons SET requester = ?, note = ?, partner_name = ?, moved_from = NULL, move_until = NULL, move_state = 'kept'
      WHERE id = ?
    `);
    reassign.run(offer.candidate_name, counter?.note ?? null, counter?.partner_name ?? offer.candidate_partner, lesson.id);
    if (counter) reassign.run(lesson.requester, lesson.note, lesson.partner_name, counter.id);

    return {
      message: counter ? "Lekce jsou vyměněné." : "Lekce je převedená na zájemce.",
      notify: {
        users: [offer.candidate_key, lesson.trainer],
        title: counter ? "Výměna lekcí potvrzena" : "Převzetí lekce potvrzeno",
        body: "Aktuální termíny najdeš v kalendáři lekcí.",
      },
    };
  });
}
