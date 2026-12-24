import { NextRequest, NextResponse } from "next/server";
import { getTimetable } from "@/lib/camp-plan-db";

export const dynamic = "force-dynamic";

// The whole published timetable of a camp, for everybody (the apps; the web
// shows it at /soustredeni/<id>/rozpis).
export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const timetable = getTimetable((await context.params).id);

  return timetable
    ? NextResponse.json(timetable, { headers: { "Cache-Control": "no-store" } })
    : NextResponse.json({ message: "Rozpis soustředění zatím není zveřejněný." }, { status: 404 });
}
