import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { joinWaitlist, leaveWaitlist } from "@/lib/schedule-waitlist";
import { isRateLimited } from "@/lib/simple-rate-limit";

export const dynamic = "force-dynamic";

// Waiting for a free time of a visiting trainer: { id, name }. The offered
// time is taken like any other, by POST /api/rozpis/zapis.
export function POST(request: NextRequest) {
  return change(request, true);
}

// Not waiting any more, or not wanting the offered time: { id }.
export function DELETE(request: NextRequest) {
  return change(request, false);
}

async function change(request: NextRequest, isJoining: boolean) {
  const auth = await requireSession();

  if (auth.error) {
    return auth.error;
  }

  const { username } = auth.access;

  if (isRateLimited(`schedule-waitlist:${username}`, 30, 60 * 60 * 1000)) {
    return NextResponse.json({ message: "Příliš mnoho změn za sebou, zkus to později." }, { status: 429 });
  }

  const payload = (await request.json().catch(() => null)) as { id?: unknown; name?: unknown } | null;

  if (typeof payload?.id !== "number") {
    return NextResponse.json({ message: "Chybí rozpis." }, { status: 400 });
  }

  const result = isJoining
    ? joinWaitlist(username, payload.id, typeof payload.name === "string" ? payload.name : "")
    : await leaveWaitlist(username, payload.id);

  return "error" in result
    ? NextResponse.json({ message: result.error }, { status: result.status })
    : NextResponse.json({ message: result.message });
}
