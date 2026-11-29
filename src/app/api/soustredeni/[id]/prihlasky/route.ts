import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { requireCampManager } from "@/lib/api-auth";
import { getAdminAccess } from "@/lib/auth";
import { isCampActive } from "@/lib/camps";
import { addRegistration, campTodayKey, getCamp, getRegistrations, parseRegistration } from "@/lib/camps-db";
import { getClientIp } from "@/lib/login-rate-limit";
import { isRateLimited } from "@/lib/simple-rate-limit";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

// Who is registered, for those who manage the camps.
export async function GET(_request: NextRequest, context: RouteContext) {
  const auth = await requireCampManager();

  if (auth.error) {
    return auth.error;
  }

  return NextResponse.json(
    { registrations: getRegistrations((await context.params).id) },
    { headers: { "Cache-Control": "no-store" } },
  );
}

// Registers for a camp (no account needed): { firstName, lastName, email,
// phone?, club?, isCouple, partnerName?, days, lessons: { trainerId: count },
// note?, consent }. Answers with the secret address of the payment.
export async function POST(request: NextRequest, context: RouteContext) {
  if (isRateLimited(`camp:${getClientIp(request.headers)}`, 12, 60 * 60 * 1000)) {
    return NextResponse.json({ message: "Příliš mnoho přihlášek, zkus to později." }, { status: 429 });
  }

  const camp = getCamp((await context.params).id);

  if (!camp || !isCampActive(camp, campTodayKey())) {
    return NextResponse.json({ message: "Přihlášky na tohle soustředění nejsou spuštěné." }, { status: 409 });
  }

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;

  // A field people do not see; only robots fill it in.
  if (typeof payload?.website === "string" && payload.website) {
    return NextResponse.json({ message: "Přihlášku se nepodařilo odeslat." }, { status: 400 });
  }

  const input = parseRegistration(camp, payload);

  if (typeof input === "string") {
    return NextResponse.json({ message: input }, { status: 400 });
  }

  const token = addRegistration(camp, input, getAdminAccess(await cookies())?.username);

  if (!token) {
    return NextResponse.json(
      { message: "S tímhle jménem a e-mailem už přihláška existuje. Když ji chceš změnit, ozvi se organizátorovi." },
      { status: 409 },
    );
  }

  return NextResponse.json({ message: "Přihláška je odeslaná.", token });
}
