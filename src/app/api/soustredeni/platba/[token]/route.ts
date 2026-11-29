import { NextRequest, NextResponse } from "next/server";
import { paymentOf } from "@/lib/camp-payment";
import { toPublicCamp, getRegistrationByToken } from "@/lib/camps-db";
import { campsSitePreflight, withCampsSite } from "@/lib/camps-site";

export const dynamic = "force-dynamic";

// One's own registration and its payment (for the apps); the token is secret.
async function read(_request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const found = getRegistrationByToken((await context.params).token);

  if (!found) {
    return NextResponse.json({ message: "Přihláška nenalezena." }, { status: 404 });
  }

  return NextResponse.json(
    {
      camp: toPublicCamp(found.camp),
      payment: await paymentOf(found.camp, found.registration),
      registration: found.registration,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export const GET = withCampsSite(read);
export const OPTIONS = campsSitePreflight;
