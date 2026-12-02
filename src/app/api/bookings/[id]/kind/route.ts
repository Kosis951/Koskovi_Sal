import { NextRequest, NextResponse } from "next/server";
import { appendAuditLog } from "@/lib/audit-log";
import { requireBookingEditor } from "@/lib/api-auth";
import { getBookings, isScheduleBookingId, updateBookingKind } from "@/lib/bookings-db";
import type { HallEventType } from "@/lib/schedule";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const kinds: HallEventType[] = ["seminar", "soustredeni", "obsazeno"];

// { eventType } – what the booking is: seminar, camp or "Obsazeno".
export async function PUT(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  const existing = (await getBookings()).find((booking) => booking.id === id);
  const auth = await requireBookingEditor(existing);

  if (auth.error) {
    return auth.error;
  }

  const payload = (await request.json().catch(() => null)) as { eventType?: unknown } | null;
  const eventType = kinds.find((kind) => kind === payload?.eventType);

  if (!eventType) {
    return NextResponse.json({ message: "Vyber, co se koná." }, { status: 400 });
  }

  if (id.startsWith("recurring-") || existing?.bookingKind === "individual-lesson") {
    return NextResponse.json({ message: "U tréninku ani lekce typ změnit nejde." }, { status: 400 });
  }

  if (isScheduleBookingId(id)) {
    return NextResponse.json({ message: "Blok trenéra se nastavuje v Rozpisu." }, { status: 400 });
  }

  const actor = auth.access.username;
  const result = await updateBookingKind(id, eventType, actor);

  if (result.conflict) {
    return NextResponse.json(
      { conflict: result.conflict, message: "V tomto čase už existuje jiná akce." },
      { status: 409 },
    );
  }

  if (!result.booking) {
    return NextResponse.json({ message: "Akce nebyla nalezena." }, { status: 404 });
  }

  await appendAuditLog({
    action: "booking.update",
    actor,
    bookingId: result.booking.id,
    details: {
      booking: result.booking,
      date: result.booking.date,
      end: result.booking.end,
      previousBooking: existing,
      start: result.booking.start,
      title: result.booking.title,
    },
  });

  return NextResponse.json({ booking: result.booking });
}
