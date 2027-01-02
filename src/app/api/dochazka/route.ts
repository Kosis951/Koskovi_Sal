import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { getAttendance, setAttendance } from "@/lib/attendance-db";
import type { AdminAccess } from "@/lib/auth";
import { getBookings } from "@/lib/bookings-db";
import { can } from "@/lib/permissions";
import { addDaysToKey } from "@/lib/public-schedule";
import { isRateLimited } from "@/lib/simple-rate-limit";

export const dynamic = "force-dynamic";

const pragueDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" });
const pragueTime = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", minute: "2-digit", timeZone: "Europe/Prague" });
const pastDays = 31;
const aheadDays = 60;

// The answers by the training ("recurring-<key>-<date>"); trainers and
// managers also see the names.
function overview(access: AdminAccess) {
  const today = pragueDate.format(new Date());

  return {
    canAnswer: can.seeNews(access),
    items: getAttendance(addDaysToKey(today, -pastDays), addDaysToKey(today, aheadDays), access.username, can.addHallEvents(access)),
  };
}

export async function GET() {
  const auth = await requireSession();

  return auth.error ?? NextResponse.json(overview(auth.access), { headers: { "Cache-Control": "no-store" } });
}

// { bookingId, coming: true | false | null } – null takes the answer back.
export async function POST(request: NextRequest) {
  const auth = await requireSession();

  if (auth.error) {
    return auth.error;
  }

  const { access } = auth;

  if (!can.seeNews(access)) {
    return NextResponse.json({ message: "Docházku vyplňují jen členové klubu." }, { status: 403 });
  }

  if (isRateLimited(`attendance:${access.username}`, 120, 60 * 60 * 1000)) {
    return NextResponse.json({ message: "Moc změn najednou, zkus to za chvíli." }, { status: 429 });
  }

  const payload = (await request.json().catch(() => null)) as { bookingId?: unknown; coming?: unknown } | null;
  const coming = payload?.coming;

  if (typeof payload?.bookingId !== "string" || (coming !== null && typeof coming !== "boolean")) {
    return NextResponse.json({ message: "Vyber trénink a odpověď." }, { status: 400 });
  }

  const training = (await getBookings()).find((booking) => booking.id === payload.bookingId && booking.id.startsWith("recurring-"));

  if (!training) {
    return NextResponse.json({ message: "Tenhle trénink se nekoná." }, { status: 404 });
  }

  const now = new Date();

  if (`${training.date} ${training.end}` <= `${pragueDate.format(now)} ${pragueTime.format(now)}`) {
    return NextResponse.json({ message: "Trénink už skončil." }, { status: 409 });
  }

  setAttendance(training.id, training.date, access.username, coming);

  return NextResponse.json({
    ...overview(access),
    message: coming === null ? "Odpověď je zrušená." : coming ? "Zapsáno, že přijdeš." : "Zapsáno, že nepřijdeš.",
  });
}
