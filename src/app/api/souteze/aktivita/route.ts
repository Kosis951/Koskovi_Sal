import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/auth";
import { saveLiveActivity } from "@/lib/csts";
import { isLiveToken } from "@/lib/push-relay";
import { isRateLimited } from "@/lib/simple-rate-limit";

export const dynamic = "force-dynamic";

// { eventId, token } – the iPhone shows the competition day (Live Activity):
// its token, so the server can update and end it.
export async function POST(request: NextRequest) {
  const access = getAdminAccess(await cookies());

  if (!access) {
    return NextResponse.json({ message: "Nepřihlášeno." }, { status: 401 });
  }

  if (isRateLimited(`csts-activity:${access.username}`, 30, 10 * 60 * 1000)) {
    return NextResponse.json({ message: "Zkus to prosím za chvíli." }, { status: 429 });
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const eventId = body?.eventId;

  if (typeof eventId !== "number" || !Number.isInteger(eventId) || eventId <= 0 || !isLiveToken(body?.token)) {
    return NextResponse.json({ message: "Neplatný požadavek." }, { status: 400 });
  }

  saveLiveActivity(access.username, eventId, body.token);
  return NextResponse.json({ ok: true });
}
