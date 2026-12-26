import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/auth";
import { getWeekendCompetitions, runCstsCheck, setLinkedIdt } from "@/lib/csts";
import { can } from "@/lib/permissions";
import { isRateLimited } from "@/lib/simple-rate-limit";

export const dynamic = "force-dynamic";

// { idt } links the signed-in account to a ČSTS member (its couple's
// competitions and results, where it is a judge); { idt: null } unlinks.
// The member is looked up in ČSTS by the background job, in a minute or two.
export async function POST(request: NextRequest) {
  const access = getAdminAccess(await cookies());

  if (!access) {
    return NextResponse.json({ message: "Pro propojení s ČSTS se přihlas." }, { status: 401 });
  }

  if (isRateLimited(`csts-link:${access.username}`, 10, 10 * 60 * 1000)) {
    return NextResponse.json({ message: "Zkus to prosím za chvíli." }, { status: 429 });
  }

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const value = payload?.idt;
  const idt = typeof value === "string" ? Number(value.trim()) : value;

  if (idt !== null && (typeof idt !== "number" || !Number.isInteger(idt) || idt < 1 || idt > 99_999_999)) {
    return NextResponse.json({ message: "IDT je číslo z průkazu ČSTS (až 8 číslic)." }, { status: 400 });
  }

  setLinkedIdt(access.username, idt);
  void runCstsCheck();

  return NextResponse.json(getWeekendCompetitions(access.username, new Date(), can.watchCouples(access)), { headers: { "Cache-Control": "no-store" } });
}
