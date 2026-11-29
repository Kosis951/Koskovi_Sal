import { NextRequest, NextResponse } from "next/server";
import { requireCampManager } from "@/lib/api-auth";
import { getActiveCamps, getCamps, getRegistrations, parseCamp, saveCamp } from "@/lib/camps-db";

export const dynamic = "force-dynamic";

// The camps people can register for now; with ?vse=1 all of them with the
// numbers of registrations, for those who manage them.
export async function GET(request: NextRequest) {
  if (request.nextUrl.searchParams.get("vse") !== "1") {
    return NextResponse.json({ camps: getActiveCamps() }, { headers: { "Cache-Control": "no-store" } });
  }

  const auth = await requireCampManager();

  if (auth.error) {
    return auth.error;
  }

  return NextResponse.json(
    {
      camps: getCamps().map((camp) => {
        const registrations = getRegistrations(camp.id).filter((registration) => !registration.cancelledAt);

        return {
          ...camp,
          paidCount: registrations.filter((registration) => registration.paidAt).length,
          registrationCount: registrations.length,
        };
      }),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: NextRequest) {
  const auth = await requireCampManager();

  if (auth.error) {
    return auth.error;
  }

  const input = parseCamp(await request.json().catch(() => null));

  if (typeof input === "string") {
    return NextResponse.json({ message: input }, { status: 400 });
  }

  return NextResponse.json({
    camp: saveCamp(null, input, auth.access.username),
    message: input.isOpen ? "Soustředění je uložené a přihlášky jsou spuštěné." : "Soustředění je uložené.",
  });
}
