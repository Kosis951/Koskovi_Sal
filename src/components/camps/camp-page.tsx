"use client";

import { CalendarDays, MapPin, Music } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { BackToInfo } from "@/components/camps/back-to-info";
import { CampForm, type CampPerson } from "@/components/camps/camp-form";
import { ExternalNotice } from "@/components/camps/external-notice";
import { AppHeader, type HeaderSession } from "@/components/ui/app-header";
import { eyebrow, noticeTone, pageContainer } from "@/components/ui/styles";
import { loginAdmin, logoutAdmin } from "@/lib/admin-auth-client";
import { campStyles, formatCampRange, type FreePlaces, type PublicCamp } from "@/lib/camps";

// /soustredeni/<id>: what the camp is and the registration for it.
export function CampPage({
  camp,
  freePlaces,
  initialSession,
  isPreview,
  profile,
}: {
  camp: PublicCamp;
  freePlaces: FreePlaces;
  initialSession: HeaderSession;
  // Its manager looks at a camp that is not open.
  isPreview: boolean;
  profile: CampPerson;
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
        <div className="mx-auto grid max-w-5xl grid-cols-1 gap-5">
          <BackToInfo session={session} />
          <div>
            <div className="flex items-center gap-3">
              <p className={eyebrow}>Přihláška na soustředění</p>
              <span aria-hidden="true" className="brand-stripes w-20" />
            </div>
            <h1 className="mt-1 text-2xl font-black sm:text-3xl">{camp.title}</h1>
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold text-ink-muted">
              <Fact icon={<CalendarDays size={16} />}>{formatCampRange(camp)}</Fact>
              {camp.place ? <Fact icon={<MapPin size={16} />}>{camp.place}</Fact> : null}
              <Fact icon={<Music size={16} />}>{campStyles.find((style) => style.value === camp.style)?.label}</Fact>
            </p>
          </div>

          {isPreview ? (
            <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${noticeTone.warning}`}>
              Náhled: přihlášky nejsou spuštěné (nebo už skončily), ostatní tuhle stránku nevidí.
            </p>
          ) : null}

          {camp.isExternal || !session ? (
            <ExternalNotice
              hasExternalPrices={camp.isExternal}
              isSignedIn={Boolean(session)}
              signIn={async (username, password, remember) => {
                try {
                  await loginAdmin(username, password, remember);
                } catch (error) {
                  return error instanceof Error ? error.message : "Přihlášení se nepodařilo.";
                }

                // Everything again, with the person's prices and details.
                window.location.reload();

                return null;
              }}
            />
          ) : null}
          <CampForm
            camp={camp}
            freePlaces={freePlaces}
            isClosed={isPreview}
            isSignedIn={Boolean(session)}
            onFull={() => router.refresh()}
            onSent={(token) => router.push(`/soustredeni/platba/${token}`)}
            profile={profile}
          />
        </div>
      </main>
    </div>
  );
}

function Fact({ children, icon }: { children: ReactNode; icon: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="text-accent">{icon}</span>
      {children}
    </span>
  );
}
