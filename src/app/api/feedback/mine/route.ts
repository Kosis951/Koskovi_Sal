import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { countUnreadFeedback, getMyFeedback } from "@/lib/feedback-db";
import { can } from "@/lib/permissions";

export const dynamic = "force-dynamic";

// The signed-in account's own tickets, and for the managers how many wait to
// be read in Správa.
export async function GET() {
  const auth = await requireSession();

  if (auth.error) {
    return auth.error;
  }

  const feedback = getMyFeedback(auth.access.username);

  return NextResponse.json(
    {
      feedback,
      staffUnread: can.manageUsers(auth.access) ? countUnreadFeedback() : 0,
      unread: feedback.filter((item) => item.unread).length,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
