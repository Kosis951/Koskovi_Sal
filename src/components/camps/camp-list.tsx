"use client";

import { ChevronRight, Tent } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { LessonsSubnav } from "@/components/lessons/lessons-subnav";
import { AppHeader, type HeaderSession } from "@/components/ui/app-header";
import { eyebrow, pageContainer } from "@/components/ui/styles";
import { logoutAdmin } from "@/lib/admin-auth-client";
import { campStyles, formatCampRange, type PublicCamp } from "@/lib/camps";

// /soustredeni: the camps to register for (or that there is none).
export function CampList({ camps, initialSession }: { camps: PublicCamp[]; initialSession: HeaderSession }) {
  const [session, setSession] = useState(initialSession);

  async function logout() {
    await logoutAdmin();
    setSession(null);
  }

  return (
    <div className="min-h-screen bg-page text-ink">
      <AppHeader activeTab="lessons" onLogout={logout} session={session} />
      <main className={`${pageContainer} py-5 lg:py-8`}>
        <div className="mx-auto grid max-w-3xl grid-cols-1 gap-5">
          <LessonsSubnav active="camps" session={session} />
          <div>
            <p className={eyebrow}>Přihlášky</p>
            <h1 className="mt-1 text-2xl font-black sm:text-3xl">Soustředění</h1>
          </div>
          {camps.length === 0 ? (
            <div className="rounded-xl border border-line bg-surface px-5 py-10 text-center">
              <Tent className="mx-auto text-ink-soft" size={28} />
              <p className="mt-3 font-semibold">Teď se nikam přihlásit nejde.</p>
              <p className="mt-1 text-sm text-ink-muted">Až spustíme přihlášky na další soustředění, najdeš je tady.</p>
            </div>
          ) : (
            camps.map((camp) => (
              <Link
                className="flex items-center gap-3 rounded-xl border border-line bg-surface p-4 transition hover:border-accent"
                href={`/soustredeni/${camp.id}`}
                key={camp.id}
              >
                <span className="bg-brand-gradient flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white">
                  <Tent size={20} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{camp.title}</span>
                  <span className="block text-sm text-ink-muted">
                    {formatCampRange(camp)} · {campStyles.find((style) => style.value === camp.style)?.label}
                    {camp.place ? ` · ${camp.place}` : ""}
                  </span>
                </span>
                <ChevronRight className="shrink-0 text-ink-soft" size={18} />
              </Link>
            ))
          )}
        </div>
      </main>
    </div>
  );
}
