import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { answerSwap, getSwapsFor } from "@/lib/schedule-swaps-db";

export const dynamic = "force-dynamic";

// { action: "accept" | "decline" | "cancel" }
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireSession();

  if (auth.error) {
    return auth.error;
  }

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const result = await answerSwap((await context.params).id, auth.access.username, typeof payload?.action === "string" ? payload.action : "");

  return "error" in result
    ? NextResponse.json({ message: result.error, swaps: getSwapsFor(auth.access.username) }, { status: 409 })
    : NextResponse.json({ message: result.message, swaps: getSwapsFor(auth.access.username) });
}
