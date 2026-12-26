"use client";

import { BellRing, Copy, Download, ExternalLink, Pencil, Plus, Users } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAdminAccess } from "@/components/admin/admin-layout";
import { CampEditor, emptyCamp } from "@/components/admin/camp-editor";
import { CampPlanEditor } from "@/components/admin/camp-plan-editor";
import { RegistrationNameForm } from "@/components/admin/registration-name-form";
import { RegistrationPartnerForm } from "@/components/admin/registration-partner-form";
import { RegistrationStayForm } from "@/components/admin/registration-stay-form";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { buttonPrimary, buttonSecondary, chipClass, noticeTone } from "@/components/ui/styles";
import {
  arrivalText,
  audienceText,
  campHealthChoices,
  campStyles,
  formatPrice,
  lessonsTotal,
  dayProgram,
  formatCampDay,
  formatCampRange,
  formatCzk,
  plural,
  sortedDays,
  trainerLessons,
  type Camp,
  type CampRegistration,
  type FreePlaces,
} from "@/lib/camps";

type ListedCamp = Camp & { freePlaces: FreePlaces; paidCount: number; registrationCount: number };
type Notice = { ok: boolean; text: string } | null;

function todayKey() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" }).format(new Date());
}

// Správa → Soustředění: the camps, their settings and who is registered.
export function AdminCamps() {
  const [camps, setCamps] = useState<ListedCamp[] | null>(null);
  const [editing, setEditing] = useState<Camp | null>(null);
  const [openId, setOpenId] = useState("");
  const [notice, setNotice] = useState<Notice>(null);
  const [account, setAccount] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/soustredeni?vse=1", { cache: "no-store" });
      const data = (await response.json()) as {
        camps?: ListedCamp[];
        defaultAccount?: string;
        message?: string;
      };

      if (response.ok) {
        setCamps(data.camps ?? []);
        setAccount(data.defaultAccount ?? "");
      } else {
        setNotice({ ok: false, text: data.message ?? "Soustředění se nepodařilo načíst." });
      }
    } catch {
      setNotice({ ok: false, text: "Soustředění se nepodařilo načíst." });
    }
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => void load(), 0);

    return () => window.clearTimeout(timeout);
  }, [load]);

  if (editing) {
    return (
      <CampEditor
        defaultAccount={account}
        initial={editing}
        onClose={() => setEditing(null)}
        onSaved={(text) => {
          setEditing(null);
          setNotice({ ok: true, text });
          void load();
        }}
      />
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      {notice ? (
        <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${notice.ok ? noticeTone.success : noticeTone.error}`}>
          {notice.text}
        </p>
      ) : null}
      <div>
        <button
          className={buttonPrimary}
          onClick={() => setEditing(emptyCamp())}
          type="button"
        >
          <Plus size={16} />
          Nové soustředění
        </button>
      </div>
      {!camps ? (
        <p className="text-sm text-ink-muted">Načítám…</p>
      ) : camps.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line-strong px-4 py-8 text-center text-sm text-ink-muted">
          Zatím žádné soustředění.
        </p>
      ) : (
        camps.map((camp) => (
          <section className="rounded-xl border border-line bg-surface p-4 sm:p-5" key={camp.id}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-lg font-black">{camp.title}</h2>
                <p className="text-sm text-ink-muted">
                  {formatCampRange(camp)} · {campStyles.find((style) => style.value === camp.style)?.label}
                  {camp.place ? ` · ${camp.place}` : ""}
                </p>
                <p className="mt-1 text-sm font-semibold">
                  {camp.registrationCount} {plural(camp.registrationCount, "přihláška", "přihlášky", "přihlášek")}, zaplaceno{" "}
                  {camp.paidCount}
                  <FreeSummary camp={camp} />
                </p>
              </div>
              <span
                className={`rounded-full border px-3 py-1 text-xs font-semibold ${camp.isOpen ? noticeTone.success : noticeTone.info}`}
              >
                {camp.isOpen
                  ? `Spuštěné · ${audienceText(camp, todayKey())}`
                  : camp.isPlanned
                    ? `V plánovaných akcích · ${audienceText(camp, todayKey())}`
                    : "Přihlášky vypnuté"}
              </span>
            </div>
            <div className="mt-4 flex flex-wrap gap-2 max-sm:grid max-sm:grid-cols-2 max-sm:[&>*]:px-3">
              <button
                className={buttonSecondary}
                onClick={() => setOpenId((current) => (current === camp.id ? "" : camp.id))}
                type="button"
              >
                <Users size={15} />
                Přihlášky
              </button>
              <button className={buttonSecondary} onClick={() => setEditing(camp)} type="button">
                <Pencil size={15} />
                Upravit
              </button>
              <button
                className={buttonSecondary}
                onClick={() =>
                  setEditing({
                    ...camp,
                    // Its own dates and symbol.
                    days: [],
                    deadline: undefined,
                    id: "",
                    isOpen: false,
                    payBy: undefined,
                    publicFrom: undefined,
                    title: `${camp.title} (kopie)`,
                    trainers: camp.trainers.map((trainer) => ({ ...trainer, days: [] })),
                    vsPrefix: "",
                  })
                }
                type="button"
              >
                <Copy size={15} />
                Kopírovat
              </button>
              <Link className={buttonSecondary} href={`/soustredeni/${camp.id}`}>
                <ExternalLink size={15} />
                Zobrazit
              </Link>
            </div>
            {openId === camp.id ? <CampRegistrations camp={camp} onChange={() => void load()} /> : null}
          </section>
        ))
      )}
      <form
        className="flex flex-wrap items-end gap-3 rounded-xl border border-line bg-surface p-4"
        onSubmit={async (event) => {
          event.preventDefault();

          const response = await fetch("/api/soustredeni/nastaveni", {
            body: JSON.stringify({ account }),
            headers: { "Content-Type": "application/json" },
            method: "PUT",
          });
          const data = (await response.json().catch(() => ({}))) as { message?: string };

          setNotice({ ok: response.ok, text: data.message ?? "Uložení se nepodařilo." });
        }}
      >
        <label className="field-label min-w-56 flex-1">
          Společné číslo účtu
          <input
            className="field-input mt-1"
            maxLength={40}
            onChange={(event) => setAccount(event.target.value)}
            placeholder="123456789/0100"
            value={account}
          />
        </label>
        <button className={buttonSecondary} type="submit">
          Uložit účet
        </button>
      </form>
    </div>
  );
}

// " · volno 12 z 40 míst", in red when some day is full.
function FreeSummary({ camp }: { camp: ListedCamp }) {
  const free = Object.values(camp.freePlaces);

  if (free.length === 0) {
    return null;
  }

  const left = Math.min(...free);

  return (
    <span className={left > 0 ? "text-ink-muted" : "text-busy-ink"}>
      {" · "}
      {left > 0
        ? `volno ${left} z ${camp.places} míst`
        : left === 0
          ? `ubytování plné (${camp.places} míst)`
          : `ubytování přeplněné o ${-left} (${camp.places} míst)`}
    </span>
  );
}

// --- Who is registered ---

function CampRegistrations({ camp, onChange }: { camp: ListedCamp; onChange: () => void }) {
  const [registrations, setRegistrations] = useState<CampRegistration[] | null>(null);
  const [deleting, setDeleting] = useState<CampRegistration | null>(null);
  // The registration whose names are being changed.
  const [renaming, setRenaming] = useState<number | null>(null);
  // The one that a partner is being added to.
  const [pairing, setPairing] = useState<number | null>(null);
  // The one whose days are being changed.
  const [staying, setStaying] = useState<number | null>(null);
  // The lessons in the timetable that somebody would miss after that.
  const [missed, setMissed] = useState<{ id: number; text: string } | null>(null);
  const [error, setError] = useState("");
  const [view, setView] = useState<"lessons" | "list" | "people" | "plan">("list");
  const [filter, setFilter] = useState<RegistrationFilter>("all");
  // Only the main administrator reminds people to pay (on their phones).
  const isMainAdmin = useAdminAccess().role === "admin";
  const [reminder, setReminder] = useState<{ message: string; ok: boolean } | null>(null);
  const [isReminding, setIsReminding] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch(`/api/soustredeni/${camp.id}/prihlasky`, { cache: "no-store" });
    const data = (await response.json().catch(() => ({}))) as { registrations?: CampRegistration[] };

    if (response.ok) {
      setRegistrations(data.registrations ?? []);
    } else {
      setError("Přihlášky se nepodařilo načíst.");
    }
  }, [camp.id]);

  useEffect(() => {
    const timeout = window.setTimeout(() => void load(), 0);

    return () => window.clearTimeout(timeout);
  }, [load]);

  // The agreed amount; its QR code then shows on the person's page.
  function askAmount(registration: CampRegistration) {
    const answer = window.prompt(
      `Částka pro ${registration.firstName} ${registration.lastName} (Kč):`,
      registration.isAmountOpen ? "" : String(registration.amount),
    );
    const text = answer?.replace(/\s|Kč/g, "") ?? "";

    if (/^\d{1,7}$/.test(text)) {
      void send(registration, "PATCH", { amount: Number(text) });
    } else if (answer !== null) {
      setError("Částku zadej jako celé číslo v korunách.");
    }
  }

  async function send(registration: CampRegistration, method: "DELETE" | "PATCH", body?: object) {
    const response = await fetch(`/api/soustredeni/${camp.id}/prihlasky/${registration.id}`, {
      body: body ? JSON.stringify(body) : undefined,
      headers: { "Content-Type": "application/json" },
      method,
    });

    const data = (await response.json().catch(() => ({}))) as { message?: string; missedLessons?: number };

    setMissed(response.ok && data.missedLessons ? { id: registration.id, text: data.message ?? "" } : null);
    setError(response.ok ? "" : (data.message ?? "Změna se neuložila."));
    setDeleting(null);
    await load();
    onChange();

    return response.ok;
  }

  if (!registrations) {
    return <p className="mt-4 text-sm text-ink-muted">{error || "Načítám…"}</p>;
  }

  const active = registrations.filter((registration) => !registration.cancelledAt);
  const total = active.reduce((sum, registration) => sum + registration.amount, 0);
  const isOpenAmount = active.filter((registration) => registration.isAmountOpen).length;
  const paid = active.filter((registration) => registration.paidAt).reduce((sum, registration) => sum + registration.amount, 0);

  const unpaid = registrations.filter((registration) => owes(registration) !== null);
  const owed = unpaid.reduce((sum, registration) => sum + (owes(registration) ?? 0), 0);
  const planned = clubFirst(active);
  const listed = clubFirst(registrations.filter((registration) => matchesFilter(registration, filter)));

  return (
    <div className="mt-4 grid gap-4 border-t border-line pt-4">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["list", "Přihlášky"],
            ["people", "Lidé a ubytování"],
            ["lessons", "Lekce"],
            ["plan", "Rozpis lekcí"],
          ] as const
        ).map(([value, label]) => (
          <button
            aria-pressed={view === value}
            className={chipClass(view === value)}
            key={value}
            onClick={() => setView(value)}
            type="button"
          >
            {label}
          </button>
        ))}
      </div>
      {view === "people" ? <PeopleTable camp={camp} registrations={active} /> : null}
      {view === "plan" ? <CampPlanEditor camp={camp} onDownload={downloadTable} registrations={planned} /> : null}
      {view === "lessons" ? <LessonsTable camp={camp} registrations={active} /> : null}
      {view !== "list" ? null : (
        <>
      {error ? <p className={`rounded-lg border px-3 py-2 text-sm ${noticeTone.error}`}>{error}</p> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm">
          Zaplaceno <strong>{formatCzk(paid)}</strong> z {formatCzk(total)}
          {isOpenAmount > 0 ? <span className="text-busy-ink"> · {isOpenAmount}× částka k domluvení</span> : null}
        </p>
        <button
          className={buttonSecondary}
          disabled={registrations.length === 0}
          onClick={() => downloadCsv(camp, clubFirst(registrations))}
          type="button"
        >
          <Download size={15} />
          Stáhnout vše
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-line p-3">
          <p className="text-sm font-semibold">Kolik lidí který den</p>
          <ul className="mt-1 text-sm text-ink-muted">
            {sortedDays(camp).map((day) => {
              const people = active
                .filter((registration) => registration.days.includes(day.date))
                .reduce((sum, registration) => sum + (registration.isCouple ? 2 : 1), 0);
              const free = camp.freePlaces[day.date];

              return (
                <li className="flex justify-between gap-3" key={day.date}>
                  <span>
                    <span className="inline-block capitalize">{formatCampDay(day.date)}</span>{" "}
                    <span className="text-ink-soft">{dayProgram(day)}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <strong className="text-ink">{people}</strong>
                    {free === undefined ? null : (
                      <span className={`block text-xs ${free > 0 ? "text-ink-soft" : "text-busy-ink"}`}>
                        ubytování {camp.places - free} z {camp.places}
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="rounded-lg border border-line p-3">
          <p className="text-sm font-semibold">Zájem o lekce</p>
          <ul className="mt-1 text-sm text-ink-muted">
            {camp.trainers.map((trainer) => {
              const wanted = active.reduce(
                (sum, registration) => sum + (registration.lessons.find((lesson) => lesson.trainerId === trainer.id)?.count ?? 0),
                0,
              );
              const capacity = trainerLessons(camp, trainer);

              return (
                <li className="flex justify-between gap-3" key={trainer.id}>
                  <span>{trainer.name}</span>
                  <strong className={wanted > capacity ? "text-busy-ink" : "text-ink"}>
                    {wanted} z {capacity}
                  </strong>
                </li>
              );
            })}
            {camp.trainers.length === 0 ? <li>Žádní trenéři.</li> : null}
          </ul>
        </div>
        {camp.meals.length > 0 ? (
          <div className="rounded-lg border border-line p-3 sm:col-span-2">
            <p className="text-sm font-semibold">Jídlo a další (kolik lidí který den)</p>
            <div className="overflow-x-auto">
              <table className="mt-1 w-full text-sm text-ink-muted">
                <thead>
                  <tr>
                    <th aria-label="Položka" />
                    {sortedDays(camp).map((day) => (
                      <th className="px-2 py-1 text-right text-xs font-semibold capitalize" key={day.date}>
                        {formatCampDay(day.date)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {camp.meals.map((meal) => (
                    <tr key={meal.id}>
                      <td className="py-1 pr-3">{meal.name}</td>
                      {sortedDays(camp).map((day) => (
                        <td className="px-2 py-1 text-right font-bold text-ink" key={day.date}>
                          {active
                            .filter(
                              (registration) =>
                                registration.days.includes(day.date) &&
                                registration.meals.some((chosen) => chosen.id === meal.id),
                            )
                            .reduce((sum, registration) => sum + (registration.isCouple ? 2 : 1), 0)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {registrationFilters.map((item) => (
          <button
            aria-pressed={filter === item.value}
            className={chipClass(filter === item.value)}
            key={item.value}
            onClick={() => setFilter(item.value)}
            type="button"
          >
            {item.label} ({registrations.filter((registration) => matchesFilter(registration, item.value)).length})
          </button>
        ))}
        {filter === "unpaid" && unpaid.length > 0 ? (
          <>
            <span className="text-sm font-semibold text-busy-ink">chybí {formatCzk(owed)}</span>
            <button
              className={chipClass(false)}
              onClick={() =>
                void navigator.clipboard?.writeText([...new Set(unpaid.map((item) => item.email))].join(", "))
              }
              type="button"
            >
              Kopírovat e-maily
            </button>
            {isMainAdmin ? (
              <button
                className={`${chipClass(false)} gap-1.5`}
                disabled={isReminding}
                onClick={async () => {
                  if (!window.confirm("Poslat všem, kdo ještě nezaplatili, upozornění do aplikace?")) {
                    return;
                  }

                  setIsReminding(true);
                  const response = await fetch(`/api/soustredeni/${camp.id}/prihlasky/pripominka`, { method: "POST" });
                  const data = (await response.json().catch(() => ({}))) as { message?: string };

                  setIsReminding(false);
                  setReminder({ message: data.message ?? "Připomínku se nepodařilo poslat.", ok: response.ok });
                }}
                type="button"
              >
                <BellRing size={14} />
                {isReminding ? "Posílám…" : "Připomenout platbu"}
              </button>
            ) : null}
          </>
        ) : null}
      </div>
      {reminder ? (
        <p className={`rounded-lg border px-3 py-2 text-sm ${reminder.ok ? noticeTone.success : noticeTone.error}`}>
          {reminder.message}
        </p>
      ) : null}
      {listed.length === 0 ? (
        <p className="text-sm text-ink-muted">
          {registrations.length === 0 ? "Zatím se nikdo nepřihlásil." : "Žádná taková přihláška."}
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {listed.map((registration) => (
            <li className={`grid gap-2 py-3 ${registration.cancelledAt ? "opacity-50" : ""}`} key={registration.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {registration.firstName} {registration.lastName}
                    {registration.isCouple ? ` a ${registration.partnerName}` : ""}
                    {registration.isClub ? (
                      <span className="ml-2 rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-white">TK</span>
                    ) : registration.club ? (
                      <span className="font-normal text-ink-muted"> · {registration.club}</span>
                    ) : null}
                    {registration.isExternal ? (
                      <span className="ml-2 rounded-full bg-cleanup px-2 py-0.5 text-[11px] font-semibold text-cleanup-ink">
                        externí cena
                      </span>
                    ) : null}
                  </p>
                  <p className="text-sm text-ink-muted [overflow-wrap:anywhere]">
                    {registration.email}
                    {registration.phone ? ` · ${registration.phone}` : ""}
                  </p>
                  <p className="text-sm text-ink-muted">
                    {registration.days.map((date) => formatCampDay(date)).join(", ")}
                    {registration.lessons.length > 0
                      ? ` · ${registration.lessons.map((lesson) => `${lesson.name} ${lesson.count}×`).join(", ")}`
                      : ""}
                  </p>
                  {arrivalText(registration) ? (
                    <p className="text-sm font-semibold text-ink-muted">{arrivalText(registration)}</p>
                  ) : null}
                  {registration.seenBy && registration.lessons.length > 0 && !registration.cancelledAt ? (
                    <p className="text-sm text-ink-muted">
                      Svoje lekce v rozpisu uvidí:{" "}
                      {registration.seenBy.length > 0 ? registration.seenBy.join(", ") : "nikdo, podle jména jsme účet nenašli"}
                    </p>
                  ) : null}
                  {registration.accommodation === "own" || camp.meals.length > 0 ? (
                    <p className="text-sm text-ink-muted">
                      {registration.accommodation === "own" ? (
                        <span className="font-semibold text-busy-ink">vlastní ubytování</span>
                      ) : null}
                      {registration.accommodation === "own" && camp.meals.length > 0 ? " · " : ""}
                      {camp.meals.length > 0
                        ? `jídlo: ${registration.meals.map((meal) => meal.name).join(", ") || "nic"}`
                        : ""}
                    </p>
                  ) : null}
                  {registration.diet ? (
                    <p className="text-sm font-semibold text-cleanup-ink">alergie a dieta: {registration.diet}</p>
                  ) : null}
                  {registration.health ? <p className="text-sm text-ink-muted">způsobilost: {healthText(registration)}</p> : null}
                  {registration.note ? <p className="text-sm text-ink-muted">„{registration.note}“</p> : null}
                </div>
                <div className="text-right">
                  <p className={`font-bold ${registration.isAmountOpen ? "text-busy-ink" : ""}`}>
                    {registration.isAmountOpen ? "dohodou" : formatCzk(registration.amount)}
                  </p>
                  {registration.cancelPercent !== undefined ? (
                    <p className="text-xs font-semibold text-busy-ink">
                      storno {registration.cancelPercent} % = {formatCzk(registration.cancelFee)}
                      {registration.paidAt ? `, vrátit ${formatCzk(registration.amount - registration.cancelFee)}` : ""}
                    </p>
                  ) : null}
                  {camp.payBy && camp.payBy < todayKey() && !registration.cancelledAt && owes(registration) !== null ? (
                    <p className="text-xs font-semibold text-busy-ink">po splatnosti</p>
                  ) : null}
                  <p className="text-xs text-ink-soft">VS {registration.variableSymbol}</p>
                </div>
              </div>
              {renaming === registration.id ? (
                <RegistrationNameForm
                  onCancel={() => setRenaming(null)}
                  onSave={async (names) => {
                    if (await send(registration, "PATCH", { names })) {
                      setRenaming(null);
                    }
                  }}
                  registration={registration}
                />
              ) : null}
              {staying === registration.id ? (
                <RegistrationStayForm
                  camp={camp}
                  onCancel={() => setStaying(null)}
                  onSave={async (stay) => {
                    if (await send(registration, "PATCH", { stay })) {
                      setStaying(null);
                    }
                  }}
                  registration={registration}
                />
              ) : null}
              {missed?.id === registration.id ? (
                <p className={`rounded-lg border px-3 py-2 text-sm ${noticeTone.warning}`} role="status">
                  {missed.text}
                </p>
              ) : null}
              {pairing === registration.id && !registration.isCouple ? (
                <RegistrationPartnerForm
                  camp={camp}
                  onCancel={() => {
                    setPairing(null);
                    setError("");
                  }}
                  onSave={async (partner) => {
                    if (await send(registration, "PATCH", { partner })) {
                      setPairing(null);
                    }
                  }}
                  registration={registration}
                />
              ) : null}
              {pairing === registration.id && error ? (
                <p className={`rounded-lg border px-3 py-2 text-sm ${noticeTone.error}`}>{error}</p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {registration.isCouple || registration.cancelledAt || pairing === registration.id ? null : (
                  <button
                    className={chipClass(false)}
                    onClick={() => {
                      setRenaming(null);
                      setStaying(null);
                      setError("");
                      setPairing(registration.id);
                    }}
                    type="button"
                  >
                    + Doplnit partnera/ku
                  </button>
                )}
                {registration.cancelledAt || staying === registration.id ? null : (
                  <button
                    className={chipClass(false)}
                    onClick={() => {
                      setRenaming(null);
                      setPairing(null);
                      setMissed(null);
                      setStaying(registration.id);
                    }}
                    type="button"
                  >
                    Upravit dny a odjezd
                  </button>
                )}
                {renaming === registration.id ? null : (
                  <button
                    className={chipClass(false)}
                    onClick={() => {
                      setPairing(null);
                      setStaying(null);
                      setRenaming(registration.id);
                    }}
                    type="button"
                  >
                    Upravit jméno
                  </button>
                )}
                {registration.cancelledAt || registration.paidAt ? null : (
                  <button className={chipClass(false)} onClick={() => askAmount(registration)} type="button">
                    {registration.isAmountOpen ? "Zadat částku" : "Změnit částku"}
                  </button>
                )}
                {camp.externalMode === "none" || registration.cancelledAt || registration.paidAt ? null : (
                  <button
                    className={chipClass(false)}
                    onClick={() => void send(registration, "PATCH", { isExternal: !registration.isExternal })}
                    type="button"
                  >
                    {registration.isExternal ? "Dát cenu TK" : "Dát externí cenu"}
                  </button>
                )}
                {registration.cancelledAt || registration.paidAt || (camp.places === 0 && registration.accommodation === "camp") ? null : (
                  <button
                    className={chipClass(false)}
                    onClick={() =>
                      void send(registration, "PATCH", { accommodation: registration.accommodation === "own" ? "camp" : "own" })
                    }
                    type="button"
                  >
                    {registration.accommodation === "own" ? "Dát s ubytováním" : "Dát bez ubytování"}
                  </button>
                )}
                {(registration.cancelledAt && registration.cancelFee === 0) || registration.isAmountOpen ? null : (
                  <button
                    aria-pressed={Boolean(registration.paidAt)}
                    className={chipClass(Boolean(registration.paidAt))}
                    onClick={() => void send(registration, "PATCH", { paid: !registration.paidAt })}
                    type="button"
                  >
                    {registration.paidAt ? "Zaplaceno" : "Označit zaplacené"}
                  </button>
                )}
                <button
                  className={chipClass(false)}
                  onClick={() => void send(registration, "PATCH", { cancelled: !registration.cancelledAt })}
                  type="button"
                >
                  {registration.cancelledAt ? "Obnovit" : "Zrušit přihlášku"}
                </button>
                {registration.cancelledAt ? (
                  <button className={chipClass(false)} onClick={() => setDeleting(registration)} type="button">
                    Smazat
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        confirmLabel="Smazat"
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && void send(deleting, "DELETE")}
        open={deleting !== null}
        title="Smazat přihlášku?"
      >
        {deleting ? `${deleting.firstName} ${deleting.lastName} – smažou se i údaje. Nejde to vrátit.` : null}
      </ConfirmDialog>
        </>
      )}
    </div>
  );
}

// --- Lists of registrations ---

type RegistrationFilter = "all" | "cancelled" | "paid" | "unpaid";

const registrationFilters: Array<{ label: string; value: RegistrationFilter }> = [
  { label: "Všechny", value: "all" },
  { label: "Nezaplacené", value: "unpaid" },
  { label: "Zaplacené", value: "paid" },
  { label: "Zrušené", value: "cancelled" },
];

// What is still to be paid (0: to be agreed); null: nothing.
function owes(registration: CampRegistration) {
  if (registration.paidAt) {
    return null;
  }

  if (registration.cancelledAt) {
    return registration.cancelFee > 0 ? registration.cancelFee : null;
  }

  return registration.isAmountOpen || registration.amount > 0 ? registration.amount : null;
}

function matchesFilter(registration: CampRegistration, filter: RegistrationFilter) {
  return filter === "all"
    ? true
    : filter === "unpaid"
      ? owes(registration) !== null
      : filter === "paid"
        ? Boolean(registration.paidAt)
        : Boolean(registration.cancelledAt);
}

function healthText(registration: CampRegistration) {
  return campHealthChoices.find((choice) => choice.value === registration.health)?.label ?? "";
}

// The club's members first, then the others, by surname.
function clubFirst(registrations: CampRegistration[]) {
  return [...registrations].sort(
    (left, right) =>
      Number(right.isClub ?? false) - Number(left.isClub ?? false) ||
      left.lastName.localeCompare(right.lastName, "cs") ||
      left.firstName.localeCompare(right.firstName, "cs"),
  );
}

type Cell = number | string;

// A table on the page, the club's members above the others, also to download.
function GroupedTable({
  camp,
  foot,
  head,
  name,
  rows,
}: {
  camp: Camp;
  foot?: Cell[];
  head: string[];
  // What the downloaded file is called.
  name: string;
  rows: Array<{ cells: Cell[]; isClub: boolean }>;
}) {
  const groups = [
    { rows: rows.filter((row) => row.isClub), title: "TK Koškovi" },
    { rows: rows.filter((row) => !row.isClub), title: "Ostatní" },
  ].filter((group) => group.rows.length > 0);

  return (
    <div className="grid grid-cols-1 gap-3">
      <div className="flex justify-end">
        <button
          className={buttonSecondary}
          disabled={rows.length === 0}
          onClick={() =>
            downloadTable(`${camp.title} ${name}`, [
              ["", ...head],
              ...groups.flatMap((group) => [
                [`${group.title} (${group.rows.length})`],
                ...group.rows.map((row) => ["", ...row.cells]),
              ]),
              ...(foot ? [["", ...foot]] : []),
            ])
          }
          type="button"
        >
          <Download size={15} />
          Stáhnout tabulku
        </button>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-ink-muted">Zatím nic.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full text-sm">
            <thead className="bg-subtle text-left text-xs text-ink-muted">
              <tr>
                {head.map((label, index) => (
                  <th className="whitespace-nowrap px-3 py-2 font-semibold" key={index}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            {groups.map((group) => (
              <tbody className="divide-y divide-line" key={group.title}>
                <tr className="bg-brand-soft">
                  <td className="px-3 py-1.5 text-xs font-bold uppercase text-brand" colSpan={head.length}>
                    {group.title} ({group.rows.length})
                  </td>
                </tr>
                {group.rows.map((row, index) => (
                  <tr key={index}>
                    {row.cells.map((value, column) => (
                      <td
                        className={`px-3 py-2 align-top ${column === 0 ? "font-semibold" : "text-ink-muted"} ${
                          column === 0 || String(value).length <= 24 ? "whitespace-nowrap" : "min-w-44"
                        }`}
                        key={column}
                      >
                        {value}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            ))}
            {foot ? (
              <tfoot className="border-t-2 border-line font-bold">
                <tr>
                  {foot.map((value, index) => (
                    <td className="px-3 py-2" key={index}>
                      {value}
                    </td>
                  ))}
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      )}
    </div>
  );
}

// Everybody who comes (a couple is two rows) and where they sleep.
function PeopleTable({ camp, registrations }: { camp: Camp; registrations: CampRegistration[] }) {
  const days = sortedDays(camp);
  const people = clubFirst(registrations).flatMap((registration) =>
    [
      `${registration.lastName} ${registration.firstName}`,
      ...(registration.isCouple ? [registration.partnerName] : []),
    ].map((name, index) => ({
      cells: [
        name,
        registration.isCouple ? (index === 0 ? registration.partnerName : `${registration.firstName} ${registration.lastName}`) : "",
        registration.club,
        registration.accommodation === "own" ? "vlastní" : "ano",
        ...days.map((day) => (registration.days.includes(day.date) ? "✓" : "")),
        arrivalText(registration),
        ...camp.meals.map((meal) => (registration.meals.some((chosen) => chosen.id === meal.id) ? "✓" : "")),
        index === 0 || !registration.diet ? registration.diet : `viz ${registration.lastName}`,
        ...(camp.asksHealth ? [healthText(registration)] : []),
        registration.phone,
        registration.email,
        registration.note,
      ],
      isClub: registration.isClub ?? false,
    })),
  );
  const count = (test: (registration: CampRegistration) => boolean) =>
    registrations.filter(test).reduce((sum, registration) => sum + (registration.isCouple ? 2 : 1), 0);

  return (
    <GroupedTable
      camp={camp}
      foot={[
        `Celkem ${people.length}`,
        "",
        "",
        `${count((registration) => registration.accommodation === "camp")}${camp.places > 0 ? ` z ${camp.places}` : ""}`,
        ...days.map((day) => count((registration) => registration.days.includes(day.date))),
        "",
        ...camp.meals.map((meal) => count((registration) => registration.meals.some((chosen) => chosen.id === meal.id))),
        "",
        ...(camp.asksHealth ? [""] : []),
        "",
        "",
        "",
      ]}
      head={[
        "Jméno",
        "Partner/ka",
        "Klub",
        "Ubytování",
        ...days.map((day) => formatCampDay(day.date)),
        "Příjezd a odjezd",
        ...camp.meals.map((meal) => meal.name),
        "Alergie a dieta",
        ...(camp.asksHealth ? ["Způsobilost"] : []),
        "Telefon",
        "E-mail",
        "Poznámka",
      ]}
      name="lidé a ubytování"
      rows={people}
    />
  );
}

// Who wants how many lessons with whom.
function LessonsTable({ camp, registrations }: { camp: Camp; registrations: CampRegistration[] }) {
  const wanting = clubFirst(registrations).filter((registration) => registration.lessons.length > 0);
  const countOf = (registration: CampRegistration, id: string) =>
    registration.lessons.find((lesson) => lesson.trainerId === id)?.count ?? 0;

  return (
    <GroupedTable
      camp={camp}
      foot={[
        "Celkem",
        ...camp.trainers.map(
          (trainer) =>
            `${wanting.reduce((sum, registration) => sum + countOf(registration, trainer.id), 0)} z ${trainerLessons(camp, trainer)}`,
        ),
        wanting.reduce((sum, registration) => sum + registration.lessons.reduce((total, lesson) => total + lesson.count, 0), 0),
        "",
        "",
        "",
      ]}
      head={[
        "Kdo",
        ...camp.trainers.map((trainer) => `${trainer.name} (${formatPrice(trainer.price, trainer.currency)})`),
        "Lekcí",
        "Cena lekcí",
        "Dny",
        "Poznámka",
      ]}
      name="lekce"
      rows={wanting.map((registration) => ({
        cells: [
          `${registration.lastName} ${registration.firstName}${registration.isCouple ? ` a ${registration.partnerName}` : ""}`,
          ...camp.trainers.map((trainer) => countOf(registration, trainer.id) || ""),
          registration.lessons.reduce((total, lesson) => total + lesson.count, 0),
          lessonsTotal(registration.lessons, camp.eurRate),
          [registration.days.map((date) => formatCampDay(date)).join(", "), arrivalText(registration)].filter(Boolean).join(" · "),
          registration.note,
        ],
        isClub: registration.isClub ?? false,
      }))}
    />
  );
}

// A table for Excel (semicolons, UTF-8 with a mark).
function downloadCsv(camp: Camp, registrations: CampRegistration[]) {
  const rows: Array<Array<number | string>> = [
    [
      "Jméno",
      "Příjmení",
      "Partner/ka",
      "TK Koškovi",
      "Klub",
      "E-mail",
      "Telefon",
      ...sortedDays(camp).map((day) => formatCampDay(day.date)),
      ...camp.trainers.map((trainer) => `Lekce ${trainer.name}`),
      "Příjezd a odjezd",
      "Ubytování",
      ...camp.meals.map((meal) => meal.name),
      "Částka",
      "VS",
      "Zaplaceno",
      "Zrušeno",
      "Storno",
      "Alergie a dieta",
      "Poznámka",
    ],
    ...registrations.map((registration) => [
      registration.firstName,
      registration.lastName,
      registration.isCouple ? registration.partnerName : "",
      registration.isClub ? "ano" : "",
      registration.club,
      registration.email,
      registration.phone,
      ...sortedDays(camp).map((day) => (registration.days.includes(day.date) ? "ano" : "")),
      ...camp.trainers.map(
        (trainer) => registration.lessons.find((lesson) => lesson.trainerId === trainer.id)?.count ?? "",
      ),
      arrivalText(registration),
      registration.accommodation === "own" ? "vlastní" : "ano",
      ...camp.meals.map((meal) => (registration.meals.some((chosen) => chosen.id === meal.id) ? "ano" : "")),
      registration.isAmountOpen ? "dohodou" : registration.amount,
      registration.variableSymbol,
      registration.paidAt ? "ano" : "",
      registration.cancelledAt ? "ano" : "",
      registration.cancelPercent === undefined ? "" : registration.cancelFee,
      registration.diet,
      registration.note,
    ]),
  ];

  downloadTable(camp.title, rows);
}

function downloadTable(title: string, rows: Cell[][]) {
  // A cell starting like a formula would be run by Excel.
  const cell = (value: Cell) => `"${String(value).replace(/^([=+\-@\t])/, "'$1").replaceAll('"', '""')}"`;
  const url = URL.createObjectURL(
    new Blob([`﻿${rows.map((row) => row.map(cell).join(";")).join("\r\n")}`], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");

  link.href = url;
  link.download = `${title.replace(/[^\p{L}\p{N} -]+/gu, "").trim() || "soustredeni"}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
