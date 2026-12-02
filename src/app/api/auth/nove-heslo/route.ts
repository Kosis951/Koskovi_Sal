import { NextRequest, NextResponse } from "next/server";
import { maxPasswordLength } from "@/lib/registration";
import { resetAccount, resetPassword } from "@/lib/password-reset";

export const dynamic = "force-dynamic";

const invalid = () =>
  NextResponse.json({ message: "Odkaz už neplatí. Požádej o nový." }, { status: 410 });

// ?t=token – whether the link still works, and for which account.
export async function GET(request: NextRequest) {
  const username = resetAccount(request.nextUrl.searchParams.get("t") ?? "");

  return username ? NextResponse.json({ username }) : invalid();
}

// { token, password }
export async function POST(request: NextRequest) {
  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const password = typeof payload?.password === "string" ? payload.password : "";

  if (password.length < 8 || password.length > maxPasswordLength) {
    return NextResponse.json({ message: "Heslo musí mít aspoň 8 znaků." }, { status: 400 });
  }

  const username = await resetPassword(typeof payload?.token === "string" ? payload.token : "", password);

  return username
    ? NextResponse.json({ message: `Heslo je nastavené. Přihlas se jako ${username}.`, username })
    : invalid();
}
