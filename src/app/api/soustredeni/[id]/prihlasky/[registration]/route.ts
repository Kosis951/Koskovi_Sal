import { NextRequest, NextResponse } from "next/server";
import { requireCampManager } from "@/lib/api-auth";
import { deleteRegistration, getCamp, updateRegistration } from "@/lib/camps-db";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string; registration: string }> };

const missing = () => NextResponse.json({ message: "Přihláška nenalezena." }, { status: 404 });

// { paid: boolean }, { cancelled: boolean }, { amount: number },
// { isExternal: boolean } or { accommodation: "camp" | "own" }
export async function PATCH(request: NextRequest, context: RouteContext) {
  const auth = await requireCampManager();

  if (auth.error) {
    return auth.error;
  }

  const { id, registration } = await context.params;
  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const camp = getCamp(id);

  if (!camp) {
    return missing();
  }

  const updated = updateRegistration(camp, Number(registration), {
    accommodation:
      payload?.accommodation === "camp" || payload?.accommodation === "own" ? payload.accommodation : undefined,
    amount: typeof payload?.amount === "number" && payload.amount >= 0 ? payload.amount : undefined,
    cancelled: typeof payload?.cancelled === "boolean" ? payload.cancelled : undefined,
    isExternal: typeof payload?.isExternal === "boolean" ? payload.isExternal : undefined,
    paid: typeof payload?.paid === "boolean" ? payload.paid : undefined,
  });

  return updated ? NextResponse.json({ message: "Uloženo.", registration: updated }) : missing();
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const auth = await requireCampManager();

  if (auth.error) {
    return auth.error;
  }

  const { id, registration } = await context.params;

  return deleteRegistration(id, Number(registration))
    ? NextResponse.json({ message: "Přihláška je smazaná." })
    : missing();
}
