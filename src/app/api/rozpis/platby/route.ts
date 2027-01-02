import { NextRequest, NextResponse } from "next/server";
import { requireScheduleEditor } from "@/lib/api-auth";
import { logAdminAction } from "@/lib/audit-log";
import { getPublicScheduleById, getPublicSchedules } from "@/lib/public-schedule-db";
import { lessonPayments, paymentsCsv } from "@/lib/schedule-payments";
import { setLessonPrice, setPaid } from "@/lib/schedule-payments-db";

export const dynamic = "force-dynamic";

const maxPrice = 100_000;

// Who had how many lessons with the visiting trainers and how many are paid.
// ?id=&tabulka=1 – one schedule as a table for Excel.
export async function GET(request: NextRequest) {
  const auth = await requireScheduleEditor();

  if (auth.error) {
    return auth.error;
  }

  const query = request.nextUrl.searchParams;

  if (query.has("tabulka")) {
    const schedule = getPublicScheduleById(Number(query.get("id")));

    if (!schedule) {
      return NextResponse.json({ message: "Rozpis nebyl nalezen." }, { status: 404 });
    }

    return new Response(paymentsCsv(lessonPayments(schedule)), {
      headers: {
        "Cache-Control": "no-store",
        "Content-Disposition": `attachment; filename="lekce-platby.csv"; filename*=UTF-8''${encodeURIComponent(`${schedule.title} – platby.csv`)}`,
        "Content-Type": "text/csv; charset=utf-8",
      },
    });
  }

  return NextResponse.json(
    { schedules: getPublicSchedules().map(lessonPayments).filter((schedule) => schedule.people.length > 0) },
    { headers: { "Cache-Control": "no-store" } },
  );
}

// { id, key, paid } – how many lessons of one person are paid; { id, price } –
// the price of a lesson (null: none).
export async function PUT(request: NextRequest) {
  const auth = await requireScheduleEditor();

  if (auth.error) {
    return auth.error;
  }

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const schedule = typeof payload?.id === "number" ? getPublicScheduleById(payload.id) : null;

  if (!payload || !schedule) {
    return NextResponse.json({ message: "Rozpis mezitím někdo smazal." }, { status: 404 });
  }

  const actor = auth.access.username;

  if ("price" in payload) {
    const price = payload.price === null ? null : Number(payload.price);

    if (price !== null && (!Number.isInteger(price) || price < 0 || price > maxPrice)) {
      return NextResponse.json({ message: "Cena lekce musí být celé číslo v korunách." }, { status: 400 });
    }

    setLessonPrice(schedule.id, price);
    logAdminAction(actor, "schedule.price", schedule.title, { note: price === null ? "bez ceny" : `${price} Kč za lekci` });
  } else {
    const person = lessonPayments(schedule).people.find((item) => item.key === payload.key);
    const paid = Number(payload.paid);

    if (!person || !Number.isInteger(paid) || paid < 0 || paid > person.lessons) {
      return NextResponse.json({ message: "Lekce se mezitím změnily. Načti přehled znovu." }, { status: 409 });
    }

    setPaid(schedule.id, person.key, paid, actor);
    logAdminAction(actor, "schedule.paid", `${person.name} · ${schedule.title}`, { note: `zaplaceno ${paid} z ${person.lessons}` });
  }

  return NextResponse.json({ schedule: lessonPayments(schedule) });
}
