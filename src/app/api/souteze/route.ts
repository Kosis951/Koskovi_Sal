import { NextResponse } from "next/server";
import { getWeekendCompetitions } from "@/lib/csts";

export const dynamic = "force-dynamic";

// The club's couples at this weekend's ČSTS competitions and their results
// (public data of the federation, from the copy kept by the background job).
export async function GET() {
  return NextResponse.json(getWeekendCompetitions(), { headers: { "Cache-Control": "no-store" } });
}
