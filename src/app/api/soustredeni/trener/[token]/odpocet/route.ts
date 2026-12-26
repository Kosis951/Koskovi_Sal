import { NextRequest, NextResponse } from "next/server";
import { getTrainerByLink } from "@/lib/camp-plan-db";
import { getClientIp } from "@/lib/login-rate-limit";
import { isLiveToken } from "@/lib/push-relay";
import { isRateLimited } from "@/lib/simple-rate-limit";
import { saveTrainerActivity } from "@/lib/trainer-timer-db";

export const dynamic = "force-dynamic";

// { token } – the iPhone counts down the trainer's lessons (Live Activity):
// its token, so the server can move it on to the next couple.
export async function POST(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  if (isRateLimited(`trainer-timer:${getClientIp(request.headers)}`, 60, 10 * 60 * 1000)) {
    return NextResponse.json({ message: "Zkus to prosím za chvíli." }, { status: 429 });
  }

  const link = (await context.params).token;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;

  if (!getTrainerByLink(link)) {
    return NextResponse.json({ message: "Tenhle odkaz na rozpis už neplatí." }, { status: 404 });
  }

  if (!isLiveToken(body?.token)) {
    return NextResponse.json({ message: "Neplatný požadavek." }, { status: 400 });
  }

  saveTrainerActivity(link, body.token);
  return NextResponse.json({ ok: true });
}
