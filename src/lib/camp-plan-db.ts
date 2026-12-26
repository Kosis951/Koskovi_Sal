import { randomBytes } from "node:crypto";
import { getAdminUsers } from "@/lib/admin-users-db";
import { createNameLookup, normalizeUsername, type AdminAccess } from "@/lib/auth";
import { getCampGuests, registrationsAtCamp } from "@/lib/camp-guests-db";
import { isPresent, nameless, ownPlanLessons, parsePlan, planName, trainerDays, type CampPlan } from "@/lib/camp-plan";
import { daySheets } from "@/lib/camp-sheet";
import { campTimetable, oneLessonPerTime, type SeenTimetable } from "@/lib/camp-timetable";
import { plural, sortedDays, type Camp, type CampRegistration, type CampTeaching, type CampTimetableLink } from "@/lib/camps";
import { campTodayKey, getCamp, getCamps, getPaymentTokens, getRegistrations } from "@/lib/camps-db";
import { getDb } from "@/lib/db";
import { siteUrl } from "@/lib/mail";
import { can } from "@/lib/permissions";

export function getCampPlan(camp: Camp): CampPlan | null {
  const row = getDb().prepare("SELECT data FROM camp_plans WHERE camp_id = ?").get(camp.id) as { data: string } | undefined;

  if (!row) {
    return null;
  }

  const data = JSON.parse(row.data) as CampPlan;
  // Without the days and trainers the camp no longer has.
  const plan = parsePlan(camp, data);

  return plan ? { ...plan, updatedAt: data.updatedAt } : null;
}

export function saveCampPlan(campId: string, plan: CampPlan): CampPlan {
  const saved = { ...plan, updatedAt: new Date().toISOString() };

  getDb()
    .prepare("INSERT INTO camp_plans (camp_id, data) VALUES (?, ?) ON CONFLICT(camp_id) DO UPDATE SET data = excluded.data")
    .run(campId, JSON.stringify(saved));

  return saved;
}

// The address of each trainer's lessons, to send them (by the trainer's id).
export function getTrainerLinks(camp: Camp): Record<string, string> {
  const db = getDb();
  const add = db.prepare("INSERT OR IGNORE INTO camp_trainer_links (token, camp_id, trainer_id, created_at) VALUES (?, ?, ?, ?)");

  for (const trainer of camp.trainers) {
    add.run(randomBytes(18).toString("base64url"), camp.id, trainer.id, new Date().toISOString());
  }

  const rows = db.prepare("SELECT token, trainer_id FROM camp_trainer_links WHERE camp_id = ?").all(camp.id) as Array<{
    token: string;
    trainer_id: string;
  }>;

  return Object.fromEntries(
    rows
      .filter((row) => camp.trainers.some((trainer) => trainer.id === row.trainer_id))
      .map((row) => [row.trainer_id, siteUrl(`/soustredeni/trener/${row.token}`)]),
  );
}

export function getTrainerByLink(token: string) {
  const row = getDb().prepare("SELECT camp_id, trainer_id FROM camp_trainer_links WHERE token = ?").get(token) as
    | { camp_id: string; trainer_id: string }
    | undefined;
  const camp = row ? getCamp(row.camp_id) : null;
  const trainer = camp?.trainers.find((item) => item.id === row?.trainer_id);

  return camp && trainer ? { camp, trainer } : null;
}

// The accounts that show the trainers' lessons (by the trainer's id); the
// others have only the link.
export function getTrainerAccounts(camp: Camp): Record<string, string> {
  const rows = getDb()
    .prepare("SELECT trainer_id, username FROM camp_trainer_links WHERE camp_id = ? AND username IS NOT NULL")
    .all(camp.id) as Array<{ trainer_id: string; username: string }>;

  return Object.fromEntries(rows.map((row) => [row.trainer_id, row.username]));
}

// The accounts to choose from: everyone but dancers, as somebody from the
// administration may teach at a camp too.
export async function getTeacherAccounts() {
  const names = createNameLookup();

  return (await getAdminUsers())
    .filter((user) => user.role !== "viewer")
    .map((user) => ({ name: names.name(user.username), trainer: user.username }))
    .sort((left, right) => left.name.localeCompare(right.name, "cs"));
}

export function setTrainerAccount(camp: Camp, trainerId: string, username: string | null) {
  // The link is made together with the others.
  getTrainerLinks(camp);
  getDb()
    .prepare("UPDATE camp_trainer_links SET username = ? WHERE camp_id = ? AND trainer_id = ?")
    .run(username, camp.id, trainerId);
}

// The camps where this account teaches, until they are over.
export function getTeaching(username: string): CampTeaching[] {
  const key = normalizeUsername(username);
  const rows = getDb().prepare("SELECT token, username FROM camp_trainer_links WHERE username IS NOT NULL").all() as Array<{
    token: string;
    username: string;
  }>;

  return rows
    .filter((row) => normalizeUsername(row.username) === key)
    .flatMap(({ token }) => {
      const found = getTrainerByLink(token);
      const days = found ? sortedDays(found.camp) : [];

      return found && days.length > 0 && days[days.length - 1].date >= campTodayKey()
        ? [{ from: days[0].date, title: found.camp.title, to: days[days.length - 1].date, token, trainer: found.trainer.name }]
        : [];
    })
    .sort((left, right) => left.from.localeCompare(right.from));
}

// What the trainer's link shows: whom and when they teach. Always the
// timetable saved last, also before people see it.
export function getTrainerSchedule(token: string) {
  const found = getTrainerByLink(token);

  if (!found) {
    return null;
  }

  const { camp, trainer } = found;
  const plan = getCampPlan(camp);
  const people = getRegistrations(camp.id).filter((registration) => !registration.cancelledAt);
  const days = sortedDays(camp);

  return {
    camp: { from: days[0]?.date ?? "", place: camp.place, title: camp.title, to: days.at(-1)?.date ?? "" },
    days: plan ? trainerDays(camp, people, plan, trainer.id) : [],
    trainer: trainer.name,
    updatedAt: plan?.updatedAt ?? null,
  };
}

export type GuestLink = { id: string; lessons: number; link: string; name: string; names: string[]; note: string };

// The links of the couples without an account, and whose lessons they show in
// the timetable saved last.
export function getGuestLinks(camp: Camp): GuestLink[] {
  const guests = getCampGuests(camp.id);
  const registrations = getRegistrations(camp.id).filter((registration) => !registration.cancelledAt);
  const { ofGuest } = registrationsAtCamp(registrations, guests);
  const planned = getCampPlan(camp)?.lessons ?? [];

  return guests.map((guest) => {
    const own = registrations.filter(({ id }) => ofGuest(guest).includes(id));
    const lessons = planned.filter((lesson) => own.some(({ id }) => id === lesson.registrationId)).length;

    return {
      id: guest.token,
      lessons,
      link: siteUrl(`/soustredeni/par/${guest.token}`),
      name: guest.names.join(" a "),
      names: guest.names,
      note:
        own.length === 0
          ? "V přihláškách tahle jména nejsou, zkontroluj příjmení."
          : `V rozpisu ${own.map(planName).join(", ")}: ${lessons > 0 ? `${lessons} ${plural(lessons, "lekce", "lekce", "lekcí")}` : "zatím žádná lekce"}`,
    };
  });
}

// Who looks at the published timetable: the account, and the tokens of the
// registrations sent without one (the browser or the app remembers them) or of
// a couple's link.
export type TimetableViewer = { access: AdminAccess | null; tokens?: string[] };

// The published timetable for that person. Until the camp starts, people see
// only that there is a lesson, and the names in their own ones; the names of
// the others are not sent at all. From the first day everybody sees everything,
// as those who manage the camps always do.
function publishedPlan(campId: string, { access, tokens = [] }: TimetableViewer) {
  const camp = getCamp(campId);
  const plan = camp ? getCampPlan(camp) : null;

  if (!camp || !plan?.isPublished) {
    return null;
  }

  const registrations = getRegistrations(camp.id).filter((registration) => !registration.cancelledAt);
  const start = sortedDays(camp)[0]?.date ?? "";
  const isBefore = campTodayKey() < start;
  const isManager = can.manageCamps(access);
  const key = access ? normalizeUsername(access.username) : null;
  const tokenOf = getPaymentTokens(camp.id);
  const guests = getCampGuests(camp.id);
  const opened = guests.filter(({ token }) => tokens.includes(token));
  const { ofAccount, ofChildren, ofGuest } = registrationsAtCamp(registrations, guests);
  const isParent = access !== null && ofChildren(access.username).length > 0;
  const mine = new Set([
    ...(access ? ofAccount(access.username) : []),
    ...opened.flatMap(ofGuest),
    ...registrations
      .filter(
        ({ id, username }) =>
          tokens.includes(tokenOf.get(id) ?? "") ||
          // The organizer registers other people too.
          (!isManager && key !== null && username !== undefined && normalizeUsername(username) === key),
      )
      .map(({ id }) => id),
  ]);
  const isMasked = isBefore && !isManager;
  const teaches = Object.values(getTrainerAccounts(camp)).some((username) => normalizeUsername(username) === key);
  const whole = `Celý rozpis se jmény se ukáže ${Number(start.slice(8))}. ${Number(start.slice(5, 7))}.`;
  const note = !isBefore
    ? ""
    : isManager
      ? `Jména teď vidíš jen jako správce. Ostatní mají u lekcí jen Lekce a svoje jméno u svých. ${whole}`
      : plan.lessons.some((lesson) => mine.has(lesson.registrationId))
        ? `${isParent ? "Lekce tvoje i tvých dětí" : "Tvoje lekce"} jsou zvýrazněné. ${whole}`
        : mine.size > 0
          ? `V rozpisu teď žádnou lekci nemáš. ${whole}`
          : opened.length > 0
            ? `Tvoje lekce v rozpisu nejsou, napiš organizátorovi soustředění. ${whole}`
          : teaches
            ? `Koho učíš, najdeš v Infu pod Učím na soustředění. ${whole}`
            : access
              ? `Lekci na tvoje jméno jsme nenašli. Zkontroluj si v účtu jméno a příjmení. ${whole}`
              : `Svoje lekce uvidíš po přihlášení. ${whole}`;

  return {
    camp,
    isMasked,
    mine,
    note,
    people: isMasked
      ? registrations.map((registration) => (mine.has(registration.id) ? registration : nameless(registration)))
      : registrations,
    plan,
  };
}

export function getTimetable(campId: string, viewer: TimetableViewer): SeenTimetable | null {
  const found = publishedPlan(campId, viewer);

  if (!found) {
    return null;
  }

  const { days, ...timetable } = campTimetable(found.camp, found.people, found.plan, found.mine);

  return { ...timetable, days: found.isMasked ? oneLessonPerTime(days) : days, isMasked: found.isMasked, note: found.note };
}

// Its days as they are in the PDF, for a camps' site not updated yet; fontCss:
// see daySheets.
export function getTimetableSheets(campId: string, viewer: TimetableViewer, fontCss = "") {
  const found = publishedPlan(campId, viewer);

  return found ? daySheets(found.camp, found.people, found.plan, { fontCss, mine: found.mine }) : [];
}

// The camps with such a timetable, until they are over.
export function getTimetables(): CampTimetableLink[] {
  const today = campTodayKey();

  return getCamps().flatMap((camp) => {
    const days = sortedDays(camp);
    const to = days.at(-1)?.date ?? "";

    return to >= today && getCampPlan(camp)?.isPublished ? [{ from: days[0].date, id: camp.id, title: camp.title, to }] : [];
  });
}

// The person's lessons in the timetable at the time they are not at the camp.
export function getMissedLessons(camp: Camp, registration: CampRegistration) {
  const plan = getCampPlan(camp);

  return plan
    ? plan.lessons
        .filter((lesson) => lesson.registrationId === registration.id && !isPresent(registration, lesson, plan.settings))
        .sort((left, right) => left.date.localeCompare(right.date) || left.start.localeCompare(right.start))
    : [];
}

// When the person has their lessons, once the timetable is published.
export function getOwnPlanLessons(camp: Camp, registration: CampRegistration) {
  return registration.cancelledAt ? [] : ownPlanLessons(camp, getCampPlan(camp), registration.id);
}
