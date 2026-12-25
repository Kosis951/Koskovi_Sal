import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/auth";
import { getTimetable, getTimetableSheets, type TimetableViewer } from "@/lib/camp-plan-db";
import { clubFont } from "@/lib/camp-sheet-font";
import { sheetPage } from "@/lib/camp-sheet-page";
import { campsSitePreflight, withCampsSite } from "@/lib/camps-site";

export const dynamic = "force-dynamic";

export const OPTIONS = campsSitePreflight;

// The published timetable of a camp, for everybody (the apps and the camps'
// site; the web shows it at /soustredeni/<id>/rozpis). Until the camp starts,
// only the person's own lessons have a name: those of the account, and of
// ?prihlasky=<token>,<token> (registrations sent without one). With ?list=
// also its days as they are in the PDF: "sheets" to show on a page, "print"
// with the font inside, "html" as a page for the apps.
export const GET = withCampsSite(async (request, context: { params: Promise<{ id: string }> }) => {
  const { id } = await context.params;
  const list = request.nextUrl.searchParams.get("list");
  const viewer: TimetableViewer = {
    access: getAdminAccess(await cookies()),
    tokens: (request.nextUrl.searchParams.get("prihlasky") ?? "").split(",").filter(Boolean).slice(0, 10),
  };
  const timetable = getTimetable(id, viewer);

  return timetable
    ? NextResponse.json(
        {
          ...timetable,
          ...(list === "sheets" ? { sheets: getTimetableSheets(id, viewer) } : {}),
          ...(list === "print" ? { sheets: getTimetableSheets(id, viewer, clubFont()) } : {}),
          ...(list === "html" ? { list: sheetPage(getTimetableSheets(id, viewer), clubFont(), timetable.note) } : {}),
        },
        { headers: { "Cache-Control": "no-store" } },
      )
    : NextResponse.json({ message: "Rozpis soustředění zatím není zveřejněný." }, { status: 404 });
});
