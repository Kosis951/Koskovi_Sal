"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { chipClass } from "@/components/ui/styles";
import { blockDays, isBlockShown, lunchBreak, maxPlanBreaks, newBlock, withDays, type PlanBreak, type PlanSettings } from "@/lib/camp-plan";
import { formatCampDay, sortedDays, type Camp } from "@/lib/camps";

// What else is in the camp's timetable than the lessons: seminars, a movement
// class, the lunch or anything with a name of its own.
export function CampPlanBlocks({
  camp,
  hasLessons,
  onChange,
  settings,
}: {
  camp: Camp;
  hasLessons: boolean;
  onChange: (breaks: PlanBreak[]) => void;
  settings: PlanSettings;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const { breaks } = settings;
  const days = sortedDays(camp);

  function set(index: number, next: Partial<PlanBreak>) {
    onChange(breaks.map((pause, position) => (position === index ? { ...pause, ...next } : pause)));
  }

  // Another day, or without it; the last one stays.
  function toggleDay(index: number, date: string) {
    const chosen = blockDays(breaks[index]);
    const next = chosen.includes(date) ? chosen.filter((day) => day !== date) : [...chosen, date];

    if (next.length > 0) {
      onChange(breaks.map((pause, position) => (position === index ? withDays(pause, next) : pause)));
    }
  }

  function add(pause: PlanBreak) {
    onChange([...breaks, pause]);
    setIsOpen(true);
  }

  return (
    <section className="grid gap-3 rounded-lg border border-line p-3">
      <div>
        <h3 className="text-sm font-semibold">Přidat do rozpisu</h3>
        <p className="text-xs text-ink-muted">
          Lekce se rozdělí kolem bloků.{hasLessons ? " Po přidání nebo změně bloku klikni na „Sestavit znovu“." : ""}
        </p>
      </div>
      {breaks.length < maxPlanBreaks ? (
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["Seminář", () => newBlock(camp, settings, "seminar")],
              ["Pohybovka", () => newBlock(camp, settings, "movement")],
              ["Vlastní blok", () => newBlock(camp, settings, "custom")],
              ["Oběd nebo pauza", () => lunchBreak],
            ] as const
          ).map(([label, make]) => (
            <button className={chipClass(false)} key={label} onClick={() => add(make())} type="button">
              <Plus className="mr-1" size={14} />
              {label}
            </button>
          ))}
        </div>
      ) : null}
      {breaks.length > 0 ? (
        <details onToggle={(event) => setIsOpen(event.currentTarget.open)} open={isOpen}>
          <summary className="cursor-pointer text-sm font-semibold">Bloky v rozpisu ({breaks.length})</summary>
          <div className="mt-2 grid gap-2">
            <p className="text-xs text-ink-muted">
              Když má blok jeden trenér, ostatní dál učí. Když na něm mají být všichni, zvol „všichni“. Kdo má mezitím učit ve
              druhém sále, toho vyber pod blokem. Dnů můžeš označit víc.
            </p>
            {breaks.map((pause, index) => (
              <div
                className="grid grid-cols-2 items-end gap-2 rounded-lg border border-line p-3 sm:grid-cols-[minmax(0,1fr)_9rem_7rem_7rem_2.75rem]"
                key={index}
              >
                <label className="field-label max-sm:col-span-2">
                  Název
                  <input
                    // A new block of one's own: its name first.
                    autoFocus={pause.title === ""}
                    className="field-input mt-1"
                    maxLength={40}
                    onChange={(event) => set(index, { title: event.target.value })}
                    placeholder="Třeba Focení"
                    value={pause.title}
                  />
                </label>
                <label className="field-label">
                  Kdo
                  <select className="field-input mt-1" onChange={(event) => set(index, { trainerId: event.target.value })} value={pause.trainerId}>
                    <option value="">všichni</option>
                    {camp.trainers.map((trainer) => (
                      <option key={trainer.id} value={trainer.id}>
                        {trainer.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field-label max-sm:order-2">
                  Od
                  <input
                    className="field-input mt-1"
                    onChange={(event) => event.target.value && set(index, { from: event.target.value })}
                    type="time"
                    value={pause.from}
                  />
                </label>
                <label className="field-label max-sm:order-2">
                  Do
                  <input
                    className="field-input mt-1"
                    onChange={(event) => event.target.value && set(index, { to: event.target.value })}
                    type="time"
                    value={pause.to}
                  />
                </label>
                <button
                  aria-label={`Odebrat ${pause.title || "blok"}`}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full text-ink-muted transition hover:bg-busy hover:text-busy-ink max-sm:order-1 max-sm:justify-self-end"
                  onClick={() => onChange(breaks.filter((_, position) => position !== index))}
                  type="button"
                >
                  <Trash2 size={16} />
                </button>
                <div className="order-3 col-span-full flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                  <span>Dny:</span>
                  <button
                    aria-pressed={pause.date === ""}
                    className={chipClass(pause.date === "")}
                    onClick={() => onChange(breaks.map((item, position) => (position === index ? withDays(item, []) : item)))}
                    type="button"
                  >
                    každý den
                  </button>
                  {days.map((day) => {
                    const isOn = blockDays(pause).includes(day.date);

                    return (
                      <button aria-pressed={isOn} className={chipClass(isOn)} key={day.date} onClick={() => toggleDay(index, day.date)} type="button">
                        {formatCampDay(day.date)}
                      </button>
                    );
                  })}
                </div>
                {pause.trainerId === "" && camp.trainers.length > 1 ? (
                  <div className="order-3 col-span-full flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                    <span>Během něj ve druhém sále učí:</span>
                    {camp.trainers.map((trainer) => {
                      const isOn = pause.teaching?.includes(trainer.id) ?? false;

                      return (
                        <button
                          aria-pressed={isOn}
                          className={chipClass(isOn)}
                          key={trainer.id}
                          onClick={() =>
                            set(index, {
                              teaching: isOn
                                ? (pause.teaching ?? []).filter((id) => id !== trainer.id)
                                : [...(pause.teaching ?? []), trainer.id],
                            })
                          }
                          type="button"
                        >
                          {trainer.name}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
                {pause.from >= pause.to ? (
                  <p className="order-3 col-span-full text-xs text-busy-ink">Konec musí být později než začátek, jinak se neuloží.</p>
                ) : pause.title.trim() === "" ? (
                  <p className="order-3 col-span-full text-xs text-cleanup-ink">Napiš název, jinak se v rozpisu ukáže jako Pauza.</p>
                ) : !isBlockShown(camp, settings, pause) ? (
                  <p className="order-3 col-span-full text-xs text-cleanup-ink">
                    V rozpisu se neukáže: trenér tam ten den není, všichni během něj učí, nebo je mimo čas soustředění.
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        </details>
      ) : null}
    </section>
  );
}
