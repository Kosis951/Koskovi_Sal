import { NextRequest, NextResponse } from "next/server";
import { requireMainAdmin } from "@/lib/api-auth";
import { logAdminAction } from "@/lib/audit-log";
import { listAdminUsernames, normalizeUsername } from "@/lib/auth";
import { countUserDevices, sendToUsers } from "@/lib/push";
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

  const devices = countUserDevices().get(key) ?? 0;

  if (devices === 0) {
    return NextResponse.json(
      {
        message:
          `${username} nemá k účtu připojený žádný telefon. Připojí se, až otevře aplikaci přihlášený/á ` +
          "a s povolenými upozorněními (když aplikace ukazuje přihlášení, ale nejde to, ať se odhlásí a znovu přihlásí).",
      },
      { status: 404 },
    );
  }

  const delivered = await sendToUsers([username], {
    body,
    tag: `direct-${Date.now()}`,
    title,
    url: "/",
  });

  logAdminAction(auth.access.username, "account.notify", username, {
    note: delivered > 0 ? `„${title}: ${body}“` : `„${title}: ${body}“ – nedošlo`,
  });

  return delivered > 0
    ? NextResponse.json({
        delivered,
        message: `Upozornění je odeslané uživateli ${username}${delivered > 1 ? ` (${delivered} zařízení)` : ""}.`,
      })
    : NextResponse.json(
        {
          message: `${username} má připojený telefon (${devices}), ale upozornění se nepodařilo doručit. Zkus to za chvíli; když to nepůjde, ať v aplikaci pošle zkušební upozornění (Účet → Nastavení aplikace).`,
        },
        { status: 502 },
      );
}
