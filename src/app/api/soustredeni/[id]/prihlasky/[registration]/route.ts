import { NextRequest, NextResponse } from "next/server";
import { requireCampManager } from "@/lib/api-auth";
import { deleteRegistration, updateRegistration } from "@/lib/camps-db";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string; registration: string }> };

const missing = () => NextResponse.json({ message: "Přihláška nenalezena." }, { status: 404 });

// { paid: boolean } or { cancelled: boolean }
export async function PATCH(request: NextRequest, context: RouteContext) {
  const auth = await requireCampManager();

  if (auth.error) {
    return auth.error;
  }

  const { id, registration } = await context.params;
  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const updated = updateRegistration(id, Number(registration), {
    cancelled: typeof payload?.cancelled === "boolean" ? payload.cancelled : undefined,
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
