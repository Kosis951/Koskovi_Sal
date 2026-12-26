import { NextRequest, NextResponse } from "next/server";
import { requireMainAdmin } from "@/lib/api-auth";
import { logAdminAction } from "@/lib/audit-log";
import { formatCzk, type CampRegistration } from "@/lib/camps";
import { getCamp, getPaymentTokens, getRegistrations } from "@/lib/camps-db";
import { sendToUsers } from "@/lib/push";
import { isRateLimited } from "@/lib/simple-rate-limit";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

// What is still to pay: the price, or the fee of a cancelled registration.
// Nothing while the amount is still to be agreed.
function owed(registration: CampRegistration) {
  if (registration.paidAt || registration.isAmountOpen) {
    return 0;
  }

  return registration.cancelledAt ? registration.cancelFee : registration.amount;
}

// A reminder to pay, to everyone who has not paid for the camp yet (to their
// phones with the app; registrations without an account get none). Each opens
// their own payment. Only the main administrator sends it.
export async function POST(_request: NextRequest, context: RouteContext) {
  const auth = await requireMainAdmin();

  if (auth.error) {
    return auth.error;
  }

  const camp = getCamp((await context.params).id);

  if (!camp) {
    return NextResponse.json({ message: "Soustředění už neexistuje." }, { status: 404 });
  }

  if (isRateLimited(`camp-payment-push:${camp.id}`, 3, 60 * 60 * 1000)) {
    return NextResponse.json({ message: "Připomínka už za poslední hodinu šla. Zkus to později." }, { status: 429 });
  }

  const unpaid = getRegistrations(camp.id).filter((registration) => owed(registration) > 0);
  const tokens = getPaymentTokens(camp.id);
  let reached = 0;

  for (const registration of unpaid) {
    const token = tokens.get(registration.id);
    const delivered =
      registration.username && token
        ? await sendToUsers([registration.username], {
            body: `${camp.title}: ${registration.cancelledAt ? "storno poplatek" : "zbývá zaplatit"} ${formatCzk(owed(registration))}. Klepni pro platební údaje.`,
            tag: `camp-payment-${registration.id}`,
            title: "Platba za soustředění",
            url: `/soustredeni/platba/${encodeURIComponent(token)}`,
          })
        : 0;

    if (delivered > 0) {
      reached += 1;
    }
  }

  const missed = unpaid.length - reached;

  if (unpaid.length === 0) {
    return NextResponse.json({ message: "Všichni mají zaplaceno, není komu připomínat." });
  }

  logAdminAction(auth.access.username, "camp.remind", camp.title, {
    note: `došla ${reached} z ${unpaid.length}`,
  });

  return NextResponse.json({
    message:
      `Připomínka platby došla ${reached} z ${unpaid.length} nezaplacených.` +
      (missed > 0 ? ` Bez účtu s aplikací: ${missed} – těm napiš e-mail (Kopírovat e-maily).` : ""),
    missed,
    reached,
  });
}
