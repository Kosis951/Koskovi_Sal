import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { requireScheduleEditor } from "@/lib/api-auth";
import { appendAuditLog } from "@/lib/audit-log";
import { getAdminAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { syncScheduleBookings } from "@/lib/bookings-db";
import {
  getScheduleBlocks,
  maxScheduleBodyLength,
  maxScheduleTitleLength,
  parseSchedule,
} from "@/lib/public-schedule";
import { linkSuggestion, myLessonKeys } from "@/lib/my-lessons";
import { getSwapsFor } from "@/lib/schedule-swaps-db";
import {
  deletePublicSchedule,
  getPublicSchedule,
  getPublicScheduleById,
  getPublicSchedules,
  getPublishedScheduleDays,
  savePublicSchedule,
} from "@/lib/public-schedule-db";

export const dynamic = "force-dynamic";

const pragueDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" });
const shortDay = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", weekday: "short" });

// Public: the published schedules (the header asks whether to show the tab).
// Hall managers also get the unpublished drafts. The top-level fields are the
// nearest schedule, for apps that know only one; `schedules` has them all. A
// signed-in dancer also gets their own lessons in them ("date|start",
// partner's included) and, until they said whether lessons found by their
// name are theirs, the row to ask about.
export async function GET() {
  const access = getAdminAccess(await cookies());
  const canEdit = can.editSchedule(access);
  const schedule = getPublicSchedule(canEdit);
  const schedules = getPublicSchedules().filter((item) => item.published || canEdit);
  const days = access ? getPublishedScheduleDays().flatMap((item) => item.days) : [];

  return NextResponse.json(
    schedule.published || canEdit
      ? {
          ...schedule,
          schedules,
          ...(access && schedule.published
            ? {
                linkSuggestion: linkSuggestion(access.username, days),
                mine: myLessonKeys(access.username, days),
                swaps: getSwapsFor(access.username),
              }
            : {}),
        }
      : { body: "", published: false, schedules: [], title: schedule.title },
    { headers: { "Cache-Control": "no-store" } },
  );
}

async function syncCalendar(
  actor: string,
  schedule: { body: string; cancelTrainings: boolean; id: number; published: boolean; title: string },
) {
  const sync = await syncScheduleBookings({
    actor,
    blocks: schedule.published ? getScheduleBlocks(parseSchedule(schedule.body, pragueDate.format(new Date()))) : [],
    cancelTrainings: schedule.cancelTrainings,
    scheduleId: schedule.id,
    title: schedule.title,
  });

  // Logged like any other change, so it is in the history and today's
  // changes go out as notifications.
  for (const [action, list] of [
    ["booking.create", sync.created],
    ["booking.update", sync.updated],
    ["booking.delete", sync.removed],
  ] as const) {
    for (const booking of list) {
      await appendAuditLog({
        action,
        actor,
        bookingId: booking.id,
        details: {
          booking,
          date: booking.date,
          end: booking.end,
          previousBooking: sync.previous.find((old) => old.id === booking.id),
          start: booking.start,
          title: booking.title,
        },
      });
    }
  }

  return sync;
}

// ?id= – removes a schedule and its blocks from the hall calendar.
export async function DELETE(request: NextRequest) {
  const auth = await requireScheduleEditor();

  if (auth.error) {
    return auth.error;
  }

  const id = Number(request.nextUrl.searchParams.get("id"));
  const schedule = Number.isInteger(id) ? getPublicScheduleById(id) : null;

  if (!schedule) {
    return NextResponse.json({ message: "Rozpis nebyl nalezen." }, { status: 404 });
  }

  await syncCalendar(auth.access.username, { ...schedule, published: false });
  deletePublicSchedule(id);

  return NextResponse.json({ message: `Rozpis „${schedule.title}“ je smazaný.` });
}

// { id, title, body, published, cancelTrainings } – hall managers only. Id
// "new" makes another schedule; without an id (older apps) the nearest one
// is saved. A published schedule puts one block per day into the hall
// calendar; an unpublished one takes them out again.
export async function PUT(request: NextRequest) {
  const auth = await requireScheduleEditor();

  if (auth.error) {
    return auth.error;
  }

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const title = typeof payload?.title === "string" ? payload.title.replace(/\s+/g, " ").trim() : "";
  const body = typeof payload?.body === "string" ? payload.body.replace(/\r\n/g, "\n").trim() : "";

  if (title.length > maxScheduleTitleLength) {
    return NextResponse.json(
      { message: `Název může mít nejvýš ${maxScheduleTitleLength} znaků.` },
      { status: 400 },
    );
  }

  if (body.length > maxScheduleBodyLength) {
    return NextResponse.json(
      { message: `Rozpis může mít nejvýš ${maxScheduleBodyLength} znaků.` },
      { status: 400 },
    );
  }

  const published = payload?.published === true;
  const cancelTrainings = payload?.cancelTrainings === true;

  if (published && !body) {
    return NextResponse.json({ message: "Prázdný rozpis nejde zveřejnit." }, { status: 400 });
  }

  const actor = auth.access.username;
  const id =
    payload?.id === "new"
      ? undefined
      : typeof payload?.id === "number"
        ? payload.id
        : getPublicSchedule(true).id || undefined;

  if (id !== undefined && !getPublicScheduleById(id)) {
    return NextResponse.json({ message: "Rozpis mezitím někdo smazal." }, { status: 404 });
  }

  const schedule = savePublicSchedule({ body, cancelTrainings, id, published, title }, actor);
  const sync = await syncCalendar(actor, schedule);

  const skipped = sync.skipped.map(
    ({ conflict, date }) =>
      `${shortDay.format(new Date(`${date}T12:00:00`))} (koliduje s ${conflict.title} ${conflict.start}–${conflict.end})`,
  );

  return NextResponse.json({
    message: [
      published ? "Uloženo a zveřejněno." : "Uloženo (zatím nezveřejněno).",
      skipped.length > 0 ? `Do kalendáře sálu se nevešlo: ${skipped.join(", ")}.` : "",
    ]
      .filter(Boolean)
      .join(" "),
    schedule,
    skipped: skipped.length,
  });
}
