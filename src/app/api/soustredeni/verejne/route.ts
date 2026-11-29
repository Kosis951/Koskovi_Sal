import { NextResponse } from "next/server";
import { getPlanned } from "@/lib/announcements-db";
import { campViewer, getFreePlaces, getPlannedCamps } from "@/lib/camps-db";
import { campsSitePreflight, withCampsSite } from "@/lib/camps-site";

export const dynamic = "force-dynamic";

export const OPTIONS = campsSitePreflight;

// What everybody may know about, for the camps' site: the planned events and
// the details of the camps among them.
export const GET = withCampsSite(async () =>
  NextResponse.json(
    {
      camps: getPlannedCamps(campViewer(null)).map((camp) => ({ ...camp, freePlaces: getFreePlaces(camp) })),
      planned: await getPlanned(null),
    },
    { headers: { "Cache-Control": "no-store" } },
  ),
);
