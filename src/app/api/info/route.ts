import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { addAnnouncement, getInfoOverview, parseAnnouncement } from "@/lib/announcements-db";
import { notifyAnnouncement, pushLimitMessage } from "@/lib/announcement-push";
import { requireNewsEditor } from "@/lib/api-auth";
import { logAdminAction } from "@/lib/audit-log";
import { getAdminAccess } from "@/lib/auth";
import { isRateLimited } from "@/lib/simple-rate-limit";

export const dynamic = "force-dynamic";

// What goes on in the club, for everyone; announcements for members only when
// signed in.
export async function GET() {
  const access = getAdminAccess(await cookies());

  return NextResponse.json(
    await getInfoOverview(access),
    { headers: { "Cache-Control": "no-store" } },
  );
}

// { title, body, kind, audience, pinned, push } – adds an announcement; with
// `push` it also goes to the phones.
export async function POST(request: NextRequest) {
  const auth = await requireNewsEditor();

  if (auth.error) {
    return auth.error;
  }

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const input = parseAnnouncement(payload);

  if (typeof input === "string") {
    return NextResponse.json({ message: input }, { status: 400 });
  }

  const wantsPush = payload?.push === true;

  if (wantsPush && isRateLimited(`news-push:${auth.access.username}`, 10, 60 * 60 * 1000)) {
    return NextResponse.json({ message: `${pushLimitMessage} Přidej to bez upozornění, nebo chvíli počkej.` }, { status: 429 });
  }

  const announcement = addAnnouncement(input, auth.access.username);

  const note = [
    wantsPush ? "s upozorněním" : "",
    input.poll
      ? Array.isArray(input.poll)
        ? `hlasování: ${input.poll.join(" / ")}`
        : `zájem o lekce (nejvýš ${input.poll.lessons})`
      : "",
  ].filter(Boolean).join(", ");

  logAdminAction(auth.access.username, "info.create", input.title, note ? { note } : undefined);


  if (wantsPush) {
    notifyAnnouncement(announcement);
  }

  return NextResponse.json({
    announcement,
    message: wantsPush ? "Oznámení je v Info a upozornění se rozesílá." : "Oznámení je v Info.",
  });
}
