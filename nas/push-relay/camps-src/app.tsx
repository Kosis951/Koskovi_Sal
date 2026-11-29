// soustredeni.tkkoskovi.cz (served by the relay on the NAS): what the club
// plans, and the registration for a camp – mainly for people outside the club.
// Everything is read from the web and sent to it; nothing is kept here. Built
// by scripts/build-app-site.mts. Addresses: #/ (the list), #/akce/<id>,
// #/prihlaska/<token> (after #, so the secret token stays in the browser).
import { CalendarDays, ChevronLeft, ChevronRight, MapPin, Moon, Music, Sun, Tent } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { CampForm } from "@/components/camps/camp-form";
import { CampPaymentContent } from "@/components/camps/camp-payment-content";
import { eyebrow, noticeTone, pageContainer } from "@/components/ui/styles";
import type { PlannedItem } from "@/lib/announcements";
import type { CampPayment } from "@/lib/camp-payment";
import {
  campStyles,
  formatCampDay,
  formatCampRange,
  formatCzk,
  type CampCancellation,
  type CampRegistration,
  type FreePlaces,
  type PublicCamp,
} from "@/lib/camps";

const web = document.documentElement.dataset.web || "https://sal.tkkoskovi.cz";
const tokensKey = "koskovi-prihlasky";

type ListedCamp = PublicCamp & { freePlaces: FreePlaces; isActive: boolean };
type Overview = { camps: ListedCamp[]; planned: PlannedItem[] };
type Payment = { camp: PublicCamp; cancellation: CampCancellation | null; payment: CampPayment | null; registration: CampRegistration };

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${web}${path}`, { cache: "no-store" });
  const data = (await response.json().catch(() => ({}))) as T & { message?: string };

  if (!response.ok) {
    throw new Error(data.message ?? "Nepodařilo se načíst údaje, zkuste to za chvíli.");
  }

  return data;
}

const message = (error: unknown) =>
  error instanceof TypeError || !(error instanceof Error) ? "Nepodařilo se spojit se serverem, zkuste to za chvíli." : error.message;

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

  return (
    <div className="flex min-h-screen flex-col bg-page text-ink">
      <Header />
      <main className={`${pageContainer} flex-1 py-5 lg:py-8`}>
        {section === "akce" && id ? <CampDetail id={id} key={id} /> : null}
        {section === "prihlaska" && id ? <Registration key={id} token={id} /> : null}
        {(section === "akce" || section === "prihlaska") && id ? null : <List />}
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

function Header() {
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

// --- The list ---

function List() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [mine, setMine] = useState<Array<Payment & { token: string }>>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Soustředění a akce | TK Koškovi";
    getJson<Overview>("/api/soustredeni/verejne").then(setOverview, (reason) => setError(message(reason)));

    const today = new Date().toISOString().slice(0, 10);

    void Promise.all(
      savedTokens().map((token) =>
        getJson<Payment>(`/api/soustredeni/platba/${encodeURIComponent(token)}`).then(
          (payment) => ({ ...payment, token }),
          () => null,
        ),
      ),
    ).then((found) =>
      setMine(
        found.flatMap((item) =>
          item && item.camp.days.some((day) => day.date >= today) ? [item] : [],
        ),
      ),
    );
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

            return (
              <Row
                href={camp ? `#/akce/${camp.id}` : undefined}
                isWarning={item.isWarning}
                key={index}
                note={item.label}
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

function CampDetail({ id }: { id: string }) {
  const [camp, setCamp] = useState<ListedCamp | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(
    () =>
      getJson<Overview>("/api/soustredeni/verejne").then(
        (overview) => {
          const found = overview.camps.find((item) => item.id === id);

          if (found) {
            document.title = `${found.title} | TK Koškovi`;
            // The web may be an older one for a while.
            setCamp({ ...found, cancelFees: found.cancelFees ?? [] });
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

  return (
    <div className="mx-auto grid max-w-5xl grid-cols-1 gap-5">
      <Back />
      {error ? <ErrorNote text={error} /> : null}
      {camp ? (
        <>
          <div>
            <Title small={camp.isActive ? "Přihláška na soustředění" : "Soustředění"}>{camp.title}</Title>
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold text-ink-muted">
              <Fact icon={<CalendarDays size={16} />}>{formatCampRange(camp)}</Fact>
              {camp.place ? <Fact icon={<MapPin size={16} />}>{camp.place}</Fact> : null}
              <Fact icon={<Music size={16} />}>{campStyles.find((style) => style.value === camp.style)?.label}</Fact>
            </p>
          </div>
          {camp.isActive ? null : (
            <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${noticeTone.warning}`}>
              {camp.isOpen ? "Přihlášky už skončily." : "Přihlášky teď nejsou spuštěné, podívejte se sem později."}
            </p>
          )}
          <CampForm
            apiBase={web}
            camp={camp}
            freePlaces={camp.freePlaces}
            isClosed={!camp.isActive}
            onFull={() => void load()}
            onSent={(token) => {
              saveToken(token);
              window.location.hash = `#/prihlaska/${token}`;
            }}
            profile={{ club: "", email: "", firstName: "", lastName: "", partnerName: "" }}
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
            onCancelled={() => void load()}
            payment={found.payment}
            registration={found.registration}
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
