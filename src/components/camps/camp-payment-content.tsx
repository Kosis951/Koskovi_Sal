"use client";

import { CircleCheck, Copy, Smartphone } from "lucide-react";
import { useState } from "react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { buttonDanger, noticeTone } from "@/components/ui/styles";
import { appSiteUrl } from "@/lib/app-site";
import type { OwnPlanLesson } from "@/lib/camp-plan";
import type { CampPayment } from "@/lib/camp-payment";
import {
  arrivalText,
  formatCampDay,
  formatCzk,
  formatPrice,
  lessonsTotal,
  type CampCancellation,
  type CampRegistration,
  type PublicCamp,
} from "@/lib/camps";

// A sent registration: what to pay and how (QR code), what it holds.
export function CampPaymentContent({
  apiBase = "",
  camp,
  cancellation,
  hint,
  lessonPlan,
  onCancelled,
  payment,
  registration,
  temporaryUntil,
  token,
}: {
  // The web's address, when the page is elsewhere.
  apiBase?: string;
  camp: PublicCamp;
  // What cancelling it costs today; null: it cannot be cancelled.
  cancellation: CampCancellation | null;
  // Load it again.
  onCancelled: () => void;
  // How to find this page again.
  hint: string;
  // When the person has their lessons; empty until it is published.
  lessonPlan?: OwnPlanLesson[];
  payment: CampPayment | null;
  registration: CampRegistration;
  // The account chosen in the registration: its last day.
  temporaryUntil?: string | null;
  token: string;
}) {
  const [isCancelling, setIsCancelling] = useState(false);
  const [error, setError] = useState("");
  const lessonsText = lessonsTotal(registration.lessons, camp.eurRate);

  async function cancel() {
    try {
      const response = await fetch(`${apiBase}/api/soustredeni/platba/${token}/zrusit`, {
        body: JSON.stringify({ fee: cancellation?.fee }),
        credentials: apiBase ? "include" : "same-origin",
        headers: { "Content-Type": "application/json" },
        method: "POST",
      });
      const data = (await response.json().catch(() => ({}))) as { message?: string };

      setError(response.ok ? "" : data.message ?? "Přihlášku se nepodařilo zrušit.");
      onCancelled();
    } catch {
      setError("Nepodařilo se spojit se serverem.");
    }

    setIsCancelling(false);
  }

  return (
    <>
      {registration.cancelledAt ? (
        <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${noticeTone.warning}`}>
          {registration.cancelFee > 0
            ? registration.paidAt
              ? `Přihláška je zrušená. Storno ${registration.cancelPercent} % je ${formatCzk(registration.cancelFee)}, organizátor ti vrátí ${formatCzk(registration.amount - registration.cancelFee)}.`
              : `Přihláška je zrušená, storno ${registration.cancelPercent} % je ${formatCzk(registration.cancelFee)}.`
            : registration.paidAt
              ? `Přihláška je zrušená, organizátor ti vrátí ${formatCzk(registration.amount)}.`
              : registration.isAmountOpen && registration.cancelPercent
                ? `Přihláška je zrušená, storno je ${registration.cancelPercent} %. Částku s tebou domluví organizátor.`
                : "Přihláška je zrušená, nic neplatíš."}
        </p>
      ) : null}
      {registration.cancelledAt && registration.paidAt ? null : registration.paidAt ? (
        <p className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold ${noticeTone.success}`}>
          <CircleCheck size={18} />
          Platbu máme, děkujeme. Těšíme se na tebe!
        </p>
      ) : payment ? (
        <section className="grid items-center gap-5 rounded-xl border border-line bg-surface p-5 sm:grid-cols-[auto_minmax(0,1fr)]">
          <div
            aria-label="QR kód k platbě"
            className="mx-auto w-56 overflow-hidden rounded-lg border border-line bg-white"
            // The server's own SVG.
            dangerouslySetInnerHTML={{ __html: payment.qrSvg }}
            role="img"
          />
          <div className="min-w-0">
            <h2 className="text-lg font-black">{registration.cancelledAt ? "Zaplať storno QR kódem" : "Zaplať QR kódem"}</h2>
            <p className="mt-1 text-sm text-ink-muted">Naskenuj ho v aplikaci své banky, nebo zadej platbu ručně:</p>
            <dl className="mt-3 grid gap-2 text-sm">
              <PayRow label="Částka" strong value={formatCzk(payment.amount)} />
              <PayRow copy label="Číslo účtu" value={payment.account} />
              <PayRow copy label="Variabilní symbol" value={payment.variableSymbol} />
              <PayRow copy label="Zpráva pro příjemce" value={payment.message} />
              {payment.payBy ? <PayRow label="Zaplať do" value={formatCampDay(payment.payBy)} /> : null}
            </dl>
            {payment.payNote ? <p className="mt-2 text-sm text-ink-muted">{payment.payNote}</p> : null}
            <p className="mt-3 text-xs text-ink-soft">{hint}</p>
          </div>
        </section>
      ) : registration.cancelledAt ? null : registration.isAmountOpen ? (
        <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${noticeTone.warning}`}>
          Přijedeš s vlastním ubytováním. Částku s tebou domluví organizátor, QR kód k platbě se pak objeví tady.
          Stránku si ulož, najdeš ji jen na téhle adrese.
        </p>
      ) : (
        <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${noticeTone.success}`}>
          Za soustředění se předem nic neplatí.
        </p>
      )}

      {temporaryUntil && !registration.cancelledAt ? (
        <section className="flex items-start gap-3 rounded-xl border border-accent bg-surface p-5 ring-1 ring-accent">
          <Smartphone className="mt-0.5 shrink-0 text-accent" size={22} />
          <div className="min-w-0">
            <h2 className="font-semibold">Rozpis a svoje lekce uvidíš v aplikaci</h2>
            <p className="mt-1 text-sm text-ink-muted">
              Přihlas se jménem <strong className="text-ink">{registration.username}</strong> a heslem z přihlášky. Po
              skončení soustředění ({formatCampDay(temporaryUntil)}) se účet sám smaže.
            </p>
            <a className="mt-2 inline-block text-sm font-semibold text-accent hover:underline" href={appSiteUrl}>
              Stáhnout aplikaci
            </a>
          </div>
        </section>
      ) : null}

      {lessonPlan && lessonPlan.length > 0 ? (
        <section className="rounded-xl border border-line bg-surface p-5">
          <h2 className="text-lg font-black">Tvoje lekce</h2>
          <div className="mt-3 grid gap-4 text-sm">
            {[...new Set(lessonPlan.map((lesson) => lesson.date))].map((date) => (
              <div key={date}>
                <h3 className="font-semibold capitalize text-ink-muted">{formatCampDay(date)}</h3>
                <dl className="mt-1 grid gap-1">
                  {lessonPlan
                    .filter((lesson) => lesson.date === date)
                    .map((lesson) => (
                      <PayRow key={`${lesson.start}${lesson.trainer}`} label={`${lesson.start}–${lesson.end}`} value={lesson.trainer} />
                    ))}
                </dl>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-ink-soft">Časy se můžou ještě změnit, před soustředěním se sem podívej znovu.</p>
        </section>
      ) : null}

      <section className="rounded-xl border border-line bg-surface p-5">
        <h2 className="text-lg font-black">Tvoje přihláška</h2>
        <dl className="mt-3 grid gap-2 text-sm">
          <PayRow
            label="Kdo"
            value={
              registration.isCouple
                ? `${registration.firstName} ${registration.lastName} a ${registration.partnerName}`
                : `${registration.firstName} ${registration.lastName}`
            }
          />
          <PayRow label="Dny" value={registration.days.map((date) => formatCampDay(date)).join(", ")} />
          {arrivalText(registration) ? <PayRow label="Příjezd a odjezd" value={arrivalText(registration)} /> : null}
          {camp.places > 0 || registration.accommodation === "own" ? (
            <PayRow label="Ubytování" value={registration.accommodation === "own" ? "vlastní" : "v ceně"} />
          ) : null}
          {camp.meals.length > 0 ? (
            <PayRow label="Jídlo" value={registration.meals.map((meal) => meal.name).join(", ") || "bez jídla"} />
          ) : null}
          {registration.lessons.map((lesson) => (
            <PayRow
              key={lesson.trainerId}
              label={`Lekce · ${lesson.name}`}
              value={`${lesson.count} × ${formatPrice(lesson.price, lesson.currency)}`}
            />
          ))}
          {lessonsText ? <PayRow label="Lekce celkem (na místě)" value={lessonsText} /> : null}
        </dl>
        <p className="mt-3 text-xs text-ink-soft">Potřebuješ něco změnit? Ozvi se organizátorovi.</p>
      </section>
      {error ? <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${noticeTone.error}`}>{error}</p> : null}
      {cancellation ? (
        <button className={`${buttonDanger} justify-self-start`} onClick={() => setIsCancelling(true)} type="button">
          Zrušit přihlášku
        </button>
      ) : null}
      <ConfirmDialog
        confirmLabel="Zrušit přihlášku"
        onCancel={() => setIsCancelling(false)}
        onConfirm={() => void cancel()}
        open={isCancelling}
        title="Zrušit přihlášku?"
      >
        {cancellation && cancellation.fee > 0
          ? `Storno je dnes ${cancellation.percent} %, tedy ${formatCzk(cancellation.fee)}.`
          : registration.isAmountOpen && cancellation && cancellation.percent > 0
            ? `Storno je dnes ${cancellation.percent} %, částku domluvíš s organizátorem.`
            : "Dnes je zrušení zdarma."}{" "}
        Obnovit ji pak může jen organizátor.
      </ConfirmDialog>
    </>
  );
}

function PayRow({ copy = false, label, strong = false, value }: { copy?: boolean; label: string; strong?: boolean; value: string }) {
  const [isCopied, setIsCopied] = useState(false);

  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-ink-muted">{label}</dt>
      <dd className={`flex items-center gap-1.5 text-right font-semibold ${strong ? "text-xl font-black" : ""}`}>
        <span className="[overflow-wrap:anywhere]">{value}</span>
        {copy ? (
          <button
            aria-label={`Kopírovat: ${label}`}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-muted transition hover:bg-subtle hover:text-ink"
            onClick={() => {
              void navigator.clipboard?.writeText(value).then(() => setIsCopied(true)).catch(() => undefined);
            }}
            type="button"
          >
            {isCopied ? <CircleCheck className="text-free-ink" size={16} /> : <Copy size={16} />}
          </button>
        ) : null}
      </dd>
    </div>
  );
}
