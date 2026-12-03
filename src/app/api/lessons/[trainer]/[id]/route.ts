import { NextRequest, NextResponse } from "next/server";
import { createNameLookup } from "@/lib/auth";
import { requireTrainerAccess } from "@/lib/lessons-auth";
import { answerShift, changeLesson } from "@/lib/lessons-db";
import { sendToUsers } from "@/lib/push";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string; trainer: string }> };

const shortDay = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", timeZone: "UTC", weekday: "short" });

const messages = {
  cancel: "Lekce je zrušená.",
  confirm: "Lekce je potvrzená.",
  decline: "Žádost je odmítnutá.",
};

// { action: "confirm" | "decline" | "cancel", keepTime? } – who may do what
// is decided in changeLesson (trainer decides; the requester may only cancel
// their own). keepTime: confirmed at this time, it never moves to fill a gap.
export async function PATCH(request: NextRequest, context: RouteContext) {
  const { id, trainer } = await context.params;
  const auth = await requireTrainerAccess(trainer);

  if (auth.error) {
    return auth.error;
  }

  const payload = (await request.json().catch(() => null)) as { action?: unknown; keepTime?: unknown } | null;
  const action = payload?.action;

  // The dancer's answer to a move that filled a gap.
  if (action === "accept-move" || action === "decline-move") {
    const answer = answerShift({ accept: action === "accept-move", actor: auth.access.username, id, trainer: auth.trainer });

    return "error" in answer
      ? NextResponse.json({ message: answer.error }, { status: answer.status })
      : NextResponse.json({ message: answer.message });
  }

  if (action !== "confirm" && action !== "decline" && action !== "cancel") {
    return NextResponse.json({ message: "Neplatná akce." }, { status: 400 });
  }

  const result = changeLesson({
    action,
    actor: auth.access.username,
    canManage: auth.canManage,
    id,
    keepTime: payload?.keepTime === true,
    trainer: auth.trainer,
  });

  if ("error" in result) {
    return NextResponse.json({ message: result.error }, { status: result.status });
  }

  // The dancer learns the request was confirmed (a guest has no account).
  if (action === "confirm" && !result.lesson.guest) {
    const { date, end, start } = result.lesson;
    const day = shortDay.format(new Date(`${date}T12:00:00Z`));

    await sendToUsers([result.lesson.requester], {
      body: `${createNameLookup().name(auth.trainer)}: ${day} ${start}–${end}.${
        result.lesson.moveState === "kept" ? " Trenér ti nechal tenhle čas, lekce se posouvat nebude." : ""
      }`,
      tag: `lesson-${result.lesson.id}`,
      title: "Lekce potvrzená",
      url: "/lekce",
    }).catch(() => 0);
  }

  return NextResponse.json({ lesson: result.lesson, message: messages[action] });
}
