import { ownPlanLessons, parsePlan, type CampPlan } from "@/lib/camp-plan";
import type { Camp, CampRegistration } from "@/lib/camps";
import { getDb } from "@/lib/db";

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

// When the person has their lessons, once the timetable is published.
export function getOwnPlanLessons(camp: Camp, registration: CampRegistration) {
  return registration.cancelledAt ? [] : ownPlanLessons(camp, getCampPlan(camp), registration.id);
}
