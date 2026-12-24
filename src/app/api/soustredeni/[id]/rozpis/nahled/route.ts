import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { requireCampManager } from "@/lib/api-auth";
import { emptyPlan, fillPlan, lunchBreak, makePlan, parsePlan, planPeople, planView, suggestWindows, type CampPlan } from "@/lib/camp-plan";
import { getCampPlan, getTeacherAccounts, getTrainerAccounts, getTrainerLinks } from "@/lib/camp-plan-db";
import { daySheets } from "@/lib/camp-sheet";
import { getCamp, getRegistrations, withClub } from "@/lib/camps-db";

export const dynamic = "force-dynamic";

let fontCss: string | undefined;

// The club's font inside the picture, so that it looks the same everywhere.
function clubFont() {
  if (fontCss === undefined) {
    try {
      fontCss = [
        { file: "br-firma-semibold.woff2", weight: 600 },
        { file: "br-firma-bold.woff2", weight: 700 },
      ]
        .map(({ file, weight }) => {
          const data = readFileSync(path.join(process.cwd(), "public/brand/fonts", file)).toString("base64");

          return `@font-face{font-family:'BR Firma';font-weight:${weight};src:url(data:font/woff2;base64,${data}) format('woff2')}`;
        })
        .join("");
    } catch {
      fontCss = "";
    }
  }

  return fontCss;
}

// Works a timetable out for the apps, without saving it: { plan? (none: the
// saved one), seed? (makes it), fill? (with seed: only the missing lessons,
// the others stay), suggest? (the times again), sheets? (also the days as
// pictures to print) }. Answers with the plan and what to show of it.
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
    const seed = Math.trunc(payload.seed);

    plan = { ...plan, lessons: payload.fill === true ? fillPlan(camp, people, plan, seed) : makePlan(camp, people, plan, seed) };
  }

  return NextResponse.json(
    {
      // Whose account shows which trainer's lessons, and the ones to choose from.
      accounts: getTrainerAccounts(camp),
      trainerAccounts: await getTeacherAccounts(),
      // Each trainer's own page, once there is something saved.
      links: saved?.lessons.length ? getTrainerLinks(camp) : {},
      plan: { ...plan, updatedAt: undefined },
      ...(payload?.sheets === true ? { sheets: daySheets(camp, people, plan, clubFont()) } : {}),
      updatedAt: saved?.updatedAt ?? null,
      view: planView(camp, people, plan),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
