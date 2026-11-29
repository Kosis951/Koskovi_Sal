import { NextRequest, NextResponse } from "next/server";
import { requireCampManager } from "@/lib/api-auth";
import { isCampActive } from "@/lib/camps";
import { campTodayKey, deleteCamp, getCamp, parseCamp, saveCamp, toPublicCamp } from "@/lib/camps-db";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

const missing = () => NextResponse.json({ message: "Soustředění nenalezeno." }, { status: 404 });

// A camp people can register for.
export async function GET(_request: NextRequest, context: RouteContext) {
  const camp = getCamp((await context.params).id);

  return camp && isCampActive(camp, campTodayKey())
    ? NextResponse.json({ camp: toPublicCamp(camp) }, { headers: { "Cache-Control": "no-store" } })
    : missing();
}

export async function PUT(request: NextRequest, context: RouteContext) {
  const auth = await requireCampManager();

  if (auth.error) {
    return auth.error;
  }

  const input = parseCamp(await request.json().catch(() => null));

  if (typeof input === "string") {
    return NextResponse.json({ message: input }, { status: 400 });
  }

  const camp = saveCamp((await context.params).id, input, auth.access.username);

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

  return deleteCamp((await context.params).id)
    ? NextResponse.json({ message: "Soustředění i s přihláškami je smazané." })
    : missing();
}
