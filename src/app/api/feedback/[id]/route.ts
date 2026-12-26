import { NextRequest, NextResponse } from "next/server";
import { requireUserManager } from "@/lib/api-auth";
import { deleteFeedback, setFeedbackStatus } from "@/lib/feedback-db";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

// { status: "done" | "new" } – mark it dealt with (or reopen it).
export async function PATCH(request: NextRequest, context: RouteContext) {
  const auth = await requireUserManager();

  if (auth.error) {
    return auth.error;
  }

  const payload = (await request.json().catch(() => null)) as { status?: unknown } | null;
  const status = payload?.status === "done" ? "done" : payload?.status === "new" ? "new" : null;

  if (!status) {
    return NextResponse.json({ message: "Neplatný stav." }, { status: 400 });
  }

  if (!setFeedbackStatus((await context.params).id, status, auth.access.username)) {
    return NextResponse.json({ message: "Zpráva nenalezena." }, { status: 404 });
  }

  return NextResponse.json({ status });
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const auth = await requireUserManager();

  if (auth.error) {
    return auth.error;
  }

  if (!deleteFeedback((await context.params).id)) {
    return NextResponse.json({ message: "Zpráva nenalezena." }, { status: 404 });
  }

  return NextResponse.json({ message: "Smazáno." });
}
