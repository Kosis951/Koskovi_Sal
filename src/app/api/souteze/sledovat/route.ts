import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/auth";
import { setFollowing } from "@/lib/csts";
import { getCompetitionsFor } from "@/lib/csts-demo";
import { isRateLimited } from "@/lib/simple-rate-limit";

export const dynamic = "force-dynamic";

// { eventId, competitorIds } – whom of the club's couples at that competition
// the signed-in account follows (its phones get their results). An empty list
// stops following.
export async function POST(request: NextRequest) {
  const access = getAdminAccess(await cookies());

  if (!access) {
    return NextResponse.json({ message: "Pro upozornění se přihlas." }, { status: 401 });
  }

  if (isRateLimited(`csts-follow:${access.username}`, 60, 10 * 60 * 1000)) {
    return NextResponse.json({ message: "Zkus to prosím za chvíli." }, { status: 429 });
  }

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const eventId = payload?.eventId;
  const ids = payload?.competitorIds;

  if (typeof eventId !== "number" || !Array.isArray(ids) || !ids.every((id) => typeof id === "number")) {
    return NextResponse.json({ message: "Neplatný požadavek." }, { status: 400 });
  }

  const data = getCompetitionsFor(access.username);
  const event = [...data.events, ...data.upcoming].find((candidate) => candidate.id === eventId);

  if (!event) {
    return NextResponse.json({ message: "Tahle soutěž už v přehledu není." }, { status: 404 });
  }

  const allowed = new Set(event.couples.map((couple) => couple.id));
  const competitorIds = [...new Set(ids as number[])].filter((id) => allowed.has(id));
  setFollowing(access.username, eventId, competitorIds);

  return NextResponse.json({ eventId, following: competitorIds });
}
