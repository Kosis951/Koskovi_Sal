import { NextRequest, NextResponse } from "next/server";
import { requireScheduleEditor } from "@/lib/api-auth";
import { addSlots, maxScheduleBodyLength } from "@/lib/public-schedule";
import { getPragueDateKey } from "@/lib/schedule";

export const dynamic = "force-dynamic";

const isTime = (value: unknown): value is string => typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

// Writes free times into the text an editor has open, without saving it:
// { body, date, from, to, minutes, pauseFrom?, pauseTo? } → { body, added }.
export async function POST(request: NextRequest) {
  const auth = await requireScheduleEditor();

  if (auth.error) {
    return auth.error;
  }

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const { date, from, minutes, pauseFrom, pauseTo, to } = payload ?? {};
  const body = typeof payload?.body === "string" ? payload.body : "";

  if (
    typeof date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    Number.isNaN(Date.parse(date)) ||
    !isTime(from) ||
    !isTime(to) ||
    from >= to
  ) {
    return NextResponse.json({ message: "Vyplň den a čas od–do." }, { status: 400 });
  }

  if (typeof minutes !== "number" || !Number.isInteger(minutes) || minutes < 10 || minutes > 240) {
    return NextResponse.json({ message: "Lekce může mít 10 až 240 minut." }, { status: 400 });
  }

  const result = addSlots(
    body,
    { date, from, minutes, to, ...(isTime(pauseFrom) && isTime(pauseTo) ? { pauseFrom, pauseTo } : {}) },
    getPragueDateKey(),
  );

  if (result.added === 0) {
    return NextResponse.json({ message: "Do toho času se žádná další lekce nevejde." }, { status: 409 });
  }

  if (result.body.length > maxScheduleBodyLength) {
    return NextResponse.json({ message: "Rozpis by byl moc dlouhý. Rozděl ho na dva." }, { status: 400 });
  }

  return NextResponse.json(result);
}
