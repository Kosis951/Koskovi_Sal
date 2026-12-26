import { NextRequest, NextResponse } from "next/server";
import { getTrainerSchedule } from "@/lib/camp-plan-db";

export const dynamic = "force-dynamic";

// One trainer's lessons at a camp, for the apps (the web shows the same at
// /soustredeni/trener/<token>). Without signing in; the token is secret.
export async function GET(_request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const schedule = getTrainerSchedule((await context.params).token);

  return schedule
    ? NextResponse.json(schedule, { headers: { "Cache-Control": "no-store" } })
    : NextResponse.json({ message: "Tenhle odkaz na rozpis už neplatí. Popros organizátora o nový." }, { status: 404 });
}
