import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/auth";
import { searchCouples, searchCouplesOf } from "@/lib/csts";
import { can } from "@/lib/permissions";
import { isRateLimited } from "@/lib/simple-rate-limit";

export const dynamic = "force-dynamic";

// A trainer looks up a couple of any club to watch: { name } finds couples
// and dancers, { idt } the couples of one of those dancers. ČSTS answers
// about once a minute, so until then the state is "pending" and the app asks
// again. (A POST, so that the names are not in the address.)
export async function POST(request: NextRequest) {
  const access = getAdminAccess(await cookies());

  if (!access) {
    return NextResponse.json({ message: "Pro hlídání párů se přihlas." }, { status: 401 });
  }

  if (!can.watchCouples(access)) {
    return NextResponse.json({ message: "Páry z jiných klubů můžou hlídat jen trenéři." }, { status: 403 });
  }

  // Asked again every 5 seconds.
  if (isRateLimited(`csts-search:${access.username}`, 300, 10 * 60 * 1000)) {
    return NextResponse.json({ message: "Zkus to prosím za chvíli." }, { status: 429 });
  }

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const headers = { "Cache-Control": "no-store" };

  if (typeof payload?.idt === "number" && Number.isInteger(payload.idt) && payload.idt > 0 && payload.idt <= 99_999_999) {
    return NextResponse.json(searchCouplesOf(access.username, payload.idt), { headers });
  }

  const name = typeof payload?.name === "string" ? payload.name.trim().slice(0, 60) : "";

  if (name.length < 3) {
    return NextResponse.json({ message: "Napiš aspoň 3 písmena jména." }, { status: 400 });
  }

  return NextResponse.json(searchCouples(access.username, name), { headers });
}
