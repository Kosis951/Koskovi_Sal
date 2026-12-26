"use client";

import { BadgePercent, LogIn } from "lucide-react";
import { useState } from "react";
import { LoginForm } from "@/components/dashboard/login-form";
import { buttonSecondary } from "@/components/ui/styles";

// Who has an account signs in; the prices are then for members of the club.
export function ExternalNotice({
  hasExternalPrices,
  isSignedIn,
  signIn,
}: {
  // What is shown are the prices for people outside the club.
  hasExternalPrices: boolean;
  isSignedIn: boolean;
  // Resolves to an error message, or null when it succeeded.
  signIn: (username: string, password: string, remember: boolean) => Promise<string | null>;
}) {
  const [isSigningIn, setIsSigningIn] = useState(false);

  if (isSignedIn && !hasExternalPrices) {
    return null;
  }

  const Icon = hasExternalPrices ? BadgePercent : LogIn;

  return (
    <section className="flex items-start gap-3 rounded-xl border border-accent bg-surface p-4 ring-1 ring-accent">
      <Icon className="mt-0.5 shrink-0 text-accent" size={22} />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          {hasExternalPrices ? "Ceny jsou pro tanečníky mimo TK Koškovi" : "Máš už účet TK Koškovi? Nejdřív se přihlas"}
        </p>
        <p className="mt-0.5 text-sm text-ink-muted">
          {isSignedIn
            ? "Členové klubu mají slevu. Jsi člen a nemáš ji? Ozvi se správci, ať tvůj účet označí."
            : hasExternalPrices
              ? "Členové klubu mají slevu, po přihlášení do svého účtu se ceny přepočítají."
              : "Údaje se vyplní samy a přihláška i lekce budou ve tvém účtu."}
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
