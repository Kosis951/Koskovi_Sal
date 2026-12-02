import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { getSwapsFor, requestSwap } from "@/lib/schedule-swaps-db";
import { isRateLimited } from "@/lib/simple-rate-limit";

export const dynamic = "force-dynamic";

const isKey = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
const isTime = (value: unknown) => typeof value === "string" && /^\d{2}:\d{2}$/.test(value);

// { aDate, aStart } – the account's lesson, { bDate, bStart } – the other one.
export async function POST(request: NextRequest) {
  const auth = await requireSession();

  if (auth.error) {
    return auth.error;
  }

  if (isRateLimited(`swap:${auth.access.username}`, 20, 60 * 60 * 1000)) {
    return NextResponse.json({ message: "Příliš mnoho žádostí, zkus to později." }, { status: 429 });
  }

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;

  if (!isKey(payload?.aDate) || !isTime(payload?.aStart) || !isKey(payload?.bDate) || !isTime(payload?.bStart)) {
    return NextResponse.json({ message: "Vyber obě lekce." }, { status: 400 });
  }

  const result = await requestSwap(
    auth.access.username,
    { date: payload!.aDate as string, start: payload!.aStart as string },
    { date: payload!.bDate as string, start: payload!.bStart as string },
  );

  return "error" in result
    ? NextResponse.json({ message: result.error }, { status: 409 })
    : NextResponse.json({ message: result.message, swaps: getSwapsFor(auth.access.username) });
}
