"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { AppHeader } from "@/components/ui/app-header";
import { buttonPrimary, buttonSecondary, eyebrow, noticeTone, pageContainer } from "@/components/ui/styles";

function Frame({ children, title }: { children: React.ReactNode; title: string }) {
  return (
    <div className="min-h-screen bg-page text-ink">
      <AppHeader activeTab="none" onLogout={() => undefined} session={null} />
      <main className={`${pageContainer} py-5 lg:py-8`}>
        <div className="mx-auto grid max-w-md gap-5">
          <div>
            <p className={eyebrow}>Účet</p>
            <h1 className="mt-1 text-2xl font-black sm:text-3xl">{title}</h1>
          </div>
          <section className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:p-5">{children}</section>
        </div>
      </main>
    </div>
  );
}

type Notice = { ok: boolean; text: string } | null;

function NoticeLine({ notice }: { notice: Notice }) {
  return notice ? (
    <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${notice.ok ? noticeTone.success : noticeTone.error}`} role="status">
      {notice.text}
    </p>
  ) : null;
}

// /zapomenute-heslo: a link for a new password to the account's e-mail.
export function ForgotPasswordPage() {
  const [login, setLogin] = useState("");
  const [notice, setNotice] = useState<Notice>(null);
  const [isSending, setIsSending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSending(true);

    try {
      const response = await fetch("/api/auth/zapomenute-heslo", {
        body: JSON.stringify({ login }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      });
      const data = (await response.json().catch(() => ({}))) as { message?: string };

      setNotice({ ok: response.ok, text: data.message ?? "Nepovedlo se." });
    } catch {
      setNotice({ ok: false, text: "Nepodařilo se spojit se serverem." });
    } finally {
      setIsSending(false);
    }
  }

  return (
    <Frame title="Zapomenuté heslo">
      <form className="grid gap-3" onSubmit={submit}>
        <p className="text-sm text-ink-muted">Pošleme ti odkaz na nastavení nového hesla na e-mail, který máš u účtu.</p>
        <label className="field-label">
          Tvůj e-mail nebo jméno účtu
          <input autoComplete="username" className="field-input mt-1" onChange={(event) => setLogin(event.target.value)} required value={login} />
        </label>
        <NoticeLine notice={notice} />
        <button className={buttonPrimary} disabled={isSending} type="submit">
          {isSending ? "Posílám…" : "Poslat odkaz"}
        </button>
        <p className="text-xs text-ink-soft">Nemáš u účtu e-mail? Napiš správci klubu, heslo ti nastaví.</p>
      </form>
    </Frame>
  );
}

// /nove-heslo?t=…: the link from the e-mail.
export function NewPasswordPage({ token }: { token: string }) {
  const [username, setUsername] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [notice, setNotice] = useState<Notice>(null);
  const [isDone, setIsDone] = useState(false);

  useEffect(() => {
    void fetch(`/api/auth/nove-heslo?t=${encodeURIComponent(token)}`)
      .then(async (response) => {
        const data = (await response.json().catch(() => ({}))) as { message?: string; username?: string };

        if (response.ok && data.username) {
          setUsername(data.username);
        } else {
          setNotice({ ok: false, text: data.message ?? "Odkaz už neplatí." });
        }
      })
      .catch(() => setNotice({ ok: false, text: "Nepodařilo se spojit se serverem." }));
  }, [token]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (password !== again) {
      setNotice({ ok: false, text: "Hesla se neshodují." });
      return;
    }

    const response = await fetch("/api/auth/nove-heslo", {
      body: JSON.stringify({ password, token }),
      headers: { "Content-Type": "application/json" },
      method: "POST",
    });
    const data = (await response.json().catch(() => ({}))) as { message?: string };

    setNotice({ ok: response.ok, text: data.message ?? "Nepovedlo se." });
    setIsDone(response.ok);
  }

  return (
    <Frame title="Nové heslo">
      {username && !isDone ? (
        <form className="grid gap-3" onSubmit={submit}>
          <p className="text-sm text-ink-muted">
            Účet <strong className="text-ink">{username}</strong>. Heslo musí mít aspoň 8 znaků.
          </p>
          <input autoComplete="username" className="hidden" readOnly value={username} />
          <label className="field-label">
            Nové heslo
            <input autoComplete="new-password" className="field-input mt-1" minLength={8} onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
          </label>
          <label className="field-label">
            Heslo znovu
            <input autoComplete="new-password" className="field-input mt-1" minLength={8} onChange={(event) => setAgain(event.target.value)} required type="password" value={again} />
          </label>
          <NoticeLine notice={notice} />
          <button className={buttonPrimary} type="submit">
            Nastavit heslo
          </button>
        </form>
      ) : (
        <>
          <NoticeLine notice={notice} />
          {notice === null ? <p className="text-sm text-ink-muted">Ověřuji odkaz…</p> : null}
          {isDone ? (
            <>
              <p className="text-sm text-ink-muted">V aplikaci v telefonu se přihlas novým heslem.</p>
              <Link className={buttonPrimary} href="/profil">
                Přihlásit se
              </Link>
            </>
          ) : notice ? (
            <Link className={buttonSecondary} href="/zapomenute-heslo">
              Poslat nový odkaz
            </Link>
          ) : null}
        </>
      )}
    </Frame>
  );
}
