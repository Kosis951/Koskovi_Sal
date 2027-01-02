import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { getTimeRangeError, isDateKey } from "@/lib/booking-validation";
import { addSharedEvent, joinSharedEvent, leaveSharedEvent } from "@/lib/calendar-events-db";
import { getWeekendCompetitions } from "@/lib/csts";
import { can } from "@/lib/permissions";
import { sharedEvents } from "@/lib/personal-calendar";
import { addDaysToKey } from "@/lib/public-schedule";
import { isRateLimited } from "@/lib/simple-rate-limit";

export const dynamic = "force-dynamic";

const pragueDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" });
const maxTitle = 80;
const maxDays = 31;
// How far ahead an event can be.
const maxAhead = 550;

// Events from outside the hall that people add to their calendar: each is
// there once, with who goes. Only for the club's people.
async function requireMember() {
  const auth = await requireSession();

  if (auth.error || can.seeNews(auth.access)) {
    return auth;
  }

  return { error: NextResponse.json({ message: "Akce si můžou přidávat jen členové klubu." }, { status: 403 }) };
}

const list = (username: string) => sharedEvents(username, pragueDate.format(new Date()));

export async function GET() {
  const auth = await requireMember();

  return auth.error ?? NextResponse.json({ events: list(auth.access!.username) }, { headers: { "Cache-Control": "no-store" } });
}

// { eventId } – one goes too; { competitionId } – a ČSTS competition of the
// club; { title, place, dateFrom, dateTo, start, end } – any other event.
export async function POST(request: NextRequest) {
  const auth = await requireMember();

  if (auth.error) {
    return auth.error;
  }

  const { username } = auth.access!;

  if (isRateLimited(`calendar-events:${username}`, 40, 60 * 60 * 1000)) {
    return NextResponse.json({ message: "Moc změn najednou, zkus to za chvíli." }, { status: 429 });
  }

  const input = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const fail = (message: string, status = 400) => NextResponse.json({ message }, { status });

  if (typeof input.eventId === "number") {
    return joinSharedEvent(username, input.eventId)
      ? NextResponse.json({ events: list(username), message: "Máš to v kalendáři." })
      : fail("Tahle akce už v kalendáři není.", 404);
  }

  if (typeof input.competitionId === "number") {
    const data = getWeekendCompetitions(username);
    const competition = [...data.events, ...data.upcoming].find((event) => event.id === input.competitionId);

    if (!competition) {
      return fail("Tuhle soutěž teď nenacházím.", 404);
    }

    addSharedEvent(username, {
      dateFrom: competition.dateFrom,
      dateTo: competition.dateTo,
      end: null,
      link: competition.link,
      place: competition.city,
      source: `csts:${competition.id}`,
      start: null,
      title: competition.title,
    });

    return NextResponse.json({ events: list(username), message: "Soutěž máš v kalendáři." });
  }

  const text = (value: unknown) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "");
  const [title, place, dateFrom] = [text(input.title), text(input.place), text(input.dateFrom)];
  const dateTo = text(input.dateTo) || dateFrom;
  const [start, end] = [text(input.start) || null, text(input.end) || null];
  const today = pragueDate.format(new Date());

  if (!title || title.length > maxTitle || place.length > maxTitle) {
    return fail(`Vyplň název, nejvýš ${maxTitle} znaků.`);
  }

  if (!isDateKey(dateFrom) || !isDateKey(dateTo) || dateTo < dateFrom || dateTo > addDaysToKey(dateFrom, maxDays)) {
    return fail("Zkontroluj datum: konec nesmí být před začátkem.");
  }

  if (dateTo < today || dateFrom > addDaysToKey(today, maxAhead)) {
    return fail("Přidat jde jen akce, která teprve bude.");
  }

  if (start || end) {
    const timeError = dateFrom === dateTo ? getTimeRangeError(start, end) : "Čas jde zadat jen u akce na jeden den.";

    if (timeError) {
      return fail(timeError);
    }
  }

  const { joined } = addSharedEvent(username, { dateFrom, dateTo, end, link: null, place, source: null, start, title });

  return NextResponse.json({ events: list(username), message: joined ? "Stejnou akci už někdo přidal, máš ji v kalendáři s ním." : "Akci máš v kalendáři." });
}

// { eventId } – one does not go any more.
export async function DELETE(request: NextRequest) {
  const auth = await requireMember();

  if (auth.error) {
    return auth.error;
  }

  const { username } = auth.access!;
  const input = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;

  return typeof input.eventId === "number" && leaveSharedEvent(username, input.eventId)
    ? NextResponse.json({ events: list(username), message: "Akci už v kalendáři nemáš." })
    : NextResponse.json({ message: "Tuhle akci v kalendáři nemáš." }, { status: 404 });
}
