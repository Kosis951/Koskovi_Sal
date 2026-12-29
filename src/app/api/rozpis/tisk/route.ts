import { NextRequest, NextResponse } from "next/server";
import { requireScheduleEditor } from "@/lib/api-auth";
import { clubFont } from "@/lib/camp-sheet-font";
import { maxScheduleBodyLength, maxScheduleTitleLength, parseSchedule } from "@/lib/public-schedule";
import { defaultScheduleTitle } from "@/lib/public-schedule-db";
import { getPragueDateKey } from "@/lib/schedule";
import { scheduleSheets } from "@/lib/schedule-sheet";
import { withSignups } from "@/lib/schedule-signup";

export const dynamic = "force-dynamic";

// The schedule as pages to print, also one not saved yet: { title, body, id?,
// base? } → { sheets, namelessSheets }. With `id` and `base` as for saving, so
// that nobody who has just signed up is missing.
export async function POST(request: NextRequest) {
  const auth = await requireScheduleEditor();

  if (auth.error) {
    return auth.error;
  }

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const title = (typeof payload?.title === "string" && payload.title.trim().slice(0, maxScheduleTitleLength)) || defaultScheduleTitle;
  const body = typeof payload?.body === "string" ? payload.body.slice(0, maxScheduleBodyLength) : "";
  const days = parseSchedule(
    withSignups(typeof payload?.id === "number" ? payload.id : undefined, body, typeof payload?.base === "string" ? payload.base : null),
    getPragueDateKey(),
  );
  const fontCss = clubFont();
  const sheets = scheduleSheets(title, days, { fontCss });

  if (sheets.length === 0) {
    return NextResponse.json({ message: "V rozpisu zatím nic není." }, { status: 409 });
  }

  return NextResponse.json(
    { namelessSheets: scheduleSheets(title, days, { fontCss, isNameless: true }), sheets },
    { headers: { "Cache-Control": "no-store" } },
  );
}
