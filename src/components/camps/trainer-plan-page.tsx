"use client";

import { CalendarX2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ScheduleView } from "@/components/schedule/schedule-view";
import { AppHeader, type HeaderSession } from "@/components/ui/app-header";
import { eyebrow, pageContainer } from "@/components/ui/styles";
import { logoutAdmin } from "@/lib/admin-auth-client";
import { plural } from "@/lib/camps";
import type { ScheduleDay } from "@/lib/public-schedule";

// Whom one trainer teaches at a camp, looking like a visiting trainer's
// schedule (/rozpis).
export function TrainerPlanPage({
  camp,
  days,
  initialSession,
  trainer,
}: {
  camp: { place: string; range: string; title: string };
  days: ScheduleDay[];
  initialSession: HeaderSession;
  trainer: string;
}) {
  const router = useRouter();
  const [session, setSession] = useState(initialSession);
  const count = days.reduce((sum, day) => sum + day.rows.filter((row) => row.kind === "lesson").length, 0);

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
        <div className="mx-auto grid max-w-5xl grid-cols-1 gap-5 xl:max-w-7xl">
          <div>
            <div className="flex items-center gap-3">
              <p className={eyebrow}>{camp.title}</p>
              <span aria-hidden="true" className="brand-stripes w-20" />
            </div>
            <h1 className="mt-1 text-2xl font-black sm:text-3xl">{trainer}</h1>
            <p className="mt-1 text-sm text-ink-muted">
              {[camp.range, camp.place, count > 0 ? `${count} ${plural(count, "lekce", "lekce", "lekcí")}` : ""].filter(Boolean).join(" · ")}
            </p>
          </div>

          {count > 0 ? (
            <ScheduleView days={days} />
          ) : (
            <div className="rounded-xl border border-line bg-surface p-8 text-center">
              <CalendarX2 aria-hidden="true" className="mx-auto text-ink-soft" size={28} />
              <p className="mt-3 font-semibold">Rozpis zatím není hotový</p>
              <p className="mt-1 text-sm text-ink-muted">Až budou lekce uložené, najdeš je na téhle stránce.</p>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
