"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BackToInfo } from "@/components/camps/back-to-info";
import { CampTimetableContent } from "@/components/camps/camp-timetable-content";
import { AppHeader, type HeaderSession } from "@/components/ui/app-header";
import { pageContainer } from "@/components/ui/styles";
import { logoutAdmin } from "@/lib/admin-auth-client";
import type { DaySheet } from "@/lib/camp-sheet";
import type { SeenTimetable } from "@/lib/camp-timetable";

export function CampTimetablePage({
  initialSession,
  sheets,
  timetable,
  today,
}: {
  initialSession: HeaderSession;
  sheets: DaySheet[];
  timetable: SeenTimetable;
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
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-5">
          <BackToInfo />
          <CampTimetableContent sheets={sheets} timetable={timetable} today={today} />
        </div>
      </main>
    </div>
  );
}
