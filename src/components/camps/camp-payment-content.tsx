"use client";

import { CircleCheck, Copy } from "lucide-react";
import { useState } from "react";
import { noticeTone } from "@/components/ui/styles";
import type { CampPayment } from "@/lib/camp-payment";
import { formatCampDay, formatCzk, type CampRegistration, type PublicCamp } from "@/lib/camps";

// A sent registration: what to pay and how (QR code), what it holds.
export function CampPaymentContent({
  camp,
  hint,
  payment,
  registration,
}: {
  camp: PublicCamp;
  // How to find this page again.
  hint: string;
  payment: CampPayment | null;
  registration: CampRegistration;
}) {
  const lessonsAmount = registration.lessons.reduce((sum, lesson) => sum + lesson.count * lesson.price, 0);

  return (
    <>
      {registration.paidAt ? (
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
            <h2 className="text-lg font-black">Zaplať QR kódem</h2>
            <p className="mt-1 text-sm text-ink-muted">Naskenuj ho v aplikaci své banky, nebo zadej platbu ručně:</p>
            <dl className="mt-3 grid gap-2 text-sm">
              <PayRow label="Částka" strong value={formatCzk(payment.amount)} />
              <PayRow copy label="Číslo účtu" value={payment.account} />
              <PayRow copy label="Variabilní symbol" value={payment.variableSymbol} />
            </dl>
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
              value={`${lesson.count} × ${formatCzk(lesson.price)}`}
            />
          ))}
          {lessonsAmount > 0 ? <PayRow label="Lekce celkem (na místě)" value={formatCzk(lessonsAmount)} /> : null}
        </dl>
        <p className="mt-3 text-xs text-ink-soft">Potřebuješ něco změnit? Ozvi se organizátorovi.</p>
      </section>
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
