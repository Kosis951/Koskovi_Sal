import { NextRequest, NextResponse } from "next/server";
import { getUserProfile } from "@/lib/admin-users-db";
import { requireSession } from "@/lib/api-auth";
import { addFeedbackMessage, findFeedback, getFeedbackMessages, isFeedbackOwner } from "@/lib/feedback-db";
import { notifyFeedbackSender, notifyFeedbackStaff } from "@/lib/feedback-push";
import { can } from "@/lib/permissions";
import { isRateLimited } from "@/lib/simple-rate-limit";

export const dynamic = "force-dynamic";

const maxMessageLength = 2000;

// { message } – the ticket's sender or a manager writes into its chat.
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireSession();

  if (auth.error) {
    return auth.error;
  }

  const { username } = auth.access;
  const item = findFeedback((await context.params).id);
  const isOwner = item !== null && isFeedbackOwner(item, username);

  // Somebody else's ticket looks the same as none.
  if (!item || (!isOwner && !can.manageUsers(auth.access))) {
    return NextResponse.json({ message: "Zpráva nenalezena." }, { status: 404 });
  }

  if (!item.username) {
    return NextResponse.json({ message: "Odesílatel nemá účet, odpovědět v aplikaci mu nejde." }, { status: 400 });
  }

  const payload = (await request.json().catch(() => null)) as { message?: unknown } | null;
  const message = typeof payload?.message === "string" ? payload.message.trim().replace(/\n{3,}/g, "\n\n") : "";

  if (!message) {
    return NextResponse.json({ message: "Napiš zprávu." }, { status: 400 });
  }

  if (message.length > maxMessageLength) {
    return NextResponse.json({ message: "Text je příliš dlouhý." }, { status: 400 });
  }

  if (isRateLimited(`feedback-chat:${username}`, isOwner ? 60 : 300, 60 * 60 * 1000)) {
    return NextResponse.json({ message: "Poslal/a jsi toho teď hodně, zkus to prosím později." }, { status: 429 });
  }

  const authorName = getUserProfile(username).displayName || username;

  addFeedbackMessage({ author: username, authorName, feedbackId: item.id, fromStaff: !isOwner, message });

  void (
    isOwner
      ? notifyFeedbackStaff(item.id, item.kind === "problem" ? "Zpráva k problému" : "Zpráva k nápadu", authorName, message, username)
      : notifyFeedbackSender(
          item,
          item.kind === "problem" ? "Odpověď na nahlášený problém" : "Odpověď na tvůj nápad",
          `${authorName}: ${message}`,
        )
  ).catch(() => undefined);

  return NextResponse.json({ messages: getFeedbackMessages(item.id, username) });
}
