import { AlertCircle, LogIn } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { buttonPrimary, noticeTone } from "@/components/ui/styles";

// `onLogin` resolves to an error message, or null when the login succeeded.
// `forgotHref`: where a forgotten password is asked for (another site gives
// the web's full address).
export function LoginForm({
  forgotHref = "/zapomenute-heslo",
  onLogin,
}: {
  forgotHref?: string;
  onLogin: (username: string, password: string, remember: boolean) => Promise<string | null>;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const usernameRef = useRef<HTMLInputElement>(null);

  // With a mouse one can type right away; on a phone the keyboard would cover
  // the buttons before anything is tapped.
  useEffect(() => {
    if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
      usernameRef.current?.focus();
    }
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      const loginError = await onLogin(username, password, remember);

      if (loginError) {
        setError(loginError);
        return;
      }

      setUsername("");
      setPassword("");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form className="grid gap-3" onSubmit={handleSubmit}>
      <label className="field-label">
        Jméno uživatele
        <input
          autoCapitalize="none"
          autoComplete="username"
          autoCorrect="off"
          className="field-input mt-1"
          name="username"
          onChange={(event) => setUsername(event.target.value)}
          ref={usernameRef}
          required
          value={username}
        />
      </label>
      <label className="field-label">
        Heslo
        <input
          autoComplete="current-password"
          className="field-input mt-1"
          name="password"
          onChange={(event) => setPassword(event.target.value)}
          required
          type="password"
          value={password}
        />
      </label>

      <label className="flex items-center gap-2 text-sm text-ink-muted">
        <input
          checked={remember}
          className="h-4 w-4 accent-[var(--k-brand)]"
          onChange={(event) => setRemember(event.target.checked)}
          type="checkbox"
        />
        Zůstat přihlášen/a
      </label>

      {error ? (
        <p className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${noticeTone.error}`}>
          <AlertCircle className="mt-0.5 shrink-0" size={16} />
          {error}
        </p>
      ) : null}

      <button className={`${buttonPrimary} h-11`} disabled={isSubmitting} type="submit">
        <LogIn size={17} />
        {isSubmitting ? "Přihlašuji…" : "Přihlásit"}
      </button>
      <a className="justify-self-center text-sm font-semibold text-accent hover:underline" href={forgotHref}>
        Zapomenuté heslo?
      </a>
    </form>
  );
}
