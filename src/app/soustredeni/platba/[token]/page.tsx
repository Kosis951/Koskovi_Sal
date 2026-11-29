import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { CampPaymentPage } from "@/components/camps/camp-payment-page";
import { getAdminAccess } from "@/lib/auth";
import { paymentOf } from "@/lib/camp-payment";
import { getRegistrationByToken, toPublicCamp } from "@/lib/camps-db";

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
  const found = getRegistrationByToken((await params).token);

  if (!found) {
    notFound();
  }

  return (
    <CampPaymentPage
      camp={toPublicCamp(found.camp)}
      initialSession={access ? { permissions: access.permissions, role: access.role, username: access.username } : null}
      payment={await paymentOf(found.camp, found.registration)}
      registration={found.registration}
    />
  );
}
