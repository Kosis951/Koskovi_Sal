import { NextRequest, NextResponse } from "next/server";
import { paymentOf } from "@/lib/camp-payment";
import { getOwnPlanLessons } from "@/lib/camp-plan-db";
import { cancellationOf } from "@/lib/camps";
import { campTodayKey, toPublicCamp, getRegistrationByToken } from "@/lib/camps-db";
import { campsSitePreflight, withCampsSite } from "@/lib/camps-site";
import { temporaryUntil } from "@/lib/temporary-accounts-db";

export const dynamic = "force-dynamic";

// One's own registration and its payment (for the apps); the token is secret.
async function read(_request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const found = getRegistrationByToken((await context.params).token);

  if (!found) {
    return NextResponse.json({ message: "Přihláška nenalezena." }, { status: 404 });
  }

  return NextResponse.json(
    {
      camp: toPublicCamp(found.camp, found.registration.isExternal),
      cancellation: cancellationOf(found.camp, found.registration, campTodayKey()),
      lessonPlan: getOwnPlanLessons(found.camp, found.registration),
      payment: await paymentOf(found.camp, found.registration),
      registration: found.registration,
      // The account chosen in the registration is deleted after this day.
      temporaryUntil: temporaryUntil(found.registration.username),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export const GET = withCampsSite(read);
export const OPTIONS = campsSitePreflight;
