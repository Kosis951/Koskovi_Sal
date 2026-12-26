import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/auth";
import { getCoupleProfile, refreshCoupleProfile } from "@/lib/csts";

export const dynamic = "force-dynamic";

type Context = {
  params: Promise<{ id: string }>;
};

// A couple of the club: class and points, results of the last year, next
// competitions (points and results once it is a favourite or the own couple).
// ?nacist=1 (the page pulled down): class, points and results from ČSTS again.
export async function GET(request: Request, context: Context) {
  const { id } = await context.params;
  const access = getAdminAccess(await cookies());
  const isValid = /^-?\d{1,9}$/.test(id);

  if (isValid && access && new URL(request.url).searchParams.get("nacist") === "1") {
    await refreshCoupleProfile(access.username, Number(id));
  }

  const profile = isValid ? getCoupleProfile(access?.username, Number(id)) : null;

  if (!profile) {
    return NextResponse.json({ message: "Tenhle pár mezi přihláškami klubu nenacházím." }, { status: 404 });
  }

  return NextResponse.json(profile, { headers: { "Cache-Control": "no-store" } });
}
