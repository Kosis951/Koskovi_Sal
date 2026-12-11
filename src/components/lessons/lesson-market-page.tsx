"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { LoginForm } from "@/components/dashboard/login-form";
import { LessonsSubnav } from "@/components/lessons/lessons-subnav";
import { AppHeader, type HeaderSession } from "@/components/ui/app-header";
import { buttonPrimary, buttonSecondary, card, mutedText, noticeTone, pageContainer, sectionTitle } from "@/components/ui/styles";
import { loginAdmin, logoutAdmin } from "@/lib/admin-auth-client";
import { marketApi, type MarketBoard, type MarketKind, type MarketLesson, type MarketOffer } from "@/lib/lesson-market";
import { can } from "@/lib/permissions";

const field = "w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink";
const dateFormat = new Intl.DateTimeFormat("cs-CZ", { dateStyle: "long", timeZone: "UTC" });
const priceFormat = new Intl.NumberFormat("cs-CZ", { style: "currency", currency: "CZK", maximumFractionDigits: 0 });

function slot(lesson: MarketLesson) {
  return `${dateFormat.format(new Date(`${lesson.date}T12:00:00Z`))} · ${lesson.start}–${lesson.end}`;
}

async function mutate(body: Record<string, unknown>) {
  const response = await fetch(marketApi, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const result = await response.json() as { message?: string; enabled?: boolean };
  if (!response.ok) throw new Error(result.message ?? "Změnu se nepodařilo uložit.");
  return result;
}

function message(error: unknown) {
  return error instanceof Error ? error.message : "Něco se nepovedlo. Zkus to znovu.";
}

async function loadBoard(signal?: AbortSignal) {
  const response = await fetch(marketApi, { cache: "no-store", signal });
  if (!response.ok) throw new Error("Nabídky se nepodařilo načíst.");
  return await response.json() as MarketBoard;
}

export function LessonMarketPage({ session }: { session: HeaderSession }) {
  const router = useRouter();
  const allowed = Boolean(session?.username && can.seeLessons(session));
  const [board, setBoard] = useState<MarketBoard | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    void loadBoard(controller.signal).then((value) => {
      if (!controller.signal.aborted) setBoard(value);
    }).catch((cause) => {
      if (!controller.signal.aborted) setError(message(cause));
    });
    return () => controller.abort();
  }, [allowed]);

  async function change(body: Record<string, unknown>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { message: confirmation } = await mutate(body);
      setNotice(confirmation ?? "");
      setBoard(await loadBoard());
      return true;
    } catch (cause) {
      setError(message(cause));
      await loadBoard().then(setBoard).catch(() => undefined);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function signIn(username: string, password: string, remember: boolean) {
    try {
      await loginAdmin(username, password, remember);
      router.refresh();
      return null;
    } catch (cause) {
      return message(cause);
    }
  }

  async function retry() {
    setError("");
    try {
      setBoard(await loadBoard());
    } catch (cause) {
      setError(message(cause));
    }
  }

  const names = new Map(board?.trainers.map(({ trainer, name }) => [trainer, name]));
  const mine = board?.offers.filter((offer) => offer.mine || offer.requestedByMe) ?? [];
  const available = board?.offers.filter((offer) => !offer.mine && !offer.reserved) ?? [];
  return (
    <div className="min-h-screen bg-page text-ink">
      <AppHeader activeTab="lessons" session={session} onLogout={async () => { await logoutAdmin(); setBoard(null); router.refresh(); }} />
      <main className={`${pageContainer} py-5 lg:py-8`}>
        <div className="mx-auto grid max-w-3xl gap-5">
          <LessonsSubnav active="market" session={session} />
          <h1 className="text-2xl font-black sm:text-3xl">Burza lekcí</h1>
          {error && <p role="alert" className={`rounded-lg border p-3 ${noticeTone.error}`}>{error}</p>}
          {notice && <p role="status" className={`rounded-lg border p-3 ${noticeTone.success}`}>{notice}</p>}
          {!session?.username ? (
            <section className={`${card} grid gap-3 p-4`}>
              <p>Přihlas se a můžeš nabídnout nebo převzít lekci.</p>
              <LoginForm onLogin={signIn} />
            </section>
          ) : !allowed ? <p>Tento účet nemá přístup k burze lekcí.</p> : board ? (
            <>
              <PublishCard lessons={board.myLessons} names={names} busy={busy} change={change} />
              {mine.length > 0 && (
                <section className="grid gap-3">
                  <h2 className={sectionTitle}>Moje nabídky a žádosti</h2>
                  {mine.map((offer) => <OfferCard key={offer.id} offer={offer} name={names.get(offer.lesson.trainer)} busy={busy} change={change} lessons={[]} />)}
                </section>
              )}
              <section className="grid gap-3">
                <h2 className={sectionTitle}>Dostupné lekce</h2>
                {!available.length && <p className={mutedText}>Momentálně tu nejsou žádné dostupné nabídky.</p>}
                {available.map((offer) => <OfferCard key={offer.id} offer={offer} name={names.get(offer.lesson.trainer)} busy={busy} change={change} lessons={board.myLessons.filter((lesson) => lesson.trainer === offer.lesson.trainer)} />)}
              </section>
              {board.trainers.length > 0 && (
                <section className={`${card} grid gap-3 p-4`}>
                  <h2 className={sectionTitle}>Upozornění na nové nabídky</h2>
                  <p className={mutedText}>Vyber trenéry, jejichž nabídky chceš sledovat. Výběr se uloží k tvému účtu.</p>
                  {board.trainers.map((trainer) => (
                    <label className="flex items-center gap-3 text-sm" key={trainer.trainer}>
                      <input type="checkbox" checked={trainer.following} disabled={busy}
                        onChange={(event) => void change({ action: "follow", trainer: trainer.trainer, enabled: event.currentTarget.checked })} />
                      {trainer.name}
                    </label>
                  ))}
                  <BrowserNotifications username={session.username} />
                </section>
              )}
            </>
          ) : error ? (
            <button type="button" className={buttonSecondary} onClick={retry}>Zkusit znovu</button>
          ) : <p role="status" className={mutedText}>Načítám nabídky…</p>}
        </div>
      </main>
    </div>
  );
}

type Change = (body: Record<string, unknown>) => Promise<boolean>;

function PublishCard({ lessons, names, busy, change }: {
  lessons: MarketLesson[]; names: Map<string, string>; busy: boolean; change: Change;
}) {
  const [lessonId, setLessonId] = useState("");
  const [kind, setKind] = useState<MarketKind>("swap");
  const [price, setPrice] = useState("");
  const hasSelection = lessons.some((lesson) => lesson.id === lessonId);

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (await change({ action: "publish", lessonId, kind, price: kind === "transfer" && price ? Number(price) : null })) {
      setLessonId("");
      setPrice("");
    }
  }

  return (
    <section className={`${card} grid gap-3 p-4`}>
      <h2 className={sectionTitle}>Nabídnout lekci</h2>
      {lessons.length === 0 ? <p className={mutedText}>Do burzy můžeš vložit vlastní budoucí potvrzenou lekci.</p> : (
        <form className="grid gap-3" onSubmit={(event) => void publish(event)}>
          <label className="grid gap-1 text-sm font-semibold">Moje lekce
            <select className={field} value={hasSelection ? lessonId : ""} onChange={(event) => setLessonId(event.target.value)} required>
              <option value="">Vyber termín</option>
              {lessons.map((lesson) => <option key={lesson.id} value={lesson.id}>{names.get(lesson.trainer)} · {slot(lesson)}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold">Druh nabídky
            <select className={field} value={kind} onChange={(event) => setKind(event.target.value as MarketKind)}>
              <option value="swap">Vyměnit za jiný termín</option>
              <option value="transfer">Přenechat nebo prodat</option>
            </select>
          </label>
          {kind === "transfer" && (
            <label className="grid gap-1 text-sm font-semibold">Cena v Kč (volitelné)
              <input className={field} type="number" step={1} min={1} inputMode="numeric" value={price} onChange={(event) => setPrice(event.target.value)} />
              <span className={`font-normal ${mutedText}`}>Platbu si domluv se zájemcem mimo aplikaci.</span>
            </label>
          )}
          <button type="submit" className={`${buttonPrimary} justify-self-start`} disabled={busy || !hasSelection}>Zveřejnit nabídku</button>
        </form>
      )}
    </section>
  );
}

function OfferCard({ offer, name, lessons, busy, change }: {
  offer: MarketOffer; name?: string; lessons: MarketLesson[]; busy: boolean; change: Change;
}) {
  const [lessonId, setLessonId] = useState("");
  const [partner, setPartner] = useState("");
  const [ask, setAsk] = useState(false);
  const actions = (action: string) => void change({ action, id: offer.id, requestId: offer.requestId });
  const swap = offer.kind === "swap";
  const typeLabel = swap ? "K výměně" : offer.price ? priceFormat.format(offer.price) : "K převzetí";

  return (
    <article className={`${card} grid gap-3 p-4`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-bold">{name ?? offer.lesson.trainer}</h3>
        <span className="text-sm font-semibold text-accent">{typeLabel}</span>
      </div>
      <p className={mutedText}>{slot(offer.lesson)}</p>
      {offer.mine ? (
        <>
          {offer.counterpart && (
            <div className="grid gap-2 rounded-lg bg-subtle p-3">
              <p>{offer.counterpart.name}{offer.counterpart.lesson ? ` nabízí ${slot(offer.counterpart.lesson)}` : " žádá o převzetí."}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} className={buttonPrimary} onClick={() => actions("accept")}>Potvrdit {swap ? "výměnu" : "převzetí"}</button>
                <button type="button" disabled={busy} className={buttonSecondary} onClick={() => actions("decline")}>Odmítnout</button>
              </div>
            </div>
          )}
          <button type="button" disabled={busy} className={`${buttonSecondary} justify-self-start`} onClick={() => actions("withdraw")}>Stáhnout nabídku</button>
        </>
      ) : offer.requestedByMe ? (
        <>
          <p className={mutedText}>Čeká na potvrzení majitele.</p>
          <button type="button" disabled={busy} className={`${buttonSecondary} justify-self-start`} onClick={() => actions("cancel")}>Zrušit žádost</button>
        </>
      ) : swap && !lessons.length ? <p className={mutedText}>K výměně potřebuješ potvrzenou lekci u stejného trenéra.</p> : !ask ? (
        <button type="button" className={`${buttonSecondary} justify-self-start`} disabled={busy} onClick={() => setAsk(true)}>{swap ? "Navrhnout výměnu" : "Požádat o převzetí"}</button>
      ) : (
        <form className="grid gap-3" onSubmit={(event) => {
          event.preventDefault();
          void change({ action: "request", id: offer.id, lessonId: swap ? lessonId : null, partner: swap ? null : partner })
            .then((ok) => { if (ok) setAsk(false); });
        }}>
          {swap ? <label className="grid gap-1 text-sm font-semibold">Můj termín na výměnu
            <select className={field} required value={lessonId} onChange={(event) => setLessonId(event.target.value)}>
              <option value="">Vyber termín</option>
              {lessons.map((lesson) => <option key={lesson.id} value={lesson.id}>{slot(lesson)}</option>)}
            </select>
          </label> : <label className="grid gap-1 text-sm font-semibold">Jméno partnera (volitelné)
            <input className={field} value={partner} maxLength={60} onChange={(event) => setPartner(event.target.value)} />
          </label>}
          <div className="flex flex-wrap gap-2">
            <button className={buttonPrimary} disabled={busy} type="submit">Odeslat žádost</button>
            <button className={buttonSecondary} type="button" onClick={() => setAsk(false)}>Zpět</button>
          </div>
        </form>
      )}
    </article>
  );
}

function BrowserNotifications({ username }: { username: string }) {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    if ("serviceWorker" in navigator && "PushManager" in window) {
      void navigator.serviceWorker.getRegistration()
        .then((registration) => registration?.pushManager.getSubscription())
        .then((subscription) => subscription ? mutate({ action: "browserStatus", subscription }) : null)
        .then((result) => { if (active) setEnabled(result?.enabled === true); })
        .catch(() => undefined);
    }
    return () => { active = false; };
  }, [username]);

  async function toggle() {
    setBusy(true);
    setError("");
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        throw new Error("Tento prohlížeč oznámení nepodporuje. Výběr trenérů můžeš použít v mobilní aplikaci.");
      }
      if (!enabled && await Notification.requestPermission() !== "granted") {
        throw new Error("Oznámení jsou v prohlížeči vypnutá.");
      }
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration) throw new Error("Oznámení se ještě připravují. Obnov stránku a zkus to znovu.");
      let subscription = await registration.pushManager.getSubscription();
      if (enabled && !subscription) { setEnabled(false); return; }
      if (!subscription) {
        const { publicKey } = await fetch("/api/push").then((response) => response.json()) as { publicKey: string | null };
        if (!publicKey) throw new Error("Upozornění nejsou na serveru zapnutá.");
        const key = Uint8Array.from(atob(publicKey.replace(/-/g, "+").replace(/_/g, "/")), (character) => character.charCodeAt(0));
        subscription = await registration.pushManager.subscribe({ applicationServerKey: key, userVisibleOnly: true });
      }
      const result = await mutate({ action: enabled ? "browserDisable" : "browserEnable", subscription });
      setEnabled(result.enabled === true);
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button className={`${buttonSecondary} justify-self-start`} type="button" disabled={busy} onClick={() => void toggle()}>
      {enabled ? "Vypnout upozornění v tomto prohlížeči" : "Zapnout upozornění v tomto prohlížeči"}
    </button>
    {error && <p className={mutedText} role="status">{error}</p>}
  </>;
}
