import { NextRequest, NextResponse } from "next/server";
import { getLessonInterests } from "@/lib/announcements-db";
import { requireScheduleEditor } from "@/lib/api-auth";
import { maxScheduleBodyLength } from "@/lib/public-schedule";
import { fillInterest, interestMessage } from "@/lib/schedule-interest";

export const dynamic = "force-dynamic";

const pragueDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" });
const pragueTime = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", minute: "2-digit", timeZone: "Europe/Prague" });

// The announcements where people said how many lessons they want.
export async function GET() {
  const auth = await requireScheduleEditor();

  if (auth.error) {
    return auth.error;
  }

  return NextResponse.json(
    {
      interests: getLessonInterests().map(({ id, people, title }) => ({
        id,
        lessons: people.reduce((sum, person) => sum + person.lessons, 0),
        people: people.length,
        title,
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

// Writes those interested into the free times of the text an editor has open,
// without saving it: { body, id } → { added, body, message }.
export async function POST(request: NextRequest) {
  const auth = await requireScheduleEditor();

  if (auth.error) {
    return auth.error;
  }

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const body = typeof payload?.body === "string" ? payload.body : "";
  const interest = getLessonInterests().find((item) => item.id === payload?.id);

  if (!interest) {
    return NextResponse.json({ message: "Oznámení se zájmem o lekce už neexistuje." }, { status: 404 });
  }

  const now = new Date();
  const result = fillInterest(body, interest.people, pragueDate.format(now), pragueTime.format(now));

  if (result.added === 0) {
    return NextResponse.json(
      {
        message:
          result.missing.length === 0
            ? "Všichni zájemci už v rozpisu svoje lekce mají."
            : "V rozpisu není žádný volný čas. Nejdřív je vypiš tlačítkem pro volné časy.",
      },
      { status: 409 },
    );
  }

  if (result.body.length > maxScheduleBodyLength) {
    return NextResponse.json({ message: "Rozpis by byl moc dlouhý. Rozděl ho na dva." }, { status: 400 });
  }

  return NextResponse.json({ added: result.added, body: result.body, message: interestMessage(result) });
}
