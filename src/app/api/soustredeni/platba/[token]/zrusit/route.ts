import { NextRequest, NextResponse } from "next/server";
import { cancelOwnRegistration } from "@/lib/camps-db";
import { campsSitePreflight, withCampsSite } from "@/lib/camps-site";

export const dynamic = "force-dynamic";

// { fee }: the person cancels their registration for the fee they were shown.
// Whoever has the secret token may.
async function cancel(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const result = cancelOwnRegistration((await context.params).token, Number(payload?.fee));

  if (result === "impossible") {
    return NextResponse.json({ message: "Přihlášku už zrušit nejde, ozvi se organizátorovi." }, { status: 409 });
  }

  if (result === "changed") {
    return NextResponse.json({ message: "Storno se mezitím změnilo. Načti přihlášku znovu a zkontroluj ho." }, { status: 409 });
  }

  return NextResponse.json({ message: "Přihláška je zrušená." });
}

export const POST = withCampsSite(cancel);
export const OPTIONS = campsSitePreflight;
