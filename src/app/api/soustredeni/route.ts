import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { requireCampManager } from "@/lib/api-auth";
import { logAdminAction } from "@/lib/audit-log";
import { getAdminAccess } from "@/lib/auth";
import { getTeaching, getTimetables } from "@/lib/camp-plan-db";
import { campViewer, getActiveCamps, getCamps, getDefaultAccount, getFreePlaces, getMyCamps, getRegistrations, parseCamp, saveCamp } from "@/lib/camps-db";

export const dynamic = "force-dynamic";

// The camps this person can register for now (with the places left), their
// own registrations, where they teach and the timetables that are out; with ?vse=1 all of them with the
// numbers of registrations, for those who manage them.
export async function GET(request: NextRequest) {
  if (request.nextUrl.searchParams.get("vse") !== "1") {
    const access = getAdminAccess(await cookies());

    return NextResponse.json(
      {
        camps: getActiveCamps(campViewer(access)).map((camp) => ({ ...camp, freePlaces: getFreePlaces(camp) })),
        hiddenMine: access ? getMyCamps(access.username, true) : [],
        mine: access ? getMyCamps(access.username) : [],
        teaching: access ? getTeaching(access.username) : [],
        timetables: getTimetables(),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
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
          freePlaces: getFreePlaces(camp),
          paidCount: registrations.filter((registration) => registration.paidAt).length,
          registrationCount: registrations.length,
        };
      }),
      defaultAccount: getDefaultAccount(),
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

  const camp = saveCamp(null, input, auth.access.username);

  logAdminAction(auth.access.username, "camp.create", input.title);

  return NextResponse.json({
    camp,
    message: input.isOpen ? "Soustředění je uložené a přihlášky jsou spuštěné." : "Soustředění je uložené.",
  });
}
