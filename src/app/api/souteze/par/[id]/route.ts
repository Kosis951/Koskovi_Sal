import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/auth";
import { getCoupleProfile } from "@/lib/csts";

export const dynamic = "force-dynamic";

type Context = {
  params: Promise<{ id: string }>;
};

// A couple of the club: class and points, results of the last year, next
// competitions (points and results once it is a favourite or the own couple).
export async function GET(_request: Request, context: Context) {
  const { id } = await context.params;
  const access = getAdminAccess(await cookies());
  const profile = /^\d{1,9}$/.test(id) ? getCoupleProfile(access?.username, Number(id)) : null;

  if (!profile) {
    return NextResponse.json({ message: "Tenhle pár mezi přihláškami klubu nenacházím." }, { status: 404 });
  }

  return NextResponse.json(profile, { headers: { "Cache-Control": "no-store" } });
}
