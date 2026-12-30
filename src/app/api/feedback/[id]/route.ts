import { NextRequest, NextResponse } from "next/server";
import { requireSession, requireUserManager } from "@/lib/api-auth";
import {
  deleteFeedback,
  feedbackPriorities,
  findFeedback,
  getFeedbackMessages,
  isFeedbackOwner,
  markFeedbackRead,
  setFeedbackPriority,
  setFeedbackStatus,
} from "@/lib/feedback-db";
import { notifyFeedbackSender } from "@/lib/feedback-push";
import { can } from "@/lib/permissions";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

// One ticket with its chat, for its sender and the managers; opening it marks
// it read.
export async function GET(_request: NextRequest, context: RouteContext) {
  const auth = await requireSession();

  if (auth.error) {
    return auth.error;
  }

  const item = findFeedback((await context.params).id);
  const canManage = can.manageUsers(auth.access);
  const isOwner = item !== null && isFeedbackOwner(item, auth.access.username);

  // Somebody else's ticket looks the same as none.
  if (!item || (!isOwner && !canManage)) {
    return NextResponse.json({ message: "Zpráva nenalezena." }, { status: 404 });
  }

  const messages = getFeedbackMessages(item.id, auth.access.username);

  if (isOwner) {
    markFeedbackRead(item.id, "user");
  }

  if (canManage) {
    markFeedbackRead(item.id, "staff");
  }

  const { authorName, contact, createdAt, id, kind, message, platform, priority, status, username } = item;

  return NextResponse.json(
    {
      // Without an account there is nobody to write to.
      canReply: username !== undefined,
      feedback: {
        authorName,
        createdAt,
        id,
        kind,
        message,
        mine: isOwner,
        status,
        // The priority is the managers' own business.
        ...(canManage ? { contact, platform, priority, username } : {}),
      },
      messages,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

// { status?: "done" | "new", priority?: "high" | "normal" | "low" } – mark it
// dealt with (or reopen it), say how urgent it is.
export async function PATCH(request: NextRequest, context: RouteContext) {
  const auth = await requireUserManager();

  if (auth.error) {
    return auth.error;
  }

  const payload = (await request.json().catch(() => null)) as { priority?: unknown; status?: unknown } | null;
  const status = payload?.status === "done" ? "done" : payload?.status === "new" ? "new" : null;
  const priority = feedbackPriorities.find((value) => value === payload?.priority) ?? null;

  if (
    (!status && !priority) ||
    (payload?.status !== undefined && !status) ||
    (payload?.priority !== undefined && !priority)
  ) {
    return NextResponse.json({ message: "Neplatný stav nebo priorita." }, { status: 400 });
  }

  const item = findFeedback((await context.params).id);

  if (!item) {
    return NextResponse.json({ message: "Zpráva nenalezena." }, { status: 404 });
  }

  // Whoever sorts it has read it.
  markFeedbackRead(item.id, "staff");

  if (priority) {
    setFeedbackPriority(item.id, priority);
  }

  if (status) {
    setFeedbackStatus(item.id, status, auth.access.username);

    if (status === "done" && item.status !== "done" && !isFeedbackOwner(item, auth.access.username)) {
      void notifyFeedbackSender(
        item,
        item.kind === "problem" ? "Nahlášený problém je vyřízený" : "Tvůj nápad je vyřízený",
        item.message,
      ).catch(() => undefined);
    }
  }

  return NextResponse.json({ priority: priority ?? item.priority, status: status ?? item.status });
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
