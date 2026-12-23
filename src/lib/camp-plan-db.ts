import { randomBytes } from "node:crypto";
import { ownPlanLessons, parsePlan, type CampPlan } from "@/lib/camp-plan";
import type { Camp, CampRegistration } from "@/lib/camps";
import { getCamp } from "@/lib/camps-db";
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

// When the person has their lessons, once the timetable is published.
export function getOwnPlanLessons(camp: Camp, registration: CampRegistration) {
  return registration.cancelledAt ? [] : ownPlanLessons(camp, getCampPlan(camp), registration.id);
}
