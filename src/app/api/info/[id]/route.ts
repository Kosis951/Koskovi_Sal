import { NextRequest, NextResponse } from "next/server";
import { notifyAnnouncement, pushLimitMessage } from "@/lib/announcement-push";
import { deleteAnnouncement, parseAnnouncement, readAnnouncement, setPollClosed, updateAnnouncement } from "@/lib/announcements-db";
import { requireNewsEditor } from "@/lib/api-auth";
import { logAdminAction } from "@/lib/audit-log";
import { isRateLimited } from "@/lib/simple-rate-limit";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

// Changes an announcement (no notification goes out).
export async function PATCH(request: NextRequest, context: RouteContext) {
  const auth = await requireNewsEditor();

  if (auth.error) {
    return auth.error;
  }

  const { id } = await context.params;
  const input = await parseAnnouncement(await request.json().catch(() => null), readAnnouncement(id));

  if (typeof input === "string") {
    return NextResponse.json({ message: input }, { status: 400 });
  }

  const announcement = updateAnnouncement(id, input);

  if (announcement) {
    logAdminAction(auth.access.username, "info.update", input.title);
  }

  return announcement
    ? NextResponse.json({ announcement, message: "Oznámení je upravené." })
    : NextResponse.json({ message: "Oznámení už neexistuje." }, { status: 404 });
}

// { action: "notify" } – sends the announcement to the phones again (to
// remind of something posted earlier).
// { action: "closePoll" | "openPoll" } – its vote stops taking answers, or
// takes them again. Answers the vote as it is now.
export async function POST(request: NextRequest, context: RouteContext) {
  const auth = await requireNewsEditor();

  if (auth.error) {
    return auth.error;
  }

  const payload = (await request.json().catch(() => null)) as { action?: unknown } | null;

  if (payload?.action === "closePoll" || payload?.action === "openPoll") {
    const { id } = await context.params;
    const closed = payload.action === "closePoll";

    if (!setPollClosed(id, closed)) {
      return NextResponse.json({ message: "Hlasování už neexistuje." }, { status: 404 });
    }

    const changed = readAnnouncement(id, { canSeeVoters: true, username: auth.access.username });
    logAdminAction(auth.access.username, "info.update", changed?.title ?? "oznámení", {
      note: closed ? "hlasování ukončeno" : "hlasování znovu otevřeno",
    });

    return NextResponse.json({
      message: closed ? "Hlasování je ukončené." : "Hlasování je znovu otevřené.",
      poll: changed?.poll,
    });
  }

  if (payload?.action !== "notify") {
    return NextResponse.json({ message: "Neplatná akce." }, { status: 400 });
  }

  const announcement = readAnnouncement((await context.params).id);

  if (!announcement) {
    return NextResponse.json({ message: "Oznámení už neexistuje." }, { status: 404 });
  }

  if (isRateLimited(`news-push:${auth.access.username}`, 10, 60 * 60 * 1000)) {
    return NextResponse.json({ message: `${pushLimitMessage} Zkus to za chvíli.` }, { status: 429 });
  }

  notifyAnnouncement(announcement);
  logAdminAction(auth.access.username, "info.notify", announcement.title);

  return NextResponse.json({ message: "Upozornění se znovu rozesílá." });
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const auth = await requireNewsEditor();

  if (auth.error) {
    return auth.error;
  }

  const { id } = await context.params;
  const announcement = readAnnouncement(id);

  if (!deleteAnnouncement(id)) {
    return NextResponse.json({ message: "Oznámení už neexistuje." }, { status: 404 });
  }

  logAdminAction(auth.access.username, "info.delete", announcement?.title ?? "oznámení");

  return NextResponse.json({ message: "Oznámení je smazané." });
}
