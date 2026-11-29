"use client";

import { ChevronRight, LogIn, Tent } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { LoginForm } from "@/components/dashboard/login-form";
import { LessonsSubnav } from "@/components/lessons/lessons-subnav";
import { AppHeader, type HeaderSession } from "@/components/ui/app-header";
import { buttonSecondary, eyebrow, pageContainer } from "@/components/ui/styles";
import { loginAdmin, logoutAdmin } from "@/lib/admin-auth-client";
import { campStyles, formatCampDay, formatCampRange, formatCzk, type MyCamp, type PublicCamp } from "@/lib/camps";

// /soustredeni: the camps to register for (or that there is none).
export function CampList({
  camps,
  initialSession,
  mine,
}: {
  camps: PublicCamp[];
  initialSession: HeaderSession;
  mine: MyCamp[];
}) {
  const router = useRouter();
  const [isSigningIn, setIsSigningIn] = useState(false);
  const session = initialSession;

  // The server page then shows what the account may see.
  async function login(username: string, password: string) {
    try {
      await loginAdmin(username, password);
    } catch (error) {
      return error instanceof Error ? error.message : "Přihlášení se nepodařilo.";
    }

    router.refresh();

    return null;
  }

  async function logout() {
    await logoutAdmin();
    router.refresh();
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
          {mine.length > 0 ? (
            <section className="grid gap-3">
              <h2 className="text-lg font-black">Moje přihlášky</h2>
              {mine.map((item) => (
                <Link
                  className="flex items-center gap-3 rounded-xl border border-line bg-surface p-4 transition hover:border-accent"
                  href={`/soustredeni/platba/${item.token}`}
                  key={item.token}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{item.title}</span>
                    <span className="block text-sm text-ink-muted">
                      {formatCampDay(item.from)} – {formatCampDay(item.to)}
                    </span>
                  </span>
                  <span className={`text-right text-sm font-semibold ${item.paidAt ? "text-free-ink" : "text-ink-muted"}`}>
                    {item.cancelledAt
                      ? "Zrušená"
                      : item.paidAt
                        ? "Zaplaceno"
                        : item.isAmountOpen
                          ? "Částka dohodou"
                          : item.amount > 0
                            ? `K zaplacení ${formatCzk(item.amount)}`
                            : "Přihlášeno"}
                  </span>
                  <ChevronRight className="shrink-0 text-ink-soft" size={18} />
                </Link>
              ))}
            </section>
          ) : null}
          {camps.length === 0 ? (
            <div className="rounded-xl border border-line bg-surface px-5 py-10 text-center">
              <Tent className="mx-auto text-ink-soft" size={28} />
              <p className="mt-3 font-semibold">Teď se nikam přihlásit nejde.</p>
              <p className="mt-1 text-sm text-ink-muted">Až spustíme přihlášky na další soustředění, najdeš je tady.</p>
            </div>
          ) : (
            <>
              {mine.length > 0 ? <h2 className="text-lg font-black">Otevřené přihlášky</h2> : null}
              {camps.map((camp) => (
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
              ))}
            </>
          )}
          {session ? null : (
            <section className="rounded-xl border border-line bg-surface p-4 sm:p-5">
              <p className="text-sm text-ink-muted">
                Některá soustředění jsou nejdřív jen pro členy TK Koškovi nebo pro přihlášené. Máš účet? Přihlas se.
              </p>
              {isSigningIn ? (
                <div className="mt-3">
                  <LoginForm onLogin={login} />
                </div>
              ) : (
                <button className={`${buttonSecondary} mt-3`} onClick={() => setIsSigningIn(true)} type="button">
                  <LogIn size={16} />
                  Přihlásit se
                </button>
              )}
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
