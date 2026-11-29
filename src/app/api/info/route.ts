import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { announcementHref } from "@/lib/announcements";
import { addAnnouncement, getInfoOverview, parseAnnouncement } from "@/lib/announcements-db";
import { requireNewsEditor } from "@/lib/api-auth";
import { getAdminAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { sendToTopic } from "@/lib/push";
import { isRateLimited } from "@/lib/simple-rate-limit";

export const dynamic = "force-dynamic";

const maxPushBodyLength = 180;

// What goes on in the club, for everyone; announcements for members only when
// signed in.
export async function GET() {
  const access = getAdminAccess(await cookies());

  return NextResponse.json(
    await getInfoOverview({ canEdit: can.editNews(access), isSignedIn: Boolean(access) }),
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
    return NextResponse.json(
      { message: "Za poslední hodinu už šlo moc upozornění. Přidej to bez upozornění, nebo chvíli počkej." },
      { status: 429 },
    );
  }

  const announcement = addAnnouncement(input, auth.access.username);

  if (wantsPush) {
    const body =
      input.body.length > maxPushBodyLength ? `${input.body.slice(0, maxPushBodyLength - 1).trimEnd()}…` : input.body;

    // Sending takes a while; the announcement is there already.
    void sendToTopic(
      "news",
      {
        body: body || "Podrobnosti najdeš v Info.",
        tag: `news-${announcement.id}`,
        title: input.title,
        url: announcementHref(input.kind),
      },
      { membersOnly: input.audience === "members" },
    ).catch((error) => console.error("[push] oznámení se nepodařilo rozeslat:", error));
  }

  return NextResponse.json({
    announcement,
    message: wantsPush ? "Oznámení je v Info a upozornění se rozesílá." : "Oznámení je v Info.",
  });
}
