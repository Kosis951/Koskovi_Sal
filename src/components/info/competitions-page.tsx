"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CompetitionsSection } from "@/components/info/competitions-section";
import { AppHeader, type HeaderSession } from "@/components/ui/app-header";
import { eyebrow, pageContainer } from "@/components/ui/styles";
import { logoutAdmin } from "@/lib/admin-auth-client";
import type { WeekendCompetitions } from "@/lib/csts";

// /info/souteze: everything about competitions in one place, as in the apps
// (the account's ČSTS number, watched couples, competitions and results).
export function CompetitionsPage({ data, initialSession }: { data: WeekendCompetitions; initialSession: HeaderSession }) {
  const router = useRouter();

  async function logout() {
    await logoutAdmin();
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-page text-ink">
      <AppHeader activeTab="info" onLogout={logout} session={initialSession} />
      <main className={`${pageContainer} py-5 lg:py-8`}>
        <div className="mx-auto grid max-w-3xl grid-cols-1 gap-5">
          <Link className="inline-flex w-fit items-center gap-1 text-sm font-semibold text-accent hover:underline" href="/info">
            <ChevronLeft size={17} />
            Info
          </Link>
          <div>
            <p className={eyebrow}>Páry z klubu</p>
            <h1 className="mt-1 text-2xl font-black sm:text-3xl">Soutěže</h1>
          </div>
          <CompetitionsSection data={data} />
        </div>
      </main>
    </div>
  );
}
