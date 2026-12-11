"use client";

import { BadgePercent, LogIn } from "lucide-react";
import { useState } from "react";
import { LoginForm } from "@/components/dashboard/login-form";
import { buttonSecondary } from "@/components/ui/styles";

// The prices are for people outside the club; its members sign in for theirs.
export function ExternalNotice({
  isSignedIn,
  signIn,
}: {
  isSignedIn: boolean;
  // Resolves to an error message, or null when it succeeded.
  signIn: (username: string, password: string, remember: boolean) => Promise<string | null>;
}) {
  const [isSigningIn, setIsSigningIn] = useState(false);

  return (
    <section className="flex items-start gap-3 rounded-xl border border-accent bg-surface p-4 ring-1 ring-accent">
      <BadgePercent className="mt-0.5 shrink-0 text-accent" size={22} />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">Ceny jsou pro tanečníky mimo TK Koškovi</p>
        <p className="mt-0.5 text-sm text-ink-muted">
          {isSignedIn
            ? "Členové klubu mají slevu. Jsi člen a nemáš ji? Ozvi se správci, ať tvůj účet označí."
            : "Členové klubu mají slevu, po přihlášení do svého účtu se ceny přepočítají."}
        </p>
        {isSignedIn ? null : isSigningIn ? (
          <div className="mt-3 max-w-sm">
            <LoginForm onLogin={signIn} />
          </div>
        ) : (
          <button className={`${buttonSecondary} mt-3`} onClick={() => setIsSigningIn(true)} type="button">
            <LogIn size={16} />
            Přihlásit se
          </button>
        )}
      </div>
    </section>
  );
}
