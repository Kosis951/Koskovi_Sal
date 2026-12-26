import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getPlanned } from "@/lib/announcements-db";
import { getAdminAccess } from "@/lib/auth";
import { campViewer, getFreePlaces, getMyCamps, getPlannedCamps } from "@/lib/camps-db";
import { campsSitePreflight, withCampsSite } from "@/lib/camps-site";

export const dynamic = "force-dynamic";

export const OPTIONS = campsSitePreflight;

// For the camps' site: the planned events this person may know about (nobody
// signed in: the public ones), the details of the camps among them and their
// own registrations.
export const GET = withCampsSite(async () => {
  const access = getAdminAccess(await cookies());

  return NextResponse.json(
    {
      camps: getPlannedCamps(campViewer(access)).map((camp) => ({ ...camp, freePlaces: getFreePlaces(camp) })),
      hiddenMine: access ? getMyCamps(access.username, true) : [],
      mine: access ? getMyCamps(access.username) : [],
      planned: await getPlanned(access),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
});
