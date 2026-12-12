import { NextRequest, NextResponse } from "next/server";
import { requireCampManager } from "@/lib/api-auth";
import { logAdminAction } from "@/lib/audit-log";
import { formatCzk } from "@/lib/camps";
import { deleteRegistration, getCamp, getRegistrations, updateRegistration } from "@/lib/camps-db";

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

  if (!updated) {
    return missing();
  }

  const note = [
    typeof payload?.paid === "boolean" ? (payload.paid ? "zaplaceno" : "nezaplaceno") : "",
    typeof payload?.cancelled === "boolean" ? (payload.cancelled ? "zrušená" : "obnovená") : "",
    typeof payload?.amount === "number" ? `částka ${formatCzk(updated.amount)}` : "",
    typeof payload?.isExternal === "boolean" ? (payload.isExternal ? "cena pro nečleny" : "cena pro členy") : "",
    payload?.accommodation === "camp" ? "ubytování na soustředění" : payload?.accommodation === "own" ? "vlastní ubytování" : "",
  ].filter(Boolean).join(", ");

  logAdminAction(auth.access.username, "camp.registration", `${updated.firstName} ${updated.lastName}`, {
    note: note ? `${camp.title}: ${note}` : camp.title,
  });

  return NextResponse.json({ message: "Uloženo.", registration: updated });
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const auth = await requireCampManager();

  if (auth.error) {
    return auth.error;
  }

  const { id, registration } = await context.params;
  const found = getRegistrations(id).find((item) => item.id === Number(registration));

  if (!deleteRegistration(id, Number(registration))) {
    return missing();
  }

  logAdminAction(auth.access.username, "camp.registration.delete", found ? `${found.firstName} ${found.lastName}` : `přihláška ${registration}`, {
    note: getCamp(id)?.title,
  });

  return NextResponse.json({ message: "Přihláška je smazaná." });
}
