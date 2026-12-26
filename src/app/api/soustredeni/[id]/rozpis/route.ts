import { NextRequest, NextResponse } from "next/server";
import { requireCampManager } from "@/lib/api-auth";
import { parsePlan } from "@/lib/camp-plan";
import { getCampPlan, getTeacherAccounts, getTrainerAccounts, getTrainerLinks, saveCampPlan } from "@/lib/camp-plan-db";
import { getCamp } from "@/lib/camps-db";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

// The timetable of the camp's lessons, for those who manage the camps.
export async function GET(_request: NextRequest, context: RouteContext) {
  const auth = await requireCampManager();

  if (auth.error) {
    return auth.error;
  }

  const camp = getCamp((await context.params).id);

  return camp
    ? NextResponse.json(
        {
          accounts: getTrainerAccounts(camp),
          links: getTrainerLinks(camp),
          plan: getCampPlan(camp),
          trainerAccounts: await getTeacherAccounts(),
        },
        { headers: { "Cache-Control": "no-store" } },
      )
    : NextResponse.json({ message: "Soustředění nenalezeno." }, { status: 404 });
}

// { plan, updatedAt } – updatedAt is the version it was made from, so that two
// people do not overwrite each other's changes.
export async function PUT(request: NextRequest, context: RouteContext) {
  const auth = await requireCampManager();

  if (auth.error) {
    return auth.error;
  }

  const camp = getCamp((await context.params).id);

  if (!camp) {
    return NextResponse.json({ message: "Soustředění nenalezeno." }, { status: 404 });
  }

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const plan = parsePlan(camp, payload?.plan);

  if (!plan) {
    return NextResponse.json({ message: "Rozpis se nepodařilo přečíst." }, { status: 400 });
  }

  if ((getCampPlan(camp)?.updatedAt ?? null) !== (payload?.updatedAt ?? null)) {
    return NextResponse.json(
      { message: "Rozpis mezitím uložil někdo jiný. Načti stránku znovu, ať se jeho změny neztratí." },
      { status: 409 },
    );
  }

  return NextResponse.json({
    links: getTrainerLinks(camp),
    message: plan.isPublished
      ? "Rozpis je uložený. Lidé ho vidí v Infu, cizí jména až od prvního dne soustředění."
      : "Rozpis je uložený, lidé ho zatím nevidí.",
    plan: saveCampPlan(camp.id, plan),
  });
}
