import { NextRequest, NextResponse } from "next/server";
import { deleteAnnouncement, parseAnnouncement, updateAnnouncement } from "@/lib/announcements-db";
import { requireNewsEditor } from "@/lib/api-auth";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

// Changes an announcement (no notification goes out).
export async function PATCH(request: NextRequest, context: RouteContext) {
  const auth = await requireNewsEditor();

  if (auth.error) {
    return auth.error;
  }

  const input = parseAnnouncement(await request.json().catch(() => null));

  if (typeof input === "string") {
    return NextResponse.json({ message: input }, { status: 400 });
  }

  const announcement = updateAnnouncement((await context.params).id, input);

  return announcement
    ? NextResponse.json({ announcement, message: "Oznámení je upravené." })
    : NextResponse.json({ message: "Oznámení už neexistuje." }, { status: 404 });
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const auth = await requireNewsEditor();

  if (auth.error) {
    return auth.error;
  }

  return deleteAnnouncement((await context.params).id)
    ? NextResponse.json({ message: "Oznámení je smazané." })
    : NextResponse.json({ message: "Oznámení už neexistuje." }, { status: 404 });
}
