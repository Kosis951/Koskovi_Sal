import { NextRequest, NextResponse } from "next/server";
import { requireCampManager } from "@/lib/api-auth";
import { emptyPlan, lunchBreak, makePlan, parsePlan, planPeople, planView, suggestWindows, type CampPlan } from "@/lib/camp-plan";
import { getCampPlan } from "@/lib/camp-plan-db";
import { getCamp, getRegistrations, withClub } from "@/lib/camps-db";

export const dynamic = "force-dynamic";

// Works a timetable out for the apps, without saving it: { plan? (none: the
// saved one), seed? (makes it), suggest? (the times again) }. Answers with the
// plan and what to show of it.
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireCampManager();

  if (auth.error) {
    return auth.error;
  }

  const camp = getCamp((await context.params).id);

  if (!camp) {
    return NextResponse.json({ message: "Soustředění nenalezeno." }, { status: 404 });
  }

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const saved = getCampPlan(camp);
  let plan: CampPlan | null = payload?.plan ? parsePlan(camp, payload.plan) : (saved ?? emptyPlan(camp));

  if (!plan) {
    return NextResponse.json({ message: "Rozpis se nepodařilo přečíst." }, { status: 400 });
  }

  const people = planPeople(withClub(getRegistrations(camp.id)));

  if (payload?.suggest === true) {
    const hasLunch = plan.settings.breaks.some((pause) => pause.trainerId === "" && pause.from < "13:30" && pause.to > "12:00");

    plan = {
      ...plan,
      settings: {
        ...plan.settings,
        breaks: hasLunch ? plan.settings.breaks : [lunchBreak, ...plan.settings.breaks],
        windows: suggestWindows(camp, plan.settings.lessonMinutes),
      },
    };
  }

  if (typeof payload?.seed === "number") {
    plan = { ...plan, lessons: makePlan(camp, people, plan, Math.trunc(payload.seed)) };
  }

  return NextResponse.json(
    { plan: { ...plan, updatedAt: undefined }, updatedAt: saved?.updatedAt ?? null, view: planView(camp, people, plan) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
