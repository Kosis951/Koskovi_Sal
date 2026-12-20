import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/auth";
import { sendResultsToTrainers } from "@/lib/csts";
import { isRateLimited } from "@/lib/simple-rate-limit";

export const dynamic = "force-dynamic";

// { eventId, note? } – the own couple's results at the competition to the
// trainers chosen in its diary.
export async function POST(request: NextRequest) {
  const access = getAdminAccess(await cookies());

  if (!access) {
    return NextResponse.json({ message: "Pro odeslání trenérovi se přihlas." }, { status: 401 });
  }

  if (isRateLimited(`csts-trainer:${access.username}`, 10, 60 * 60 * 1000)) {
    return NextResponse.json({ message: "Zkus to prosím později." }, { status: 429 });
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const eventId = body?.eventId;

  if (typeof eventId !== "number" || !Number.isInteger(eventId) || eventId <= 0) {
    return NextResponse.json({ message: "Neplatný požadavek." }, { status: 400 });
  }

  const result = await sendResultsToTrainers(access.username, eventId, typeof body?.note === "string" ? body.note : "");

  if (result.error) {
    return NextResponse.json({ message: result.error }, { status: 400 });
  }

  return NextResponse.json({ message: result.message });
}
