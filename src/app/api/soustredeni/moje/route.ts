import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { hideMyCamps } from "@/lib/camps-db";

export const dynamic = "force-dynamic";

// { hidden, token? }: hides one's own registration (without a token all of
// them) from Moje přihlášky, or shows it again. The registration stays.
export async function PATCH(request: NextRequest) {
  const auth = await requireSession();

  if (auth.error) {
    return auth.error;
  }

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const token = payload?.token;

  if (typeof payload?.hidden !== "boolean" || (token !== undefined && typeof token !== "string")) {
    return NextResponse.json({ message: "Neplatný požadavek." }, { status: 400 });
  }

  if (hideMyCamps(auth.access.username, payload.hidden, token) === 0) {
    return NextResponse.json({ message: "Přihláška nenalezena." }, { status: 404 });
  }

  return NextResponse.json({ message: payload.hidden ? "Skryto. Přihláška platí dál." : "Vráceno do Moje přihlášky." });
}
