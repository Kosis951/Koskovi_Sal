import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { getAdminUsers, getUserProfile } from "@/lib/admin-users-db";
import { requireUserManager } from "@/lib/api-auth";
import { getAdminAccess } from "@/lib/auth";
import { addFeedback, getFeedback } from "@/lib/feedback-db";
import { getClientIp } from "@/lib/login-rate-limit";
import { sendToUsers } from "@/lib/push";
import { isRateLimited } from "@/lib/simple-rate-limit";

export const dynamic = "force-dynamic";

const maxMessageLength = 2000;
const maxContactLength = 120;
const maxPlatformLength = 40;

// Everything sent – whoever manages the accounts.
export async function GET() {
  const auth = await requireUserManager();

  if (auth.error) {
    return auth.error;
  }

  return NextResponse.json({ feedback: getFeedback() }, { headers: { "Cache-Control": "no-store" } });
}

// { kind: "problem" | "idea", message, contact?, platform? } – from anyone,
// signed in or not (then the account says who it is).
export async function POST(request: NextRequest) {
  const access = getAdminAccess(await cookies());
  const ip = getClientIp(request.headers);

  if (isRateLimited(`feedback:${access?.username ?? ip}`, 8, 60 * 60 * 1000)) {
    return NextResponse.json({ message: "Poslal/a jsi toho teď hodně, zkus to prosím později." }, { status: 429 });
  }

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const text = (field: string) => {
    const value = payload?.[field];

    return typeof value === "string" ? value.trim() : "";
  };
  const kind = payload?.kind === "idea" ? "idea" : payload?.kind === "problem" ? "problem" : null;
  const message = text("message").replace(/\n{3,}/g, "\n\n");
  const contact = text("contact").replace(/\s+/g, " ");
  const platform = text("platform").replace(/\s+/g, " ").slice(0, maxPlatformLength);

  if (!kind) {
    return NextResponse.json({ message: "Vyber, jestli jde o problém, nebo nápad." }, { status: 400 });
  }

  if (message.length < 3) {
    return NextResponse.json({ message: "Napiš, co se děje nebo co bys chtěl/a." }, { status: 400 });
  }

  if (message.length > maxMessageLength || contact.length > maxContactLength) {
    return NextResponse.json({ message: "Text je příliš dlouhý." }, { status: 400 });
  }

  const authorName = access ? getUserProfile(access.username).displayName || access.username : undefined;

  addFeedback({
    authorName,
    contact: contact || undefined,
    kind,
    message,
    platform: platform || undefined,
    username: access?.username,
  });

  // Whoever manages the accounts learns about it on their phone.
  void getAdminUsers()
    .then((users) =>
      sendToUsers(
        users.filter((user) => user.permissions.users === "manage").map((user) => user.username),
        {
          body: `${authorName ?? (contact || "Bez přihlášení")}: ${message.replace(/\s+/g, " ").slice(0, 140)}`,
          tag: "feedback",
          title: kind === "problem" ? "Nahlášený problém" : "Nový nápad",
          url: "/admin/napady",
        },
      ),
    )
    .catch(() => undefined);

  return NextResponse.json({
    message:
      kind === "problem"
        ? "Díky, problém jsme dostali a podíváme se na něj."
        : "Díky za nápad! Projdeme ho a dáme vědět, jestli se do aplikace dostane.",
  });
}
