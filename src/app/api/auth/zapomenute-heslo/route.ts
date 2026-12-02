import { NextRequest, NextResponse } from "next/server";
import { getClientIp } from "@/lib/login-rate-limit";
import { isMailOn } from "@/lib/mail";
import { findAccountWithEmail, sendResetLink } from "@/lib/password-reset";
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

  if (account && !isRateLimited(`reset-account:${account.username.toLowerCase()}`, 3, 60 * 60 * 1000)) {
    await sendResetLink(account.username, false);
  }

  return NextResponse.json({
    message: "Když účet existuje a má vyplněný e-mail, poslali jsme na něj odkaz na nové heslo. Podívej se i do spamu.",
  });
}
