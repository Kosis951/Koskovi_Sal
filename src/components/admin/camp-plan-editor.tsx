"use client";

import { Ban, Copy, Download, ExternalLink, FileDown, GripVertical, ImageDown, Link2, ListPlus, Lock, LockOpen, Plus, Printer, RotateCcw, Sparkles, Trash2, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { CampGuests } from "@/components/admin/camp-guests";
import { CampLessonSearch } from "@/components/admin/camp-lesson-search";
import { CampPlanBlocks } from "@/components/admin/camp-plan-blocks";
import { useLessonMove } from "@/components/admin/use-lesson-move";
import { buttonPrimary, buttonSecondary, chipClass, noticeTone } from "@/components/ui/styles";
import {
  blockAt,
  dayRows,
  daySlots,
  emptyPlan,
  fillPlan,
  lunchBreak,
  makePlan,
  maxPlanBreaks,
  moveLesson,
  planName,
  planProblems,
  planText,
  slotKey,
  suggestWindows,
  unplacedLessons,
  withDeclined,
  type CampPlan,
  type PlanHall,
  type PlanSettings,
} from "@/lib/camp-plan";
import { downloadPdf, downloadSheet, loadSheets, printSheets } from "@/lib/camp-sheet-files";
import { arrivalText, formatCampDay, plural, sortedDays, type Camp, type CampRegistration } from "@/lib/camps";

type Notice = { ok: boolean; text: string } | null;

const closedValue = "closed";

// The timetable of the camp's lessons: made from what people asked for, then
// moved by hand where needed.
export function CampPlanEditor({
  camp,
  onDownload,
  registrations,
}: {
  camp: Camp;
  onDownload: (title: string, rows: Array<Array<number | string>>) => void;
  registrations: CampRegistration[];
}) {
  const [plan, setPlan] = useState<CampPlan | null>(null);
  const [savedAt, setSavedAt] = useState<string | undefined>();
  // Each trainer's page with their lessons.
  const [links, setLinks] = useState<Record<string, string>>({});
  // Whose account shows which trainer's lessons, and the trainers' accounts.
  const [accounts, setAccounts] = useState<Record<string, string>>({});
  const [trainerAccounts, setTrainerAccounts] = useState<Array<{ name: string; trainer: string }>>([]);
  const [isDirty, setIsDirty] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [seed, setSeed] = useState(1);
  const [notice, setNotice] = useState<Notice>(null);

  useEffect(() => {
    let isCurrent = true;

    void fetch(`/api/soustredeni/${camp.id}/rozpis`, { cache: "no-store" })
      .then(async (response) => {
        const data = (await response.json().catch(() => ({}))) as {
          accounts?: Record<string, string>;
          links?: Record<string, string>;
          message?: string;
          plan?: CampPlan | null;
          trainerAccounts?: Array<{ name: string; trainer: string }>;
        };

        if (!isCurrent) {
          return;
        }

        if (response.ok) {
          setPlan(data.plan ?? emptyPlan(camp));
          setSavedAt(data.plan?.updatedAt);
          setLinks(data.links ?? {});
          setAccounts(data.accounts ?? {});
          setTrainerAccounts(data.trainerAccounts ?? []);
        } else {
          setNotice({ ok: false, text: data.message ?? "Rozpis se nepodařilo načíst." });
        }
      })
      .catch(() => isCurrent && setNotice({ ok: false, text: "Nepodařilo se spojit se serverem." }));

    return () => {
      isCurrent = false;
    };
    // Only another camp loads another plan.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camp.id]);

  // Unsaved changes are not lost by closing the page.
  useEffect(() => {
    if (!isDirty) {
      return;
    }

    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);

    return () => window.removeEventListener("beforeunload", warn);
  }, [isDirty]);

  // A lesson can go to another time of its trainer when the trainer teaches then.
  const move = useLessonMove({
    canDrop: (from, to) =>
      from !== to &&
      Boolean(
        plan?.lessons.some((lesson) => slotKey(lesson) === from && to.startsWith(`${lesson.trainerId}|`)) &&
          !plan.blocked.some((block) => slotKey(block) === to),
      ),
    onDrop: (from, to) => {
      const slot = camp.trainers
        .flatMap((trainer) =>
          trainer.days.flatMap((date) =>
            plan ? daySlots(plan.settings, date, trainer.id).map((item) => ({ ...item, trainerId: trainer.id })) : [],
          ),
        )
        .find((item) => slotKey(item) === to);

      if (plan && slot) {
        change({ lessons: moveLesson(plan.lessons, from, slot) });
      }
    },
  });

  const problems = useMemo(
    () => (plan ? planProblems(camp, registrations, plan) : new Map<string, string[]>()),
    [camp, plan, registrations],
  );
  const unplaced = useMemo(() => (plan ? unplacedLessons(camp, registrations, plan) : []), [camp, plan, registrations]);

  if (!plan) {
    return <p className="text-sm text-ink-muted">{notice?.text ?? "Načítám…"}</p>;
  }

  const days = sortedDays(camp);
  const byId = new Map(registrations.map((registration) => [registration.id, registration]));
  const lessonAt = new Map(plan.lessons.map((lesson) => [slotKey(lesson), lesson]));
  const blocked = new Set(plan.blocked.map(slotKey));
  const wanted = registrations.reduce(
    (sum, registration) => sum + registration.lessons.reduce((total, lesson) => total + lesson.count, 0),
    0,
  );
  const missing = unplaced.reduce((sum, item) => sum + item.count, 0);
  // Marked as not fitting in (by people still registered).
  const declined = (plan.declined ?? []).filter((item) => byId.has(item.registrationId));
  const declinedTotal = declined.reduce((sum, item) => sum + item.count, 0);
  const movingLesson = move.moving ? lessonAt.get(move.moving.key) : undefined;
  const lessonName = (lesson?: { registrationId: number }) => {
    const person = lesson ? byId.get(lesson.registrationId) : undefined;

    return person ? planName(person) : "zrušená přihláška";
  };
  const trainerName = (id: string) => camp.trainers.find((trainer) => trainer.id === id)?.name ?? "";
  // Lessons outside the rows of the table (the times were changed since).
  const shown = new Set(
    days.flatMap((day) =>
      camp.trainers
        .filter((trainer) => trainer.days.includes(day.date))
        .flatMap((trainer) => daySlots(plan.settings, day.date, trainer.id).map((slot) => slotKey({ ...slot, trainerId: trainer.id }))),
    ),
  );
  const outside = plan.lessons.filter((lesson) => !shown.has(slotKey(lesson)) && byId.has(lesson.registrationId));

  function change(next: Partial<CampPlan>) {
    setPlan((current) => (current ? { ...current, ...next } : current));
    setIsDirty(true);
    setNotice(null);
  }

  function setting(next: Partial<PlanSettings>) {
    setPlan((current) => (current ? { ...current, settings: { ...current.settings, ...next } } : current));
    setIsDirty(true);
  }

  // isFill: only the missing lessons, the others stay where they are.
  function make(nextSeed: number, isFill = false) {
    const current = plan as CampPlan;

    setIsWorking(true);
    setNotice(null);
    setSeed(nextSeed);
    // First the page says it is working; it takes a second or two.
    window.setTimeout(() => {
      const lessons = (isFill ? fillPlan : makePlan)(camp, registrations, current, nextSeed);

      change({ lessons });

      if (isFill) {
        const added = lessons.length - current.lessons.length;

        setNotice({
          ok: added > 0,
          text: added > 0 ? `Doplněno ${added} ${plural(added, "lekce", "lekce", "lekcí")}, ostatní zůstaly na místě. Nezapomeň uložit.` : "Do volných časů se nic dalšího nevešlo. Přidej sál navíc, nebo časy lekcí.",
        });
      }

      setIsWorking(false);
    }, 30);
  }

  // The days in the club's colours: one as a picture, all of them (no date) in
  // one PDF (also without the names), or on paper.
  async function sheet(how: "download" | "nameless" | "print", date?: string) {
    setIsWorking(true);
    setNotice(null);

    try {
      const sheets = (await loadSheets(camp.id, plan as CampPlan, how === "nameless")).filter((item) => !date || item.date === date);

      if (how === "print") {
        await printSheets(sheets);
      } else if (date) {
        await downloadSheet(sheets[0], `${camp.title} rozpis`);
      } else {
        await downloadPdf(sheets, `${camp.title} rozpis${how === "nameless" ? " bez jmen" : ""}`);
      }
    } catch (error) {
      setNotice({ ok: false, text: error instanceof Error && error.message ? error.message : "Rozpis se nepodařilo vytvořit." });
    }

    setIsWorking(false);
  }

  function setHall(index: number, next: Partial<PlanHall>) {
    const halls = (plan as CampPlan).settings.extraHalls ?? [];

    setting({ extraHalls: halls.map((hall, position) => (position === index ? { ...hall, ...next } : hall)) });
  }

  async function save(next: Partial<CampPlan> = {}) {
    setIsWorking(true);

    try {
      const response = await fetch(`/api/soustredeni/${camp.id}/rozpis`, {
        body: JSON.stringify({ plan: { ...plan, ...next }, updatedAt: savedAt ?? null }),
        headers: { "Content-Type": "application/json" },
        method: "PUT",
      });
      const data = (await response.json().catch(() => ({}))) as {
        links?: Record<string, string>;
        message?: string;
        plan?: CampPlan;
      };

      if (response.ok && data.plan) {
        setPlan(data.plan);
        setSavedAt(data.plan.updatedAt);
        setLinks(data.links ?? {});
        setIsDirty(false);
      }

      setNotice({ ok: response.ok, text: data.message ?? "Rozpis se nepodařilo uložit." });
    } catch {
      setNotice({ ok: false, text: "Nepodařilo se spojit se serverem." });
    }

    setIsWorking(false);
  }

  function choose(slot: { date: string; end: string; start: string; trainerId: string }, value: string) {
    const current = plan as CampPlan;
    const key = slotKey(slot);
    const lessons = current.lessons.filter((lesson) => slotKey(lesson) !== key);
    const others = current.blocked.filter((block) => slotKey(block) !== key);

    change(
      value === closedValue
        ? { blocked: [...others, { date: slot.date, start: slot.start, trainerId: slot.trainerId }], lessons }
        : {
            blocked: others,
            // What was put there by hand stays there.
            lessons: value ? [...lessons, { ...slot, isLocked: true, registrationId: Number(value) }] : lessons,
          },
    );
  }

  // The trainer's lessons in their account (""), saved right away.
  async function setAccount(trainerId: string, username: string) {
    try {
      const response = await fetch(`/api/soustredeni/${camp.id}/rozpis/trener`, {
        body: JSON.stringify({ trainerId, username }),
        headers: { "Content-Type": "application/json" },
        method: "PUT",
      });
      const data = (await response.json().catch(() => ({}))) as { accounts?: Record<string, string>; message?: string };

      if (response.ok) {
        setAccounts(data.accounts ?? {});
      }

      setNotice({ ok: response.ok, text: data.message ?? "Účet se nepodařilo uložit." });
    } catch {
      setNotice({ ok: false, text: "Nepodařilo se spojit se serverem." });
    }
  }

  function toggleLock(key: string) {
    const current = plan as CampPlan;

    change({
      lessons: current.lessons.map((lesson) => (slotKey(lesson) === key ? { ...lesson, isLocked: !lesson.isLocked } : lesson)),
    });
  }

  if (camp.trainers.length === 0 || wanted === 0) {
    return (
      <p className="text-sm text-ink-muted">
        {camp.trainers.length === 0 ? "Soustředění nemá žádné trenéry." : "Zatím si nikdo neobjednal lekci."}
      </p>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      <details className="rounded-lg border border-line p-3" open={plan.lessons.length === 0}>
        <summary className="cursor-pointer text-sm font-semibold">Časy lekcí a pravidla</summary>
        <div className="mt-3 grid gap-3">
          <p className="text-sm text-ink-muted">
            Napiš, od kdy do kdy se každý den učí, třeba <strong>9:00–18:00</strong>. Rozdělí se to na lekce kolem oběda,
            seminářů a dalších bloků. Když trenér neučí jen jednu lekci, nastav mu v tabulce „neučí“.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {days.map((day) => {
              const counts = camp.trainers
                .filter((trainer) => trainer.days.includes(day.date))
                .map((trainer) => daySlots(plan.settings, day.date, trainer.id).length);
              const least = Math.min(...counts);
              const most = Math.max(...counts);
              const isSame = counts.length === 0 || (least === day.lessons && most === day.lessons);

              return (
                <label className="field-label" key={day.date}>
                  <span className="capitalize">{formatCampDay(day.date)}</span>
                  <input
                    className="field-input mt-1"
                    onChange={(event) => setting({ windows: { ...plan.settings.windows, [day.date]: event.target.value } })}
                    placeholder="9:00–18:00"
                    value={plan.settings.windows[day.date] ?? ""}
                  />
                  <span className={`mt-1 block text-xs font-normal ${isSame ? "text-ink-soft" : "text-cleanup-ink"}`}>
                    {counts.length === 0
                      ? "Ten den žádný trenér neučí."
                      : `${least === most ? most : `${least}–${most}`} ${plural(most, "lekce", "lekce", "lekcí")} na trenéra`}
                    {isSame ? "" : ` (u soustředění je zadáno ${day.lessons})`}
                  </span>
                </label>
              );
            })}
          </div>
          <div className="grid gap-2">
            <p className="text-sm font-semibold">Sál navíc</p>
            <p className="text-xs text-ink-muted">
              Když je jiný sál volný jen v nějaký den a čas, vyber trenéry, kteří v něm budou učit. Platí i přes oběd a semináře.
              Lekce, které se nevešly, tam dáš tlačítkem „Doplnit, co se nevešlo“.
            </p>
            {(plan.settings.extraHalls ?? []).map((hall, index) => (
              <div className="grid gap-2 rounded-lg border border-line p-3" key={index}>
                <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[9rem_7rem_7rem_minmax(0,1fr)_2.75rem]">
                  <label className="field-label col-span-2 sm:col-span-1">
                    Den
                    <select className="field-input mt-1" onChange={(event) => setHall(index, { date: event.target.value })} value={hall.date}>
                      {days.map((day) => (
                        <option key={day.date} value={day.date}>
                          {formatCampDay(day.date)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field-label">
                    Od
                    <input
                      className="field-input mt-1"
                      onChange={(event) => event.target.value && setHall(index, { from: event.target.value })}
                      type="time"
                      value={hall.from}
                    />
                  </label>
                  <label className="field-label">
                    Do
                    <input
                      className="field-input mt-1"
                      onChange={(event) => event.target.value && setHall(index, { to: event.target.value })}
                      type="time"
                      value={hall.to}
                    />
                  </label>
                  <span className="max-sm:hidden" />
                  <button
                    aria-label="Odebrat sál navíc"
                    className="inline-flex h-11 w-11 items-center justify-center rounded-full text-ink-muted transition hover:bg-busy hover:text-busy-ink max-sm:col-span-2 max-sm:justify-self-end"
                    onClick={() => setting({ extraHalls: (plan.settings.extraHalls ?? []).filter((_, position) => position !== index) })}
                    type="button"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                  <span>Učí:</span>
                  {camp.trainers
                    .filter((trainer) => trainer.days.includes(hall.date))
                    .map((trainer) => {
                      const isOn = hall.trainerIds.includes(trainer.id);

                      return (
                        <button
                          aria-pressed={isOn}
                          className={chipClass(isOn)}
                          key={trainer.id}
                          onClick={() =>
                            setHall(index, {
                              trainerIds: isOn ? hall.trainerIds.filter((id) => id !== trainer.id) : [...hall.trainerIds, trainer.id],
                            })
                          }
                          type="button"
                        >
                          {trainer.name}
                        </button>
                      );
                    })}
                </div>
                {hall.from >= hall.to ? <p className="text-xs text-busy-ink">Konec musí být později než začátek, jinak se neuloží.</p> : null}
                {hall.trainerIds.length === 0 ? <p className="text-xs text-cleanup-ink">Vyber, kdo v sále bude učit.</p> : null}
              </div>
            ))}
            {(plan.settings.extraHalls ?? []).length < maxPlanBreaks ? (
              <div className="flex flex-wrap gap-2">
                <button
                  className={chipClass(false)}
                  onClick={() =>
                    setting({
                      extraHalls: [
                        ...(plan.settings.extraHalls ?? []),
                        { date: days[0]?.date ?? "", from: "18:00", to: "20:00", trainerIds: [] },
                      ],
                    })
                  }
                  type="button"
                >
                  <Plus className="mr-1" size={14} />
                  Sál navíc
                </button>
              </div>
            ) : null}
          </div>
          <div className="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap">
            <Whole label="Délka lekce (min)" max={180} min={15} onChange={(lessonMinutes) => setting({ lessonMinutes })} value={plan.settings.lessonMinutes} />
            <Whole label="Nejvýš za sebou" max={10} min={1} onChange={(maxInRow) => setting({ maxInRow })} value={plan.settings.maxInRow} />
            <Whole
              label="Nejvýš za den"
              max={20}
              min={0}
              onChange={(maxPerDay) => setting({ maxPerDay })}
              placeholder="bez limitu"
              value={plan.settings.maxPerDay}
            />
            <button
              className={`${buttonSecondary} max-sm:px-3`}
              onClick={() =>
                setting({
                  // The suggested times go on over the lunch.
                  breaks: plan.settings.breaks.some((pause) => pause.trainerId === "" && pause.from < "13:30" && pause.to > "12:00")
                    ? plan.settings.breaks
                    : [lunchBreak, ...plan.settings.breaks],
                  windows: suggestWindows(camp, plan.settings.lessonMinutes),
                })
              }
              type="button"
            >
              Navrhnout časy znovu
            </button>
          </div>
          <div className="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap">
            <Time label="Příjezd odpoledne: od" onChange={(arrivalAfternoon) => setting({ arrivalAfternoon })} value={plan.settings.arrivalAfternoon} />
            <Time label="Příjezd večer: od" onChange={(arrivalEvening) => setting({ arrivalEvening })} value={plan.settings.arrivalEvening} />
            <Time label="Odjezd dopoledne: do" onChange={(departureMorning) => setting({ departureMorning })} value={plan.settings.departureMorning} />
            <Time label="Odjezd odpoledne: do" onChange={(departureAfternoon) => setting({ departureAfternoon })} value={plan.settings.departureAfternoon} />
            <Time label="Odjezd večer: do" onChange={(departureEvening) => setting({ departureEvening })} value={plan.settings.departureEvening} />
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input checked={plan.settings.inPairs} className="mt-0.5" onChange={(event) => setting({ inPairs: event.target.checked })} type="checkbox" />
            <span>Dvě lekce u stejného trenéra dávat radši hned za sebou (v limitu „Nejvýš za sebou“)</span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input checked={plan.settings.clubFirst} className="mt-0.5" onChange={(event) => setting({ clubFirst: event.target.checked })} type="checkbox" />
            <span>
              Když lekce nevyjdou na všechny, mají přednost členové TK Koškovi
            </span>
          </label>
        </div>
      </details>

      <CampPlanBlocks camp={camp} hasLessons={plan.lessons.length > 0} onChange={(breaks) => setting({ breaks })} settings={plan.settings} />

      <div className="flex flex-wrap items-center gap-2">
        <button className={buttonPrimary} disabled={isWorking} onClick={() => make(plan.lessons.length > 0 ? seed + 1 : seed)} type="button">
          <Sparkles size={15} />
          {isWorking ? "Pracuju…" : plan.lessons.length > 0 ? "Sestavit znovu" : "Sestavit rozpis"}
        </button>
        {plan.lessons.length > 0 && missing > 0 ? (
          <button
            className={buttonSecondary}
            disabled={isWorking}
            onClick={() => make(seed + 1, true)}
            title="Dá chybějící lekce do volných časů (i do sálu navíc), ostatní lekce nechá, kde jsou"
            type="button"
          >
            <ListPlus size={15} />
            Doplnit, co se nevešlo
          </button>
        ) : null}
        <button className={isDirty ? buttonPrimary : buttonSecondary} disabled={isWorking || !isDirty} onClick={() => void save()} type="button">
          Uložit
        </button>
        {plan.lessons.length > 0 ? (
          <button
            className={buttonSecondary}
            disabled={isWorking}
            onClick={() => void save({ isPublished: !plan.isPublished })}
            type="button"
          >
            {plan.isPublished ? "Skrýt lidem" : "Uložit a zveřejnit lidem"}
          </button>
        ) : null}
        <span className="text-sm text-ink-muted">
          {isDirty ? "Neuloženo. " : ""}
          {plan.isPublished ? "Lidé vidí rozpis v Infu, ale jména až od prvního dne soustředění. Do té doby je u lekcí jen Lekce a svoje jméno vidí každý jen u svých." : "Lidé rozpis zatím nevidí."}
        </span>
      </div>
      {notice ? <p className={`rounded-lg border px-3 py-2 text-sm ${notice.ok ? noticeTone.success : noticeTone.error}`}>{notice.text}</p> : null}

      {plan.lessons.length === 0 ? null : (
        <>
          <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${missing + problems.size === 0 ? noticeTone.success : noticeTone.warning}`}>
            V rozpisu je {wanted - declinedTotal - missing} z {wanted - declinedTotal} lekcí
            {problems.size > 0 ? `, ${problems.size} ${plural(problems.size, "má", "mají", "má")} problém (v tabulce červeně)` : ", nic se nekříží"}.
          </p>
          {unplaced.length > 0 ? (
            <details className="rounded-lg border border-line p-3" open>
              <summary className="cursor-pointer text-sm font-semibold">Nevešlo se ({missing})</summary>
              <ul className="mt-2 grid gap-1 text-sm">
                {unplaced.map((item) => {
                  const person = byId.get(item.registrationId);

                  return (
                    <li key={`${item.registrationId}${item.trainerId}`}>
                      <strong>{person ? planName(person) : ""}</strong> · {trainerName(item.trainerId)} · {item.count}{" "}
                      {plural(item.count, "lekce", "lekce", "lekcí")}
                      <span className="text-ink-muted"> · {item.reason}</span>
                      <button
                        className="ml-2 inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-xs font-semibold text-ink-muted transition hover:bg-subtle hover:text-ink"
                        onClick={() =>
                          change({
                            declined: withDeclined(
                              plan,
                              item.registrationId,
                              item.trainerId,
                              (plan.declined ?? [])
                                .filter((other) => other.registrationId === item.registrationId && other.trainerId === item.trainerId)
                                .reduce((sum, other) => sum + other.count, 0) + item.count,
                            ),
                          })
                        }
                        title="Lekce se zruší: dotyčný ji nedostane a rozpis ji už nebude zkoušet umístit"
                        type="button"
                      >
                        <Ban size={12} /> Nevejde se
                      </button>
                    </li>
                  );
                })}
              </ul>
            </details>
          ) : null}
          {declined.length > 0 ? (
            <details className="rounded-lg border border-line p-3">
              <summary className="cursor-pointer text-sm font-semibold">
                Nedostanou, nevešlo se ({declinedTotal})
              </summary>
              <ul className="mt-2 grid gap-1 text-sm">
                {declined.map((item) => {
                  const person = byId.get(item.registrationId);

                  return (
                    <li className="flex flex-wrap items-center gap-x-2" key={`${item.registrationId}${item.trainerId}`}>
                      <span className="text-ink-muted line-through">
                        <strong>{person ? planName(person) : ""}</strong> · {trainerName(item.trainerId)} · {item.count}{" "}
                        {plural(item.count, "lekce", "lekce", "lekcí")}
                      </span>
                      <button
                        className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-xs font-semibold text-ink-muted transition hover:bg-subtle hover:text-ink"
                        onClick={() => change({ declined: withDeclined(plan, item.registrationId, item.trainerId, 0) })}
                        type="button"
                      >
                        <RotateCcw size={12} /> Vrátit
                      </button>
                    </li>
                  );
                })}
              </ul>
            </details>
          ) : null}
          {outside.length > 0 ? (
            <div className={`rounded-lg border px-3 py-2 text-sm ${noticeTone.warning}`}>
              Mimo nastavené časy: {outside.map((lesson) => `${planName(byId.get(lesson.registrationId) as CampRegistration)} (${formatCampDay(lesson.date)} ${lesson.start}, ${trainerName(lesson.trainerId)})`).join(", ")}. Sestav rozpis znovu, nebo časy vrať.
              <button
                className="ml-2 font-semibold underline"
                onClick={() => change({ lessons: plan.lessons.filter((lesson) => shown.has(slotKey(lesson))) })}
                type="button"
              >
                Odebrat
              </button>
            </div>
          ) : null}
        </>
      )}

      {plan.lessons.length > 0 ? <CampLessonSearch camp={camp} plan={plan} registrations={registrations} /> : null}

      {plan.lessons.length > 0 ? (
        <p className="flex items-start gap-1.5 text-sm text-ink-muted">
          <GripVertical className="mt-0.5 shrink-0" size={15} />
          <span>
            Lekci přetáhni za tečky na jiný čas u stejného trenéra, i na jiný den. Když tam už nějaká je, prohodí se. Místo tažení
            můžeš na tečky jen kliknout a pak vybrat místo.
          </span>
        </p>
      ) : null}

      {movingLesson && move.moving && !move.moving.isDragged ? (
        <div className="fixed inset-x-3 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-xl items-center gap-3 rounded-lg border border-line bg-surface p-3 text-sm shadow-lg">
          <span className="min-w-0 flex-1">
            <strong>{lessonName(movingLesson)}</strong> · {trainerName(movingLesson.trainerId)}
            <span className="block text-xs text-ink-muted">Vyber, kam lekci přesunout, nebo s kým ji prohodit.</span>
          </span>
          <button className={buttonSecondary} onClick={move.stop} type="button">
            Zrušit
          </button>
        </div>
      ) : null}
      {movingLesson && move.pointer ? (
        <div
          className="pointer-events-none fixed z-50 max-w-60 truncate rounded-lg border border-training-line bg-training px-3 py-2 text-sm font-semibold text-training-ink shadow-lg"
          style={{ left: move.pointer.x + 14, top: move.pointer.y + 10 }}
        >
          {lessonName(movingLesson)}
        </div>
      ) : null}

      {days.map((day) => {
        const trainers = camp.trainers.filter((trainer) => trainer.days.includes(day.date));
        const rows = dayRows(camp, plan.settings, day.date);

        return trainers.length === 0 || rows.length === 0 ? null : (
          <section key={day.date}>
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <h3 className="mr-auto text-sm font-bold capitalize">{formatCampDay(day.date)}</h3>
              {plan.lessons.length > 0 ? (
                <>
                  <button className={chipClass(false)} disabled={isWorking} onClick={() => void sheet("download", day.date)} type="button">
                    <ImageDown className="mr-1.5" size={14} />
                    Obrázek
                  </button>
                  <button className={chipClass(false)} disabled={isWorking} onClick={() => void sheet("print", day.date)} type="button">
                    <Printer className="mr-1.5" size={14} />
                    Tisk
                  </button>
                </>
              ) : null}
            </div>
            <div className="overflow-x-auto rounded-lg border border-line">
              <table className="w-full text-sm">
                <thead className="bg-subtle text-left text-xs text-ink-muted">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Čas</th>
                    {trainers.map((trainer) => (
                      <th className="px-2 py-2 font-semibold" key={trainer.id}>
                        {trainer.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((slot, index) => (
                    <tr className={index > 0 && rows[index - 1].end < slot.start ? "border-t-4 border-line" : ""} key={slot.start}>
                      <td className="whitespace-nowrap px-3 py-1.5 font-semibold tabular-nums">
                        {slot.start}–{slot.end}
                      </td>
                      {trainers.map((trainer) => {
                        const place = { ...slot, trainerId: trainer.id };
                        const key = slotKey(place);
                        const lesson = lessonAt.get(key);
                        const issues = problems.get(key) ?? [];
                        const isBlocked = blocked.has(key);

                        // The seminar or the lunch, or a time between the trainer's lessons.
                        if (!shown.has(key)) {
                          const pause = blockAt(plan.settings, day.date, trainer.id, slot.start);

                          return (
                            <td className="min-w-44 bg-subtle px-3 py-1.5 text-xs font-semibold text-ink-muted" key={trainer.id}>
                              {pause?.from === slot.start ? `${pause.title || "Pauza"} do ${pause.to}` : ""}
                            </td>
                          );
                        }

                        return (
                          <td
                            className={`relative min-w-44 px-2 py-1.5 align-top ${move.moving?.key === key ? "opacity-50" : ""}`}
                            data-slot={key}
                            key={trainer.id}
                          >
                            {move.isTarget(key) ? (
                              <button
                                aria-label={`${lesson ? `Prohodit s ${lessonName(lesson)}` : "Přesunout sem"}: ${formatCampDay(day.date)} ${slot.start}`}
                                className={`absolute inset-0.5 z-10 flex items-end justify-end rounded-lg border-2 p-0.5 transition ${
                                  move.over === key ? "border-accent bg-accent/25" : "border-dashed border-accent/50 hover:bg-accent/15"
                                }`}
                                onClick={() => move.drop(key)}
                                type="button"
                              >
                                <span className="rounded bg-accent px-1.5 text-[11px] font-semibold text-white">{lesson ? "prohodit" : "sem"}</span>
                              </button>
                            ) : null}
                            <div className="flex items-center gap-1">
                              {lesson ? (
                                <button
                                  aria-label={`Přesunout nebo prohodit: ${lessonName(lesson)}`}
                                  aria-pressed={move.moving?.key === key}
                                  className="inline-flex h-9 w-6 shrink-0 cursor-grab touch-none select-none items-center justify-center rounded text-ink-soft transition hover:bg-subtle hover:text-ink active:cursor-grabbing"
                                  title="Přetáhni na jiný čas, nebo klikni a vyber místo"
                                  type="button"
                                  {...move.handleProps(key)}
                                >
                                  <GripVertical size={16} />
                                </button>
                              ) : null}
                              <select
                                aria-label={`${formatCampDay(day.date)} ${slot.start}, ${trainer.name}`}
                                className={`h-9 w-full min-w-0 rounded-lg border px-2 text-sm ${
                                  issues.length > 0
                                    ? "border-busy-line bg-busy font-semibold text-busy-ink"
                                    : lesson
                                      ? "border-training-line bg-training font-semibold text-training-ink"
                                      : isBlocked
                                        ? "border-line bg-subtle text-ink-soft"
                                        : "border-line bg-surface text-ink-soft"
                                }`}
                                onChange={(event) => choose(place, event.target.value)}
                                value={isBlocked ? closedValue : lesson ? String(lesson.registrationId) : ""}
                              >
                                <option value="">volno</option>
                                <option value={closedValue}>neučí</option>
                                {lesson && !byId.has(lesson.registrationId) ? (
                                  <option value={lesson.registrationId}>zrušená přihláška</option>
                                ) : null}
                                {registrations
                                  .filter(
                                    (registration) =>
                                      registration.id === lesson?.registrationId ||
                                      registration.lessons.some((wish) => wish.trainerId === trainer.id),
                                  )
                                  .map((registration) => {
                                    const wish = registration.lessons.find((item) => item.trainerId === trainer.id)?.count ?? 0;
                                    const placed = plan.lessons.filter(
                                      (item) => item.registrationId === registration.id && item.trainerId === trainer.id,
                                    ).length;

                                    return (
                                      <option key={registration.id} value={registration.id}>
                                        {planName(registration)}
                                        {registration.id === lesson?.registrationId ? "" : ` (${placed} z ${wish})`}
                                      </option>
                                    );
                                  })}
                              </select>
                              {lesson ? (
                                <button
                                  aria-label={lesson.isLocked ? "Odemknout" : "Zamknout na místě"}
                                  aria-pressed={lesson.isLocked}
                                  className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition hover:bg-subtle ${
                                    lesson.isLocked ? "text-accent" : "text-ink-soft"
                                  }`}
                                  onClick={() => toggleLock(key)}
                                  title={lesson.isLocked ? "Při novém sestavení zůstane" : "Zamknout na místě"}
                                  type="button"
                                >
                                  {lesson.isLocked ? <Lock size={14} /> : <LockOpen size={14} />}
                                </button>
                              ) : null}
                            </div>
                            {issues.length > 0 ? (
                              <p className="mt-0.5 flex items-start gap-1 text-xs text-busy-ink">
                                <TriangleAlert className="mt-0.5 shrink-0" size={12} />
                                {issues.join(", ")}
                              </p>
                            ) : null}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}

      {plan.lessons.length === 0 ? null : (
        <>
          <section>
            <h3 className="mb-1 text-sm font-bold">Po lidech</h3>
            <div className="overflow-x-auto rounded-lg border border-line">
              <table className="w-full text-sm">
                <thead className="bg-subtle text-left text-xs text-ink-muted">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Kdo</th>
                    {days.map((day) => (
                      <th className="whitespace-nowrap px-3 py-2 font-semibold" key={day.date}>
                        {formatCampDay(day.date)}
                      </th>
                    ))}
                    <th className="px-3 py-2 font-semibold">Příjezd, poznámka</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {peopleRows().map((row) => (
                    <tr key={row.id}>
                      <td className="whitespace-nowrap px-3 py-2 align-top font-semibold">{row.name}</td>
                      {row.days.map((lessons, index) => (
                        <td className="px-3 py-2 align-top text-ink-muted" key={days[index].date}>
                          {lessons.map((lesson) => (
                            <span className="block whitespace-nowrap" key={lesson}>
                              {lesson}
                            </span>
                          ))}
                        </td>
                      ))}
                      <td className="min-w-40 px-3 py-2 align-top text-ink-muted">{row.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section>
            <h3 className="text-sm font-bold">Odkaz pro trenéra</h3>
            <p className="mb-2 text-xs text-ink-muted">
              {!savedAt
                ? "Nejdřív rozpis ulož, pak tu bude odkaz pro každého trenéra."
                : `Jen jeho lekce: koho a kdy učí. Trenérovi s účtem ho vyber v poli Účet, rozpis pak najde v aplikaci v Infu. Externímu trenérovi pošli odkaz: otevře se na webu i v aplikaci, bez přihlášení, a každému, kdo odkaz má. Ukazuje vždy naposled uložený rozpis${isDirty ? ", změny teď uložené nejsou" : ""}.`}
            </p>
            {savedAt ? (
              <ul className="divide-y divide-line rounded-lg border border-line">
                {camp.trainers
                  .filter((trainer) => links[trainer.id])
                  .map((trainer) => (
                    <li className="flex flex-wrap items-center gap-2 px-3 py-2" key={trainer.id}>
                      <span className="mr-auto text-sm font-semibold">{trainer.name}</span>
                      <label className="flex items-center gap-2 text-xs text-ink-muted">
                        Účet
                        <select
                          aria-label={`Účet, který uvidí rozpis: ${trainer.name}`}
                          className="field-input h-9 w-44 py-0 text-sm"
                          onChange={(event) => void setAccount(trainer.id, event.target.value)}
                          value={accounts[trainer.id] ?? ""}
                        >
                          <option value="">bez účtu, jen odkaz</option>
                          {trainerAccounts.map((item) => (
                            <option key={item.trainer} value={item.trainer}>
                              {item.name}
                            </option>
                          ))}
                          {accounts[trainer.id] && !trainerAccounts.some((item) => item.trainer === accounts[trainer.id]) ? (
                            <option value={accounts[trainer.id]}>{accounts[trainer.id]}</option>
                          ) : null}
                        </select>
                      </label>
                      <a className={chipClass(false)} href={links[trainer.id]} rel="noreferrer" target="_blank">
                        <ExternalLink className="mr-1.5" size={14} />
                        Otevřít
                      </a>
                      <button
                        className={chipClass(false)}
                        onClick={() =>
                          void navigator.clipboard
                            ?.writeText(links[trainer.id])
                            .then(() => setNotice({ ok: true, text: `Odkaz pro ${trainer.name} je zkopírovaný, můžeš ho poslat.` }))
                            .catch(() => setNotice({ ok: false, text: "Kopírování se nepovedlo." }))
                        }
                        type="button"
                      >
                        <Link2 className="mr-1.5" size={14} />
                        Kopírovat odkaz
                      </button>
                    </li>
                  ))}
              </ul>
            ) : null}
          </section>
          <CampGuests camp={camp} registrations={registrations} savedAt={savedAt} />
          <div className="flex flex-wrap gap-2">
            <button className={buttonSecondary} disabled={isWorking} onClick={() => void sheet("print")} type="button">
              <Printer size={15} />
              Vytisknout všechny dny
            </button>
            <button className={buttonSecondary} disabled={isWorking} onClick={() => void sheet("download")} type="button">
              <FileDown size={15} />
              Stáhnout všechny dny (PDF)
            </button>
            <button
              className={buttonSecondary}
              disabled={isWorking}
              onClick={() => void sheet("nameless")}
              title="U lekcí je místo jména jen Lekce"
              type="button"
            >
              <FileDown size={15} />
              Stáhnout bez jmen (PDF)
            </button>
            <button className={buttonSecondary} onClick={() => onDownload(`${camp.title} rozpis lekcí`, timetableRows())} type="button">
              <Download size={15} />
              Stáhnout rozpis (Excel)
            </button>
            <button
              className={buttonSecondary}
              onClick={() =>
                onDownload(`${camp.title} rozpis po lidech`, [
                  ["Kdo", ...days.map((day) => formatCampDay(day.date)), "Příjezd, poznámka"],
                  ...peopleRows().map((row) => [row.name, ...row.days.map((lessons) => lessons.join(", ")), row.note]),
                ])
              }
              type="button"
            >
              <Download size={15} />
              Stáhnout po lidech
            </button>
            {camp.trainers.map((trainer) => (
              <button
                className={buttonSecondary}
                key={trainer.id}
                onClick={() =>
                  void navigator.clipboard
                    ?.writeText(planText(plan, registrations, trainer.id))
                    .then(() => setNotice({ ok: true, text: `Rozpis pro ${trainer.name} je zkopírovaný, můžeš ho poslat nebo vložit do Rozpisu externího trenéra.` }))
                    .catch(() => setNotice({ ok: false, text: "Kopírování se nepovedlo." }))
                }
                type="button"
              >
                <Copy size={15} />
                Kopírovat text: {trainer.name}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );

  function peopleRows() {
    const current = plan as CampPlan;

    return registrations
      .filter((registration) => registration.lessons.length > 0)
      .map((registration) => ({
        days: days.map((day) =>
          current.lessons
            .filter((lesson) => lesson.registrationId === registration.id && lesson.date === day.date)
            .sort((left, right) => left.start.localeCompare(right.start))
            .map((lesson) => `${lesson.start} ${trainerName(lesson.trainerId)}`),
        ),
        id: registration.id,
        name: planName(registration),
        note: [arrivalText(registration), registration.note].filter(Boolean).join(" · "),
      }));
  }

  function timetableRows() {
    const current = plan as CampPlan;

    return [
      ["Den", "Čas", ...camp.trainers.map((trainer) => trainer.name)],
      ...days.flatMap((day) =>
        dayRows(camp, current.settings, day.date).map((slot) => [
          formatCampDay(day.date),
          `${slot.start}–${slot.end}`,
          ...camp.trainers.map((trainer) => {
            const person = byId.get(lessonAt.get(slotKey({ ...slot, trainerId: trainer.id }))?.registrationId ?? -1);

            const pause = blockAt(current.settings, day.date, trainer.id, slot.start);

            return person ? planName(person) : pause?.from === slot.start && trainer.days.includes(day.date) ? pause.title || "Pauza" : "";
          }),
        ]),
      ),
    ];
  }
}

function Whole({
  label,
  max,
  min,
  onChange,
  placeholder,
  value,
}: {
  label: string;
  max: number;
  min: number;
  onChange: (value: number) => void;
  placeholder?: string;
  value: number;
}) {
  const [text, setText] = useState(value === 0 ? "" : String(value));

  return (
    <label className="field-label sm:w-32">
      {label}
      <input
        className="field-input mt-1"
        inputMode="numeric"
        onBlur={() => {
          const number = Math.min(Math.max(Math.round(Number(text)) || min, min), max);

          setText(number === 0 ? "" : String(number));
          if (number !== value) {
            onChange(number);
          }
        }}
        onChange={(event) => setText(event.target.value)}
        placeholder={placeholder}
        value={text}
      />
    </label>
  );
}

function Time({ label, onChange, value }: { label: string; onChange: (value: string) => void; value: string }) {
  return (
    <label className="field-label sm:w-40">
      {label}
      <input className="field-input mt-1" onChange={(event) => event.target.value && onChange(event.target.value)} type="time" value={value} />
    </label>
  );
}
