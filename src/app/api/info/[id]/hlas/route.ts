import { NextRequest, NextResponse } from "next/server";
import { canSeeAnnouncement, readAnnouncement, voteAnnouncement } from "@/lib/announcements-db";
import { requireSession } from "@/lib/api-auth";
import { isClubMember } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { isRateLimited } from "@/lib/simple-rate-limit";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

// { choice: number | null } – one's answer to the announcement's vote (null
// takes it back); with interest in lessons also `times`, when one can come
// (["2027-01-15:am"]). Answers the vote as it is now.
export async function POST(request: NextRequest, context: RouteContext) {
  const auth = await requireSession();

  if (auth.error) {
    return auth.error;
  }

  const { id } = await context.params;
  const { username } = auth.access;
  const viewer = {
    canSeeVoters: can.editNews(auth.access),
    isClub: isClubMember(username) || can.editNews(auth.access),
    isSignedIn: true,
    username,
  };
  const announcement = readAnnouncement(id);

  if (!announcement || !canSeeAnnouncement(announcement, viewer)) {
    return NextResponse.json({ message: "Oznámení už neexistuje." }, { status: 404 });
  }

  if (announcement.poll?.closed) {
    return NextResponse.json({ message: "Hlasování už je ukončené." }, { status: 409 });
  }

  if (isRateLimited(`news-vote:${username}`, 60, 60 * 60 * 1000)) {
    return NextResponse.json({ message: "Moc změn najednou, zkus to za chvíli." }, { status: 429 });
  }

  const payload = (await request.json().catch(() => null)) as { choice?: unknown; times?: unknown } | null;
  const choice = payload?.choice === null ? null : Number(payload?.choice);

  if ((choice !== null && !Number.isInteger(choice)) || !voteAnnouncement(id, username, choice, payload?.times)) {
    return NextResponse.json({ message: "Tahle možnost v hlasování není." }, { status: 400 });
  }

  return NextResponse.json({
    message: choice === null ? "Hlas je zrušený." : "Hlas je uložený.",
    poll: readAnnouncement(id, viewer)?.poll,
  });
}
