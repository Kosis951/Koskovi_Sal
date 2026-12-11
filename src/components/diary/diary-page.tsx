"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LoginForm } from "@/components/dashboard/login-form";
import { DiaryView, StudentsCard } from "@/components/diary/diary-view";
import { AppHeader, type HeaderSession } from "@/components/ui/app-header";
import { buttonSecondary, eyebrow, pageContainer } from "@/components/ui/styles";
import { loginAdmin, logoutAdmin } from "@/lib/admin-auth-client";

export function DiaryPage({
  coupleKey,
  initialSession,
  isTrainer,
}: {
  coupleKey: string | null;
  initialSession: HeaderSession;
  isTrainer: boolean;
}) {
  const router = useRouter();

  async function login(username: string, password: string, remember: boolean) {
    try {
      await loginAdmin(username, password, remember);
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
      <AppHeader activeTab="diary" onLogout={logout} session={initialSession} />
      <main className={`${pageContainer} py-5 lg:py-8`}>
        <div className="mx-auto grid max-w-3xl grid-cols-1 gap-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className={eyebrow}>{coupleKey ? "Žák" : "Pár"}</p>
              <h1 className="mt-1 text-2xl font-black sm:text-3xl">Tréninkový deník</h1>
            </div>
            {coupleKey ? (
              <Link className={buttonSecondary} href={isTrainer ? "/info" : "/denik"}>
                Zpět
              </Link>
            ) : null}
          </div>
          {!initialSession ? (
            <section className="rounded-xl border border-line bg-surface p-4 sm:p-5">
              <LoginForm onLogin={login} />
            </section>
          ) : (
            <>
              {isTrainer && !coupleKey ? <StudentsCard /> : null}
              <DiaryView coupleKey={coupleKey} isTrainer={isTrainer} key={coupleKey ?? "own"} />
            </>
          )}
        </div>
      </main>
    </div>
  );
}
