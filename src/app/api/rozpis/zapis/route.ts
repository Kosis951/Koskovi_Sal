import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { logAdminAction } from "@/lib/audit-log";
import { signOff, signUp } from "@/lib/schedule-signup";
import { runWaitlist } from "@/lib/schedule-waitlist";
import { isRateLimited } from "@/lib/simple-rate-limit";

export const dynamic = "force-dynamic";

// Signing up for a free time of the visiting trainer: { id, date, start, name }.
export function POST(request: NextRequest) {
  return change(request, "schedule.signup");
}

// Signing off again: { id, date, start }.
export function DELETE(request: NextRequest) {
  return change(request, "schedule.signoff");
}

async function change(request: NextRequest, action: "schedule.signoff" | "schedule.signup") {
  const auth = await requireSession();

  if (auth.error) {
    return auth.error;
  }

  const { username } = auth.access;

  if (isRateLimited(`schedule-signup:${username}`, 60, 60 * 60 * 1000)) {
    return NextResponse.json({ message: "Příliš mnoho změn za sebou, zkus to později." }, { status: 429 });
  }

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const { date, id, name, start } = payload ?? {};

  if (
    typeof id !== "number" ||
    typeof date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    typeof start !== "string" ||
    !/^\d{2}:\d{2}$/.test(start)
  ) {
    return NextResponse.json({ message: "Vyber čas v rozpisu." }, { status: 400 });
  }

  const place = { date, start };
  const result =
    action === "schedule.signup"
      ? signUp(username, id, place, typeof name === "string" ? name : "")
      : signOff(username, id, place);

  if ("error" in result) {
    return NextResponse.json({ message: result.error }, { status: result.status });
  }

  // The time goes to whoever waits for it.
  if (action === "schedule.signoff") {
    await runWaitlist(id);
  }

  logAdminAction(username, action, `${result.name} · ${result.title}`, place);

  return NextResponse.json({ message: result.message });
}
