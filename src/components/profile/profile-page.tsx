"use client";

import { CstsLink } from "@/components/info/csts-link";
import type { CompetitionMe } from "@/lib/csts";
import { Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { LoginForm } from "@/components/dashboard/login-form";
import { AppHeader, profileChangeEvent, type HeaderSession } from "@/components/ui/app-header";
import { can } from "@/lib/permissions";
import { PartnerCard } from "@/components/profile/partner-card";
import { RegisterForm } from "@/components/profile/register-form";
import { DeleteAccountForm } from "@/components/ui/delete-account-form";
import { MyFeedbackCard } from "@/components/profile/my-feedback";
import { FeedbackButton } from "@/components/ui/feedback-button";
import { FeedbackChat } from "@/components/ui/feedback-chat";
import { PasswordChangeForm } from "@/components/ui/password-change-form";
import { buttonPrimary, eyebrow, noticeTone, pageContainer } from "@/components/ui/styles";
import { loginAdmin, logoutAdmin } from "@/lib/admin-auth-client";
import type { UserProfile } from "@/lib/admin-users-db";
import { formatCampDay } from "@/lib/camps";
import { formatPhone } from "@/lib/whatsapp";

// /profil: the name shown instead of the login, the usual dance partner, and
// the password.
export function ProfilePage({
  csts,
  initialProfile,
  initialSession,
  openFeedback,
  temporaryUntil,
}: {
  // The link to a ČSTS member (by IDT).
  csts: CompetitionMe | null;
  initialProfile: UserProfile;
  initialSession: HeaderSession;
  // The ticket whose chat a link opens.
  openFeedback: string | null;
  // An account from a camp's registration: its last day.
  temporaryUntil: string | null;
}) {
  const router = useRouter();
  const [chat, setChat] = useState(openFeedback);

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
      <AppHeader activeTab="none" onLogout={logout} session={initialSession} />
      <main className={`${pageContainer} py-5 lg:py-8`}>
        <div className="mx-auto grid max-w-xl gap-5">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className={eyebrow}>Účet {initialSession?.username ?? ""}</p>
              <h1 className="mt-1 text-2xl font-black sm:text-3xl">Můj profil</h1>
            </div>
            <FeedbackButton isSignedIn={Boolean(initialSession)} onSent={setChat} />
          </div>
          {!initialSession ? (
            <>
              <section className="rounded-xl border border-line bg-surface p-4 sm:p-5">
                <LoginForm onLogin={login} />
              </section>
              <section className="rounded-xl border border-line bg-surface p-4 sm:p-5">
                <h2 className="text-lg font-black">Nemáš účet?</h2>
                <p className="mb-3 mt-1 text-sm text-ink-muted">
                  Kalendář sálu a rozpis vidíš i bez něj. S účtem uvidíš trenéry, objednáš lekce a budeš mít přehled o
                  svých lekcích.
                </p>
                <RegisterForm onRegistered={() => router.refresh()} />
              </section>
            </>
          ) : (
            <>
              {temporaryUntil ? (
                <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${noticeTone.warning}`}>
                  Účet máš z přihlášky na soustředění. Po jeho skončení ({formatCampDay(temporaryUntil)}) se sám smaže.
                </p>
              ) : null}
              <MyFeedbackCard onOpen={setChat} />
              <section className="rounded-xl border border-line bg-surface p-4 sm:p-5">
                <ProfileForm
                  initialProfile={initialProfile}
                  isTrainer={can.haveLessonCalendar(initialSession)}
                />
              </section>
              {can.haveLessonCalendar(initialSession) || temporaryUntil ? null : <PartnerCard />}
              {temporaryUntil ? null : <CstsLink me={csts} />}
              <section className="rounded-xl border border-line bg-surface p-4 sm:p-5">
                <h2 className="mb-3 text-lg font-black">Změna hesla</h2>
                <PasswordChangeForm />
              </section>
              {initialSession.role === "admin" ? null : (
                <section className="rounded-xl border border-line bg-surface p-4 sm:p-5">
                  <h2 className="mb-3 text-lg font-black">Smazat účet</h2>
                  <DeleteAccountForm />
                </section>
              )}
            </>
          )}
        </div>
      </main>
      <FeedbackChat id={initialSession ? chat : null} onClose={() => setChat(null)} />
    </div>
  );
}

function ProfileForm({ initialProfile, isTrainer }: { initialProfile: UserProfile; isTrainer: boolean }) {
  const [displayName, setDisplayName] = useState(initialProfile.displayName ?? "");
  const [email, setEmail] = useState(initialProfile.email ?? "");
  const [phone, setPhone] = useState(initialProfile.phone ? formatPhone(initialProfile.phone) : "");
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    setResult(null);

    try {
      const response = await fetch("/api/account/profile", {
        body: JSON.stringify({ displayName, email: email.trim(), phone }),
        headers: { "Content-Type": "application/json" },
        method: "PUT",
      });
      const data = (await response.json().catch(() => ({}))) as {
        message?: string;
        profile?: UserProfile;
      };

      if (response.ok) {
        setPhone(data.profile?.phone ? formatPhone(data.profile.phone) : "");
      }

      setResult({
        ok: response.ok,
        text: data.message ?? (response.ok ? "Uloženo." : "Profil se nepodařilo uložit."),
      });

      if (response.ok) {
        window.dispatchEvent(new Event(profileChangeEvent));
      }
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form className="grid gap-3" onSubmit={handleSubmit}>
      <label className="field-label">
        Jméno a příjmení
        <input
          autoComplete="name"
          className="field-input mt-1"
          maxLength={60}
          onChange={(event) => setDisplayName(event.target.value)}
          placeholder="Petr Novák"
          value={displayName}
        />
        <span className="mt-1 block text-xs font-normal text-ink-soft">
          {isTrainer
            ? "Ukáže se u tvého kalendáře lekcí místo názvu účtu."
            : "Uvidí ho trenér u tvých lekcí. Bez něj se ukazuje název účtu."}
        </span>
      </label>
      <label className="field-label">
        E-mail
        <input
          autoComplete="email"
          className="field-input mt-1"
          inputMode="email"
          maxLength={120}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="jana@seznam.cz"
          type="email"
          value={email}
        />
        <span className="mt-1 block text-xs font-normal text-ink-soft">
          Pošleme na něj přihlášky na soustředění a odkaz, když zapomeneš heslo.
        </span>
      </label>
      <label className="field-label">
        Telefon (nepovinné)
        <input
          autoComplete="tel"
          className="field-input mt-1"
          inputMode="tel"
          maxLength={30}
          onChange={(event) => setPhone(event.target.value)}
          placeholder="777 123 456"
          type="tel"
          value={phone}
        />
        <span className="mt-1 block text-xs font-normal text-ink-soft">
          {isTrainer
            ? "Jen pro tvůj profil, ostatní ho nevidí."
            : "Vidí ho jen trenér, u kterého máš lekci, aby ti mohl napsat na WhatsApp."}
        </span>
      </label>
      {result ? (
        <p className={`rounded-lg border px-3 py-2 text-sm ${result.ok ? noticeTone.success : noticeTone.error}`}>
          {result.text}
        </p>
      ) : null}
      <button className={`${buttonPrimary} h-11`} disabled={isSaving} type="submit">
        <Save size={16} />
        {isSaving ? "Ukládám…" : "Uložit profil"}
      </button>
    </form>
  );
}
