import { NextRequest, NextResponse } from "next/server";
import { requireScheduleEditor } from "@/lib/api-auth";
import { getClientIp } from "@/lib/login-rate-limit";
import {
  cancelUntilKey,
  formatDayKey,
  lessonRequestKinds,
  nameKey,
} from "@/lib/public-schedule";
import { getPublishedScheduleDays } from "@/lib/public-schedule-db";
import { addScheduleRequest, getScheduleRequests } from "@/lib/schedule-requests-db";
import { isRateLimited } from "@/lib/simple-rate-limit";
import { maxPhoneInputLength, normalizePhone } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

const maxNameLength = 60;
const maxPreferredLength = 120;
const maxNoteLength = 300;
const pragueNow = new Intl.DateTimeFormat("en-CA", {
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
  minute: "2-digit",
  month: "2-digit",
  timeZone: "Europe/Prague",
  year: "numeric",
});

// All requests – hall managers only.
export async function GET() {
  const auth = await requireScheduleEditor();

  if (auth.error) {
    return auth.error;
  }

  return NextResponse.json(
    { requests: getScheduleRequests() },
    { headers: { "Cache-Control": "no-store" } },
  );
}

// From the public schedule, without signing in: { date, start, lessonName,
// kind: "cancel" | "move", preferred?, requesterName, phone?, note? }. Only for
// a lesson that is in the published schedule and still ahead: cancelling until
// a week before the trainer's first day, moving until two days before the
// lesson (see lessonRequestKinds).
export async function POST(request: NextRequest) {
  if (isRateLimited(`schedule-request:${getClientIp(request.headers)}`, 10, 60 * 60 * 1000)) {
    return NextResponse.json(
      { message: "Příliš mnoho žádostí z jednoho místa, zkus to později." },
      { status: 429 },
    );
  }

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const text = (field: string) => {
    const value = payload?.[field];

    return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  };
  const kind = payload?.kind === "move" ? "move" : payload?.kind === "cancel" ? "cancel" : null;
  const requesterName = text("requesterName");
  const preferred = text("preferred");
  const note = text("note");
  const phoneInput = text("phone");
  const phone = phoneInput.length > maxPhoneInputLength ? null : normalizePhone(phoneInput);

  if (!kind) {
    return NextResponse.json({ message: "Vyber, jestli lekci zrušit, nebo přesunout." }, { status: 400 });
  }

  if (!requesterName || requesterName.length > maxNameLength) {
    return NextResponse.json({ message: "Vyplň své jméno." }, { status: 400 });
  }

  if (kind === "move" && !preferred) {
    return NextResponse.json({ message: "Napiš, kam by se ti lekce hodila." }, { status: 400 });
  }

  if (preferred.length > maxPreferredLength || note.length > maxNoteLength) {
    return NextResponse.json({ message: "Text je příliš dlouhý." }, { status: 400 });
  }

  if (phone === null) {
    return NextResponse.json(
      { message: "Telefon zadej jako číslo, např. 777 123 456 nebo +421 900 123 456." },
      { status: 400 },
    );
  }

  // The lesson has to be in a published schedule and not over yet.
  const parts = Object.fromEntries(pragueNow.formatToParts(new Date()).map((part) => [part.type, part.value]));
  const todayKey = `${parts.year}-${parts.month}-${parts.day}`;
  const nowTime = `${parts.hour}:${parts.minute}`;
  const lessonName = text("lessonName");
  const published = getPublishedScheduleDays(todayKey);

  if (published.length === 0) {
    return NextResponse.json({ message: "Rozpis teď není zveřejněný." }, { status: 403 });
  }

  const isRow = (item: { kind: string; start?: string; text: string }) =>
    item.kind === "lesson" && item.start === payload?.start && nameKey(item.text) === nameKey(lessonName);
  // The rules count from the first day of the lesson's own schedule.
  const days =
    published.find((item) => item.days.some((day) => day.dateKey === payload?.date && day.rows.some(isRow)))?.days ?? [];
  const day = days.find((item) => item.dateKey === payload?.date);
  const row = day?.rows.find(isRow);

  if (!day?.dateKey || !row?.start || !row.end) {
    return NextResponse.json({ message: "Tahle lekce už v rozpisu není." }, { status: 404 });
  }

  if (day.dateKey < todayKey || (day.dateKey === todayKey && row.end <= nowTime)) {
    return NextResponse.json({ message: "Tahle lekce už proběhla." }, { status: 400 });
  }

  const kinds = lessonRequestKinds(days, day.dateKey, row.start, todayKey, nowTime);

  if (kind === "cancel" && !kinds.cancel) {
    const until = cancelUntilKey(days);
    return NextResponse.json(
      {
        message: `Zrušit lekci šlo nejpozději týden před příjezdem trenéra${until ? ` (do ${formatDayKey(until)})` : ""}. Teď už jen po osobní domluvě s organizátorem.`,
      },
      { status: 403 },
    );
  }

  if (kind === "move" && !kinds.move) {
    return NextResponse.json(
      { message: "O přesun šlo požádat nejpozději 4 hodiny před lekcí. Teď už jen po osobní domluvě s organizátorem." },
      { status: 403 },
    );
  }

  const id = addScheduleRequest({
    date: day.dateKey,
    end: row.end,
    kind,
    lessonName: row.text,
    note: note || undefined,
    phone: phone || undefined,
    preferred: kind === "move" ? preferred || undefined : undefined,
    requesterName,
    start: row.start,
  });

  if (!id) {
    return NextResponse.json(
      { message: "O tuhle lekci už žádost čeká, ozveme se." },
      { status: 409 },
    );
  }

  return NextResponse.json({
    message:
      kind === "cancel"
        ? "Žádost o zrušení je odeslaná. Lekce platí, dokud ti ji nepotvrdíme."
        : "Žádost o přesun je odeslaná. Přesun nemusí jít – ozveme se, jestli se podařil.",
  });
}
