import { NextRequest, NextResponse } from "next/server";
import { requireMainAdmin } from "@/lib/api-auth";
import { listAdminUsernames, normalizeUsername } from "@/lib/auth";
import { sendToUsers } from "@/lib/push";
import { isRateLimited } from "@/lib/simple-rate-limit";

export const dynamic = "force-dynamic";

const maxTitleLength = 80;
const maxBodyLength = 300;

// { username, title?, body } – a notification to one account's phones (the
// iPhone and Android apps it is signed in to), whatever their topics. Only
// the main administrator sends these.
export async function POST(request: NextRequest) {
  const auth = await requireMainAdmin();

  if (auth.error) {
    return auth.error;
  }

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const text = (field: string) => (typeof payload?.[field] === "string" ? (payload[field] as string).trim() : "");
  const key = normalizeUsername(text("username"));
  const username = listAdminUsernames().find((name) => normalizeUsername(name) === key);
  const title = text("title") || "TK Koškovi";
  const body = text("body");

  if (!username) {
    return NextResponse.json({ message: "Takový účet neexistuje." }, { status: 404 });
  }

  if (!body || body.length > maxBodyLength || title.length > maxTitleLength) {
    return NextResponse.json(
      { message: `Napiš text upozornění (nejvýš ${maxBodyLength} znaků, nadpis ${maxTitleLength}).` },
      { status: 400 },
    );
  }

  if (isRateLimited(`user-push:${auth.access.username}`, 20, 60 * 60 * 1000)) {
    return NextResponse.json({ message: "Za poslední hodinu už šlo moc upozornění. Zkus to za chvíli." }, { status: 429 });
  }

  const delivered = await sendToUsers([username], {
    body,
    tag: `direct-${Date.now()}`,
    title,
    url: "/",
  });

  return delivered > 0
    ? NextResponse.json({
        delivered,
        message: `Upozornění je odeslané uživateli ${username}${delivered > 1 ? ` (${delivered} zařízení)` : ""}.`,
      })
    : NextResponse.json(
        { message: `${username} nemá aplikaci s povolenými upozorněními, nebo se ji nepodařilo zastihnout.` },
        { status: 404 },
      );
}
