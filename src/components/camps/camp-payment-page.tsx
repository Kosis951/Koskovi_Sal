"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { BackToInfo } from "@/components/camps/back-to-info";
import { CampPaymentContent } from "@/components/camps/camp-payment-content";
import { AppHeader, type HeaderSession } from "@/components/ui/app-header";
import { eyebrow, pageContainer } from "@/components/ui/styles";
import { logoutAdmin } from "@/lib/admin-auth-client";
import type { CampPayment } from "@/lib/camp-payment";
import type { OwnPlanLesson } from "@/lib/camp-plan";
import { can } from "@/lib/permissions";
import { formatCampRange, type CampCancellation, type CampRegistration, type PublicCamp } from "@/lib/camps";

// The registration is in: what to pay and how (QR code), what it holds.
export function CampPaymentPage({
  camp,
  cancellation,
  initialSession,
  lessonPlan,
  payment,
  registration,
  temporaryUntil,
  token,
}: {
  camp: PublicCamp;
  cancellation: CampCancellation | null;
  initialSession: HeaderSession;
  lessonPlan: OwnPlanLesson[];
  payment: CampPayment | null;
  registration: CampRegistration;
  temporaryUntil: string | null;
  token: string;
}) {
  const router = useRouter();
  const [session, setSession] = useState(initialSession);
  async function logout() {
    await logoutAdmin();
    setSession(null);
  }

  return (
    <div className="min-h-screen bg-page text-ink">
      <AppHeader activeTab="info" onLogout={logout} session={session} />
      <main className={`${pageContainer} py-5 lg:py-8`}>
        <div className="mx-auto grid max-w-3xl grid-cols-1 gap-5">
          <BackToInfo session={session} />
          <div>
            <p className={eyebrow}>{camp.title}</p>
            <h1 className="mt-1 text-2xl font-black sm:text-3xl">
              {registration.cancelledAt ? "Přihláška je zrušená" : "Přihláška je odeslaná"}
            </h1>
            <p className="mt-1 text-sm text-ink-muted">{formatCampRange(camp)}</p>
          </div>

          <CampPaymentContent
            camp={camp}
            cancellation={cancellation}
            hint={
              session
                ? `Když ses přihlásil/a se svým účtem, najdeš ji i v ${can.seeNews(session) ? "Info" : "Soustředění"} v Moje přihlášky.`
                : "Stránku si ulož nebo vyfoť, najdeš ji jen na téhle adrese."
            }
            lessonPlan={lessonPlan}
            onCancelled={() => router.refresh()}
            payment={payment}
            registration={registration}
            temporaryUntil={temporaryUntil}
            token={token}
          />
        </div>
      </main>
    </div>
  );
}
