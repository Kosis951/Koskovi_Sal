import { NextRequest, NextResponse } from "next/server";
import { getClientIp } from "@/lib/login-rate-limit";
import { isMailOn } from "@/lib/mail";
import { logMail } from "@/lib/mail-log";
import { findAccountWithEmail, resetSubject, sendResetLink, whyNoResetMail } from "@/lib/password-reset";
import { isRateLimited } from "@/lib/simple-rate-limit";

export const dynamic = "force-dynamic";

// { login } – the account name or e-mail. The answer is the same whether such
// an account exists or not.
export async function POST(request: NextRequest) {
  if (!isMailOn()) {
    return NextResponse.json(
      { message: "Posílání e-mailů zatím není zapnuté. O nové heslo požádej správce klubu." },
      { status: 503 },
    );
  }

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const login = typeof payload?.login === "string" ? payload.login.trim().slice(0, 120) : "";

  if (!login) {
    return NextResponse.json({ message: "Zadej jméno účtu nebo e-mail." }, { status: 400 });
  }

  if (isRateLimited(`reset:${getClientIp(request.headers)}`, 5, 60 * 60 * 1000)) {
    return NextResponse.json({ message: "Příliš mnoho žádostí, zkus to za hodinu." }, { status: 429 });
  }

  const account = findAccountWithEmail(login);

  // Who asks gets the same answer either way; the managers see what happened.
  if (!account) {
    logMail({ reason: whyNoResetMail(login), recipient: login, subject: resetSubject });
  } else if (isRateLimited(`reset-account:${account.username.toLowerCase()}`, 3, 60 * 60 * 1000)) {
    logMail({
      reason: "O nové heslo žádal účet víc než třikrát za hodinu. Platí odkaz z posledního mailu.",
      recipient: account.email ?? account.username,
      subject: resetSubject,
    });
  } else {
    await sendResetLink(account.username, false);
  }

  return NextResponse.json({
    message: "Když účet existuje a má vyplněný e-mail, poslali jsme na něj odkaz na nové heslo. Podívej se i do spamu.",
  });
}
