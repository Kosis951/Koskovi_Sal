import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/auth";
import { getCompetitionsFor } from "@/lib/csts-demo";

export const dynamic = "force-dynamic";

// The club's couples at this weekend's ČSTS competitions and their results
// (public data of the federation, from the copy kept by the background job),
// and the later competitions with somebody from the club entered.
export async function GET() {
  const access = getAdminAccess(await cookies());
  return NextResponse.json(getCompetitionsFor(access?.username), { headers: { "Cache-Control": "no-store" } });
}
