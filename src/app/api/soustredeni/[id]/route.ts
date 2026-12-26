import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { requireCampManager } from "@/lib/api-auth";
import { logAdminAction } from "@/lib/audit-log";
import { getAdminAccess } from "@/lib/auth";
import { isCampActive, isCampVisible } from "@/lib/camps";
import { campTodayKey, campViewer, deleteCamp, getCamp, getFreePlaces, parseCamp, saveCamp, toPublicCamp } from "@/lib/camps-db";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

const missing = () => NextResponse.json({ message: "Soustředění nenalezeno." }, { status: 404 });

// A camp this person can register for, with the places left on each day.
export async function GET(_request: NextRequest, context: RouteContext) {
  const camp = getCamp((await context.params).id);
  const viewer = campViewer(getAdminAccess(await cookies()));

  return camp && isCampActive(camp, campTodayKey()) && isCampVisible(camp, viewer, campTodayKey())
    ? NextResponse.json({ camp: toPublicCamp(camp, !viewer.isClubMember), freePlaces: getFreePlaces(camp) }, { headers: { "Cache-Control": "no-store" } })
    : missing();
}

export async function PUT(request: NextRequest, context: RouteContext) {
  const auth = await requireCampManager();

  if (auth.error) {
    return auth.error;
  }

  const { id } = await context.params;
  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const saved = getCamp(id);
  // What an older app does not know and leaves out stays.
  const input = parseCamp(
    {
      ...saved,
      // The apps leave these out when they are not set.
      deadline: undefined,
      ownPricePerDay: undefined,
      ...payload,
      meals: Array.isArray(payload?.meals)
        ? (payload.meals as Array<Record<string, unknown> | null>).map((meal) => ({
            discount: saved?.meals.find((other) => other.id === meal?.id)?.discount,
            ...meal,
          }))
        : undefined,
      trainers: Array.isArray(payload?.trainers)
        ? (payload.trainers as Array<Record<string, unknown> | null>).map((trainer) => {
            const known = saved?.trainers.find((other) => other.id === trainer?.id);

            return { currency: known?.currency, externalPrice: known?.externalPrice, ...trainer };
          })
        : undefined,
    },
    id,
  );

  if (typeof input === "string") {
    return NextResponse.json({ message: input }, { status: 400 });
  }

  const camp = saveCamp(id, input, auth.access.username);

  if (camp) {
    logAdminAction(auth.access.username, "camp.update", camp.title);

    // Where the money goes: worth seeing on its own.
    if (saved && saved.account !== camp.account) {
      logAdminAction(auth.access.username, "camp.account", camp.title, {
        note: `${saved.account || "společný účet"} → ${camp.account || "společný účet"}`,
      });
    }
  }

  return camp
    ? NextResponse.json({
        camp,
        message: camp.isOpen ? "Uloženo, přihlášky jsou spuštěné." : "Uloženo, přihlášky jsou vypnuté.",
      })
    : missing();
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const auth = await requireCampManager();

  if (auth.error) {
    return auth.error;
  }

  const { id } = await context.params;
  const camp = getCamp(id);

  if (!camp || !deleteCamp(id)) {
    return missing();
  }

  logAdminAction(auth.access.username, "camp.delete", camp.title);

  return NextResponse.json({ message: "Soustředění i s přihláškami je smazané." });
}
