import { NextRequest, NextResponse } from "next/server";
import { requireUserManager } from "@/lib/api-auth";
import { isMailOn, sendMail, siteUrl } from "@/lib/mail";
import { isEmail } from "@/lib/registration";
import { isRateLimited } from "@/lib/simple-rate-limit";

export const dynamic = "force-dynamic";

// { to } – a test e-mail, to see that sending works.
export async function POST(request: NextRequest) {
  const auth = await requireUserManager();

  if (auth.error) {
    return auth.error;
  }

  if (!isMailOn()) {
    return NextResponse.json({ message: "Posílání e-mailů není zapnuté (chybí RESEND_API_KEY na serveru)." }, { status: 503 });
  }

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const to = typeof payload?.to === "string" ? payload.to.trim().toLowerCase() : "";

  if (!isEmail(to)) {
    return NextResponse.json({ message: "Zadej platný e-mail." }, { status: 400 });
  }

  if (isRateLimited(`test-mail:${auth.access.username}`, 5, 60 * 60 * 1000)) {
    return NextResponse.json({ message: "Zkušebních e-mailů už bylo dost, zkus to za hodinu." }, { status: 429 });
  }

  const isSent = await sendMail({
    action: { label: "Otevřít aplikaci", url: siteUrl("/") },
    lines: ["Ahoj,", "tohle je zkušební e-mail z aplikace TK Koškovi. Když ho čteš, posílání e-mailů funguje."],
    eyebrow: "Zkouška",
    subject: "Zkušební e-mail z aplikace TK Koškovi",
    to,
  });

  return isSent
    ? NextResponse.json({ message: `Zkušební e-mail je odeslaný na ${to}.` })
    : NextResponse.json({ message: "Resend e-mail nepřijal. Podrobnosti jsou v logu serveru (pm2 logs koskovi-sal)." }, { status: 502 });
}
