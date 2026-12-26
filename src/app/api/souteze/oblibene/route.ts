import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/auth";
import { getWeekendCompetitions, runCstsCheck, setFavourite } from "@/lib/csts";
import { can } from "@/lib/permissions";
import { isRateLimited } from "@/lib/simple-rate-limit";

export const dynamic = "force-dynamic";

// { competitorId, favourite } – a couple of the club the signed-in account
// keeps an eye on: followed at every competition (results, entries closing),
// with its points and results; for trainers also a couple of another club
// (found by /api/souteze/hledat, a negative number: a WDSF couple). Answers
// with the competitions.
export async function POST(request: NextRequest) {
  const access = getAdminAccess(await cookies());

  if (!access) {
    return NextResponse.json({ message: "Pro oblíbené páry se přihlas." }, { status: 401 });
  }

  if (isRateLimited(`csts-favourite:${access.username}`, 60, 10 * 60 * 1000)) {
    return NextResponse.json({ message: "Zkus to prosím za chvíli." }, { status: 429 });
  }

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const competitorId = payload?.competitorId;

  if (typeof competitorId !== "number" || !Number.isInteger(competitorId) || typeof payload?.favourite !== "boolean") {
    return NextResponse.json({ message: "Neplatný požadavek." }, { status: 400 });
  }

  const canWatch = can.watchCouples(access);

  if (!setFavourite(access.username, competitorId, payload.favourite, canWatch)) {
    return NextResponse.json({ message: "Tenhle pár v soutěžích nenacházím." }, { status: 404 });
  }

  void runCstsCheck();

  return NextResponse.json(getWeekendCompetitions(access.username, new Date(), canWatch), { headers: { "Cache-Control": "no-store" } });
}
