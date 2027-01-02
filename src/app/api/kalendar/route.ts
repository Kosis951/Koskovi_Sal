import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { can } from "@/lib/permissions";
import { personalCalendarUrl, personalItems } from "@/lib/personal-calendar";

export const dynamic = "force-dynamic";

// The account's own lessons, camps, competitions and added events, and the
// secret link for the calendar in the phone.
export async function GET() {
  const auth = await requireSession();

  if (auth.error) {
    return auth.error;
  }

  const { username } = auth.access;

  return NextResponse.json(
    { canAdd: can.seeNews(auth.access), items: personalItems(username), url: personalCalendarUrl(username) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
