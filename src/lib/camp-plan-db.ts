import { randomBytes } from "node:crypto";
import { getAdminUsers } from "@/lib/admin-users-db";
import { createNameLookup, normalizeUsername } from "@/lib/auth";
import { isPresent, ownPlanLessons, parsePlan, trainerDays, type CampPlan } from "@/lib/camp-plan";
import { daySheets } from "@/lib/camp-sheet";
import { campTimetable } from "@/lib/camp-timetable";
import { sortedDays, type Camp, type CampRegistration, type CampTeaching, type CampTimetableLink } from "@/lib/camps";
import { campTodayKey, getCamp, getCamps, getRegistrations } from "@/lib/camps-db";
import { getDb } from "@/lib/db";
import { siteUrl } from "@/lib/mail";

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

// The whole timetable for everybody, once it is published.
export function getTimetable(campId: string) {
  const camp = getCamp(campId);
  const plan = camp ? getCampPlan(camp) : null;

  if (!camp || !plan?.isPublished) {
    return null;
  }

  return campTimetable(
    camp,
    getRegistrations(camp.id).filter((registration) => !registration.cancelledAt),
    plan,
  );
}

// Its days as they are in the PDF; fontCss: see daySheets.
export function getTimetableSheets(campId: string, fontCss = "") {
  const camp = getCamp(campId);
  const plan = camp ? getCampPlan(camp) : null;

  return camp && plan?.isPublished
    ? daySheets(
        camp,
        getRegistrations(camp.id).filter((registration) => !registration.cancelledAt),
        plan,
        fontCss,
      )
    : [];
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
