import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { CampPaymentPage } from "@/components/camps/camp-payment-page";
import { getAdminAccess } from "@/lib/auth";
import { paymentOf } from "@/lib/camp-payment";
import { getOwnPlanLessons } from "@/lib/camp-plan-db";
import { cancellationOf } from "@/lib/camps";
import { campTodayKey, getRegistrationByToken, toPublicCamp } from "@/lib/camps-db";
import { temporaryUntil } from "@/lib/temporary-accounts-db";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Platba za soustředění | Koškovi",
  // Somebody's own registration.
  referrer: "no-referrer",
  robots: { follow: false, index: false },
};

// The registration with its payment QR code; its address is secret.
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const access = getAdminAccess(await cookies());
  const { token } = await params;
  const found = getRegistrationByToken(token);

  if (!found) {
    notFound();
  }

  return (
    <CampPaymentPage
      camp={toPublicCamp(found.camp, found.registration.isExternal)}
      cancellation={cancellationOf(found.camp, found.registration, campTodayKey())}
      initialSession={access ? { permissions: access.permissions, role: access.role, username: access.username } : null}
      lessonPlan={getOwnPlanLessons(found.camp, found.registration)}
      payment={await paymentOf(found.camp, found.registration)}
      registration={found.registration}
      temporaryUntil={temporaryUntil(found.registration.username)}
      token={token}
    />
  );
}
