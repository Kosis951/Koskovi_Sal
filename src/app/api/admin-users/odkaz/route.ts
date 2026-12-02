import { NextRequest, NextResponse } from "next/server";
import { requireUserManager } from "@/lib/api-auth";
import { getAdminRole } from "@/lib/auth";
import { isMailOn } from "@/lib/mail";
import { sendResetLink } from "@/lib/password-reset";

export const dynamic = "force-dynamic";

// { username } – sends the account a link for a new password.
export async function POST(request: NextRequest) {
  const auth = await requireUserManager();

  if (auth.error) {
    return auth.error;
  }

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const username = typeof payload?.username === "string" ? payload.username.trim() : "";

  if (!isMailOn()) {
    return NextResponse.json({ message: "Posílání e-mailů zatím není zapnuté (chybí klíč Resend na serveru)." }, { status: 503 });
  }

  if (!username || getAdminRole(username) === "admin") {
    return NextResponse.json({ message: "Tomuhle účtu odkaz poslat nejde." }, { status: 400 });
  }

  return (await sendResetLink(username, true))
    ? NextResponse.json({ message: `Odkaz na nové heslo je odeslaný uživateli ${username}.` })
    : NextResponse.json({ message: "Odeslat se to nepodařilo. Má účet vyplněný e-mail?" }, { status: 400 });
}
