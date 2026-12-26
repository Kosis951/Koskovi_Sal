// soustredeni.tkkoskovi.cz (served by the relay on the NAS): what the club
// plans, and the registration for a camp – mainly for people outside the club.
// Everything is read from the web and sent to it; nothing is kept here. Built
// by scripts/build-app-site.mts. Addresses: #/ (the list), #/akce/<id>,
// #/rozpis/<id>, #/prihlaska/<token> (after #, so the secret token stays in the browser).
import { CalendarClock, CalendarDays, ChevronLeft, ChevronRight, LogIn, LogOut, MapPin, Moon, Music, Sun, Tent } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { CampForm, type CampPerson } from "@/components/camps/camp-form";
import { CampPaymentContent } from "@/components/camps/camp-payment-content";
import { CampTimetableContent } from "@/components/camps/camp-timetable-content";
import { ExternalNotice } from "@/components/camps/external-notice";
import { LoginForm } from "@/components/dashboard/login-form";
import { buttonPrimary, eyebrow, noticeTone, pageContainer } from "@/components/ui/styles";
import type { PlannedItem } from "@/lib/announcements";
import type { CampPayment } from "@/lib/camp-payment";
import type { OwnPlanLesson } from "@/lib/camp-plan";
import type { SeenTimetable } from "@/lib/camp-timetable";
import {
  campStyles,
  formatCampDay,
  formatCampRange,
  formatCzk,
  type CampCancellation,
  type CampRegistration,
  type FreePlaces,
  type MyCamp,
  type PublicCamp,
} from "@/lib/camps";

const web = document.documentElement.dataset.web || "https://sal.tkkoskovi.cz";
const tokensKey = "koskovi-prihlasky";

type ListedCamp = PublicCamp & { freePlaces: FreePlaces; isActive: boolean };
type Overview = { camps: ListedCamp[]; hiddenMine?: MyCamp[]; mine?: MyCamp[]; planned: PlannedItem[] };
type Session = { authenticated?: boolean; clubMember?: boolean; displayName?: string | null; username?: string | null } | null;
type Payment = { camp: PublicCamp; cancellation: CampCancellation | null; lessonPlan?: OwnPlanLesson[]; payment: CampPayment | null; registration: CampRegistration; temporaryUntil?: string | null };

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${web}${path}`, { cache: "no-store", credentials: "include" });
  const data = (await response.json().catch(() => ({}))) as T & { message?: string };

  if (!response.ok) {
    throw new Error(data.message ?? "Nepodařilo se načíst údaje, zkuste to za chvíli.");
  }

  return data;
}

const message = (error: unknown) =>
  error instanceof TypeError || !(error instanceof Error) ? "Nepodařilo se spojit se serverem, zkuste to za chvíli." : error.message;

// Into the web's account (its cookie is shared with this site); an error
// message, or null.
async function signIn(username: string, password: string) {
  try {
    const response = await fetch(`${web}/api/auth/login`, {
      body: JSON.stringify({ password, username }),
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      method: "POST",
    });

    if (!response.ok) {
      const data = (await response.json().catch(() => ({}))) as { message?: string };

      return data.message ?? "Přihlášení se nepodařilo.";
    }
  } catch (error) {
    return message(error);
  }

  // Everything again, with the person's camps and prices.
  window.location.reload();

  return null;
}

async function signOut() {
  await fetch(`${web}/api/auth/logout`, { credentials: "include", method: "POST" }).catch(() => undefined);
  window.location.reload();
}

// The registrations sent from this browser.
function savedTokens(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(tokensKey) ?? "[]") as unknown;

    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").slice(0, 10) : [];
  } catch {
    return [];
  }
}

function saveToken(token: string) {
  try {
    localStorage.setItem(tokensKey, JSON.stringify([token, ...savedTokens().filter((other) => other !== token)].slice(0, 10)));
  } catch {
    // Private mode: the page's address is enough.
  }
}

function useRoute() {
  const read = () => window.location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  const [route, setRoute] = useState(read);

  useEffect(() => {
    const change = () => {
      setRoute(read());
      window.scrollTo(0, 0);
    };

    window.addEventListener("hashchange", change);

    return () => window.removeEventListener("hashchange", change);
  }, []);

  return route;
}

function App() {
  const [section, id = ""] = useRoute();
  // Undefined: not known yet.
  const [session, setSession] = useState<Session | undefined>(undefined);

  useEffect(() => {
    getJson<Session>("/api/auth/session").then(
      (found) => setSession(found?.authenticated ? found : null),
      () => setSession(null),
    );
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-page text-ink">
      <Header session={session ?? null} />
      <main className={`${pageContainer} flex-1 py-5 lg:py-8`}>
        {section === "prihlaseni" ? <SignIn /> : null}
        {session === null && (section === "rozpis" || !id) && section !== "prihlaseni" ? <SignInCard /> : null}
        {section === "akce" && id ? <CampDetail id={id} key={id} session={session ?? null} /> : null}
        {section === "rozpis" && id ? <Timetable id={id} key={id} /> : null}
        {section === "prihlaska" && id ? <Registration key={id} token={id} /> : null}
        {section === "prihlaseni" || ((section === "akce" || section === "rozpis" || section === "prihlaska") && id) ? null : <List />}
      </main>
      <footer className={`${pageContainer} pb-8 text-center text-xs text-ink-soft`}>
        TK Koškovi ·{" "}
        <a className="hover:text-ink" href="https://app.tkkoskovi.cz/support">
          Podpora
        </a>{" "}
        ·{" "}
        <a className="hover:text-ink" href="https://app.tkkoskovi.cz/privacy">
          Ochrana soukromí
        </a>{" "}
        ·{" "}
        <a className="hover:text-ink" href={`${web}/`}>
          Web sálu
        </a>
      </footer>
    </div>
  );
}

function Header({ session }: { session: Session }) {
  const [isDark, setIsDark] = useState(() => document.documentElement.classList.contains("dark"));

  function toggle() {
    const dark = !isDark;

    document.documentElement.classList.toggle("dark", dark);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    setIsDark(dark);

    try {
      localStorage.setItem("koskovi-theme", dark ? "dark" : "light");
    } catch {
      // Private mode.
    }
  }

  return (
    <header className="app-header bg-brand-gradient sticky top-0 z-40 border-b border-black/10 bg-header pt-[var(--app-safe-top)] text-white">
      <div className={`${pageContainer} flex h-14 items-center gap-3`}>
        <a className="flex shrink-0 items-center" href="#/">
          <img alt="Koškovi" className="h-6 w-auto sm:hidden" height={62} src="/brand/znak-white.svg" width={71} />
          <img alt="Koškovi" className="h-auto w-32 max-sm:hidden" height={62} src="/brand/zaklad-white.svg" width={369} />
        </a>
        <a
          className="inline-flex h-9 items-center rounded-full bg-white/15 px-3.5 text-sm font-semibold text-white"
          href="#/"
        >
          Soustředění a akce
        </a>
        <button
          aria-label={isDark ? "Přepnout na světlý režim" : "Přepnout na tmavý režim"}
          className="ml-auto inline-flex h-9 w-9 items-center justify-center rounded-full text-header-ink transition hover:bg-white/10 hover:text-white"
          onClick={toggle}
          type="button"
        >
          {isDark ? <Sun size={18} /> : <Moon size={18} />}
        </button>
        {session ? (
          <button
            className="inline-flex h-9 min-w-0 items-center gap-2 rounded-full border border-accent-soft/70 px-3.5 text-sm font-medium text-accent-soft transition hover:bg-white/10 hover:text-white"
            onClick={() => void signOut()}
            title="Odhlásit se"
            type="button"
          >
            <span className="max-w-32 truncate max-sm:hidden">{session.displayName || session.username}</span>
            <LogOut aria-label="Odhlásit se" className="shrink-0" size={16} />
          </button>
        ) : (
          <a
            className="inline-flex h-9 items-center gap-2 rounded-full border border-accent-soft/70 px-3.5 text-sm font-medium text-accent-soft transition hover:bg-white/10 hover:text-white"
            href="#/prihlaseni"
          >
            <LogIn size={16} />
            <span className="max-sm:hidden">Přihlásit</span>
          </a>
        )}
      </div>
    </header>
  );
}

function Title({ children, small }: { children: ReactNode; small: string }) {
  return (
    <div>
      <div className="flex items-center gap-3">
        <p className={eyebrow}>{small}</p>
        <span aria-hidden="true" className="brand-stripes w-20" />
      </div>
      <h1 className="mt-1 text-2xl font-black sm:text-3xl">{children}</h1>
    </div>
  );
}

function Back() {
  return (
    <a className="inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline" href="#/">
      <ChevronLeft size={17} />
      Všechny akce
    </a>
  );
}

function ErrorNote({ text }: { text: string }) {
  return <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${noticeTone.error}`}>{text}</p>;
}

// Above the list and a timetable, so that it is clear who should sign in.
function SignInCard() {
  return (
    <section className="mx-auto mb-5 flex max-w-3xl flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-accent bg-surface p-4 ring-1 ring-accent sm:p-5">
      <span className="bg-brand-gradient flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white">
        <LogIn size={20} />
      </span>
      <div className="min-w-0 flex-1 basis-56">
        <p className="font-semibold">Už jste přihlášení na soustředění, nebo máte účet TK Koškovi?</p>
        <p className="mt-0.5 text-sm text-ink-muted">Přihlaste se a uvidíte svoje přihlášky a v rozpisu svoje lekce.</p>
      </div>
      <a className={`${buttonPrimary} max-sm:w-full`} href="#/prihlaseni">
        <LogIn size={16} />
        Přihlásit se
      </a>
    </section>
  );
}

function SignIn() {
  return (
    <div className="mx-auto grid max-w-md grid-cols-1 gap-5">
      <Back />
      <Title small="TK Koškovi">Přihlášení</Title>
      <section className="rounded-xl border border-line bg-surface p-4 sm:p-5">
        <p className="mb-3 text-sm text-ink-muted">
          Jménem a heslem, které jste si zvolili v přihlášce na soustředění, nebo svým účtem TK Koškovi (stejný jako na
          sal.tkkoskovi.cz a v aplikaci). Uvidíte svoje přihlášky a lekce, členové klubu i svoje ceny.
        </p>
        <LoginForm
          forgotHref={`${web}/zapomenute-heslo`}
          onLogin={async (username, password) => {
            window.history.replaceState(null, "", "#/");

            const error = await signIn(username, password);

            if (error) {
              window.history.replaceState(null, "", "#/prihlaseni");
            }

            return error;
          }}
        />
      </section>
    </div>
  );
}

// --- The list ---

const hasTimetable = (item?: PlannedItem) => Boolean(item?.campId && item.link?.endsWith("/rozpis"));

function List() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [mine, setMine] = useState<Array<Payment & { token: string }>>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Soustředění a akce | TK Koškovi";

    async function load() {
      let own: string[] = [];
      // Those the person does not want to see here (on the web and in the app).
      let hidden: string[] = [];

      try {
        const found = await getJson<Overview>("/api/soustredeni/verejne");

        setOverview(found);
        own = (found.mine ?? []).map((item) => item.token);
        hidden = (found.hiddenMine ?? []).map((item) => item.token);
      } catch (reason) {
        setError(message(reason));
      }

      const today = new Date().toISOString().slice(0, 10);
      const found = await Promise.all(
        // The account's, and those sent from this browser.
        [...new Set([...own, ...savedTokens()])].filter((token) => !hidden.includes(token)).map((token) =>
          getJson<Payment>(`/api/soustredeni/platba/${encodeURIComponent(token)}`).then(
            (payment) => ({ ...payment, token }),
            () => null,
          ),
        ),
      );

      setMine(found.flatMap((item) => (item && item.camp.days.some((day) => day.date >= today) ? [item] : [])));
    }

    void load();
  }, []);

  return (
    <div className="mx-auto grid max-w-3xl grid-cols-1 gap-5">
      <Title small="TK Koškovi">Soustředění a akce</Title>
      {error ? <ErrorNote text={error} /> : null}

      {mine.length > 0 ? (
        <section className="grid gap-2.5">
          <h2 className="text-lg font-black">Moje přihlášky</h2>
          {mine.map((item) => (
            <Row
              href={`#/prihlaska/${item.token}`}
              key={item.token}
              note={
                item.registration.cancelledAt
                  ? "Zrušená"
                  : item.registration.paidAt
                    ? "Zaplaceno"
                    : item.registration.isAmountOpen
                      ? "Částka dohodou"
                      : item.payment
                        ? `K zaplacení ${formatCzk(item.payment.amount)}`
                        : "Přihlášeno"
              }
              text={formatCampRange(item.camp)}
              title={item.camp.title}
            />
          ))}
        </section>
      ) : null}

      {!overview ? (
        error ? null : <p className="text-sm text-ink-muted">Načítám…</p>
      ) : overview.planned.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface px-5 py-10 text-center">
          <Tent className="mx-auto text-ink-soft" size={28} />
          <p className="mt-3 font-semibold">Teď žádnou akci nechystáme.</p>
          <p className="mt-1 text-sm text-ink-muted">Až vypíšeme další soustředění, najdete ho tady.</p>
        </div>
      ) : (
        <section className="grid gap-2.5">
          {mine.length > 0 ? <h2 className="text-lg font-black">Plánované akce</h2> : null}
          {overview.planned.map((item, index) => {
            const camp = overview.camps.find((other) => other.id === item.campId);
            const isTimetable = hasTimetable(item);

            return (
              <Row
                href={isTimetable ? `#/rozpis/${item.campId}` : camp ? `#/akce/${camp.id}` : undefined}
                isWarning={item.isWarning}
                key={index}
                note={isTimetable ? "Podívej se na rozpis lekcí" : item.label}
                text={[
                  item.from === item.to
                    ? formatCampDay(item.from)
                    : `${formatCampDay(item.from)} – ${formatCampDay(item.to)}`,
                  camp ? campStyles.find((style) => style.value === camp.style)?.label : "",
                  camp?.place,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                title={item.title}
              />
            );
          })}
        </section>
      )}
    </div>
  );
}

function Row({
  href,
  isWarning = false,
  note,
  text,
  title,
}: {
  href?: string;
  isWarning?: boolean;
  note: string;
  text: string;
  title: string;
}) {
  const className = "flex items-center gap-3 rounded-xl border border-line bg-surface p-4";
  const content = (
    <>
      <span className="bg-brand-gradient flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white">
        <Tent size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        <span className="block text-sm text-ink-muted">{text}</span>
        <span className={`block text-sm font-semibold ${isWarning ? "text-busy-ink" : href ? "text-accent" : "text-ink-soft"}`}>
          {note}
        </span>
      </span>
      {href ? <ChevronRight className="shrink-0 text-ink-soft" size={18} /> : null}
    </>
  );

  return href ? (
    <a className={`${className} transition hover:border-accent`} href={href}>
      {content}
    </a>
  ) : (
    <div className={className}>{content}</div>
  );
}

// --- A camp and the registration for it ---

function CampDetail({ id, session }: { id: string; session: Session }) {
  const [camp, setCamp] = useState<ListedCamp | null>(null);
  const [isTimetable, setIsTimetable] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(
    () =>
      getJson<Overview>("/api/soustredeni/verejne").then(
        (overview) => {
          const found = overview.camps.find((item) => item.id === id);

          setIsTimetable(hasTimetable(overview.planned.find((item) => item.campId === id)));

          if (found) {
            document.title = `${found.title} | TK Koškovi`;
            // The web may be an older one for a while.
            setCamp({
              ...found,
              cancelFees: found.cancelFees ?? [],
              maxLessons: found.maxLessons ?? 0,
              sections: found.sections ?? [],
              trainers: found.trainers.map((trainer) => ({ ...trainer, currency: trainer.currency ?? "CZK" })),
            });
          } else {
            setError("Tahle akce už není vypsaná.");
          }
        },
        (reason) => setError(message(reason)),
      ),
    [id],
  );

  useEffect(() => {
    void load();
  }, [load]);

  // The signed-in person's details, before the form shows.
  const [profile, setProfile] = useState<CampPerson | null>(null);

  useEffect(() => {
    const empty = { club: "", email: "", firstName: "", lastName: "", partnerName: "" };

    getJson<{ profile: Partial<Record<keyof CampPerson, string>> }>("/api/account/profile").then(
      (data) =>
        setProfile({
          ...empty,
          email: data.profile.email ?? "",
          firstName: data.profile.firstName ?? "",
          lastName: data.profile.lastName ?? "",
          partnerName: data.profile.partnerName ?? "",
        }),
      // Nobody is signed in.
      () => setProfile(empty),
    );
  }, []);

  return (
    <div className="mx-auto grid max-w-5xl grid-cols-1 gap-5">
      <Back />
      {error ? <ErrorNote text={error} /> : null}
      {camp && profile ? (
        <>
          <div>
            <Title small={camp.isActive ? "Přihláška na soustředění" : "Soustředění"}>{camp.title}</Title>
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold text-ink-muted">
              <Fact icon={<CalendarDays size={16} />}>{formatCampRange(camp)}</Fact>
              {camp.place ? <Fact icon={<MapPin size={16} />}>{camp.place}</Fact> : null}
              <Fact icon={<Music size={16} />}>{campStyles.find((style) => style.value === camp.style)?.label}</Fact>
            </p>
          </div>
          {isTimetable ? (
            <a
              className="flex items-center gap-3 rounded-xl border border-line bg-surface p-4 font-semibold transition hover:border-accent"
              href={`#/rozpis/${id}`}
            >
              <CalendarClock className="shrink-0 text-accent" size={20} />
              <span className="flex-1">Rozpis lekcí</span>
              <ChevronRight className="shrink-0 text-ink-soft" size={18} />
            </a>
          ) : null}
          {camp.isActive ? null : (
            <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${noticeTone.warning}`}>
              {camp.isOpen ? "Přihlášky už skončily." : "Přihlášky teď nejsou spuštěné, podívejte se sem později."}
            </p>
          )}
          {camp.isActive && (camp.isExternal || !session) ? (
            <ExternalNotice hasExternalPrices={camp.isExternal} isSignedIn={session !== null} signIn={signIn} />
          ) : null}
          <CampForm
            apiBase={web}
            camp={camp}
            freePlaces={camp.freePlaces}
            isClosed={!camp.isActive}
            isSignedIn={session !== null}
            onFull={() => void load()}
            onSent={(token) => {
              saveToken(token);
              window.location.hash = `#/prihlaska/${token}`;

              // Signed in with the login from the form.
              if (!session && camp.takesLogin) {
                window.location.reload();
              }
            }}
            profile={{ ...profile, club: session?.clubMember ? "TK Koškovi" : "" }}
          />
        </>
      ) : error ? null : (
        <p className="text-sm text-ink-muted">Načítám…</p>
      )}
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

// --- The published timetable ---

function Timetable({ id }: { id: string }) {
  const [found, setFound] = useState<SeenTimetable | null>(null);
  // Their lessons have the name in the timetable also before the camp starts.
  const [tokens] = useState(savedTokens);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Rozpis soustředění | TK Koškovi";

    // Also the changes made while the page was away.
    const load = () => {
      if (document.visibilityState === "visible") {
        getJson<SeenTimetable>(`/api/soustredeni/${encodeURIComponent(id)}/program?prihlasky=${tokens.join(",")}`).then(
          (data) => {
            setFound(data);
            setError("");
          },
          (reason) => setError(message(reason)),
        );
      }
    };

    load();
    document.addEventListener("visibilitychange", load);

    return () => document.removeEventListener("visibilitychange", load);
  }, [id, tokens]);

  return (
    <div className="mx-auto grid max-w-3xl grid-cols-1 gap-5">
      <Back />
      {error ? <ErrorNote text={error} /> : null}
      {found ? (
        <CampTimetableContent
          timetable={found}
          today={new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Prague" }).format(new Date())}
        />
      ) : error ? null : (
        <p className="text-sm text-ink-muted">Načítám…</p>
      )}
    </div>
  );
}

// --- A sent registration ---

function Registration({ token }: { token: string }) {
  const [found, setFound] = useState<Payment | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(
    () =>
      getJson<Payment>(`/api/soustredeni/platba/${encodeURIComponent(token)}`).then(setFound, (reason) =>
        setError(message(reason)),
      ),
    [token],
  );

  useEffect(() => {
    document.title = "Moje přihláška | TK Koškovi";
    void load();
  }, [load]);

  return (
    <div className="mx-auto grid max-w-3xl grid-cols-1 gap-5">
      <Back />
      {error ? <ErrorNote text={error} /> : null}
      {found ? (
        <>
          <div>
            <Title small={found.camp.title}>
              {found.registration.cancelledAt ? "Přihláška je zrušená" : "Přihláška je odeslaná"}
            </Title>
            <p className="mt-1 text-sm text-ink-muted">{formatCampRange(found.camp)}</p>
          </div>
          <CampPaymentContent
            apiBase={web}
            camp={found.camp}
            cancellation={found.cancellation}
            hint="Stránku si uložte nebo vyfoťte. V tomhle prohlížeči ji najdete i na hlavní stránce v Moje přihlášky."
            lessonPlan={found.lessonPlan}
            onCancelled={() => void load()}
            payment={found.payment}
            registration={found.registration}
            temporaryUntil={found.temporaryUntil}
            token={token}
          />
        </>
      ) : error ? null : (
        <p className="text-sm text-ink-muted">Načítám…</p>
      )}
    </div>
  );
}

createRoot(document.getElementById("app")!).render(<App />);
