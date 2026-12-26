"use client";

import { Smartphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BackToInfo } from "@/components/camps/back-to-info";
import { CampTimetableContent } from "@/components/camps/camp-timetable-content";
import { AppHeader, type HeaderSession } from "@/components/ui/app-header";
import { buttonSecondary, eyebrow, pageContainer } from "@/components/ui/styles";
import { logoutAdmin } from "@/lib/admin-auth-client";
import type { SeenTimetable } from "@/lib/camp-timetable";

export function CampTimetablePage({
  guest,
  initialSession,
  timetable,
  today,
}: {
  // Opened from the link of a couple without an account; appLink opens the
  // same in the club's app (null on a computer).
  guest?: { appLink: string | null; name: string; until: string };
  initialSession: HeaderSession;
  // null: not published yet (only from the couple's link).
  timetable: SeenTimetable | null;
  today: string;
}) {
  const router = useRouter();
  const [session, setSession] = useState(initialSession);

  // Kept open on a phone: coming back to it shows the changes since.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") {
        router.refresh();
      }
    };

    document.addEventListener("visibilitychange", refresh);

    return () => document.removeEventListener("visibilitychange", refresh);
  }, [router]);

  async function logout() {
    await logoutAdmin();
    setSession(null);
  }

  return (
    <div className="min-h-screen bg-page text-ink">
      <AppHeader activeTab="info" onLogout={logout} session={session} />

      <main className={`${pageContainer} py-5 lg:py-8`}>
        <div className="mx-auto grid max-w-3xl grid-cols-1 gap-5">
          {guest ? (
            <section className="rounded-xl border border-line bg-surface p-4">
              <p className={eyebrow}>Rozpis pro</p>
              <p className="mt-1 text-lg font-black">{guest.name}</p>
              <p className="mt-1 text-sm text-ink-muted">Přihlašovat se nemusíš. Odkaz platí do {guest.until}, potom se sám smaže.</p>
              {guest.appLink ? (
                <a className={`${buttonSecondary} mt-3`} href={guest.appLink}>
                  <Smartphone size={16} />
                  Otevřít v aplikaci (od verze 1.2.7)
                </a>
              ) : null}
            </section>
          ) : (
            <BackToInfo session={session} />
          )}
          {timetable ? (
            <CampTimetableContent timetable={timetable} today={today} />
          ) : (
            <p className="rounded-xl border border-line bg-surface p-6 text-center font-semibold">
              Rozpis soustředění zatím není zveřejněný. Až bude, najdeš tu svoje lekce.
            </p>
          )}
        </div>
      </main>
    </div>
  );
}
