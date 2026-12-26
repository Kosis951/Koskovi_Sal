"use client";

import { Search, X } from "lucide-react";
import { useState } from "react";
import { declinedCount, planName, type CampPlan, type PlanLesson } from "@/lib/camp-plan";
import { formatCampDay, plural, type Camp, type CampRegistration } from "@/lib/camps";

const fold = (value: string) => value.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase().trim();

type Found = { key: string; kind: string; lessons: Array<PlanLesson & { with: string }>; name: string; note: string };

// Whose lessons are when: by the trainer or by the dancer.
export function CampLessonSearch({ camp, plan, registrations }: { camp: Camp; plan: CampPlan; registrations: CampRegistration[] }) {
  const [query, setQuery] = useState("");
  const words = fold(query).split(/\s+/).filter(Boolean);
  const isMatch = (...names: string[]) => {
    const all = fold(names.join(" "));

    return words.every((word) => all.includes(word));
  };
  const byId = new Map(registrations.map((registration) => [registration.id, registration]));
  const inOrder = (left: PlanLesson, right: PlanLesson) => left.date.localeCompare(right.date) || left.start.localeCompare(right.start);
  const count = (number: number) => `${number} ${plural(number, "lekce", "lekce", "lekcí")}`;

  const found: Found[] =
    words.length === 0
      ? []
      : [
          ...camp.trainers
            .filter((trainer) => isMatch(trainer.name))
            .map((trainer) => {
              const lessons = plan.lessons
                .filter((lesson) => lesson.trainerId === trainer.id && byId.has(lesson.registrationId))
                .sort(inOrder)
                .map((lesson) => ({ ...lesson, with: planName(byId.get(lesson.registrationId) as CampRegistration) }));

              return { key: trainer.id, kind: "trenér", lessons, name: trainer.name, note: count(lessons.length) };
            }),
          ...registrations
            .filter((person) => person.lessons.length > 0 && isMatch(person.firstName, person.lastName, person.partnerName))
            .map((person) => {
              const lessons = plan.lessons
                .filter((lesson) => lesson.registrationId === person.id)
                .sort(inOrder)
                .map((lesson) => ({ ...lesson, with: camp.trainers.find((trainer) => trainer.id === lesson.trainerId)?.name ?? "" }));
              const wanted = person.lessons.reduce((sum, lesson) => sum + lesson.count, 0);
              const declined = person.lessons.reduce((sum, lesson) => sum + declinedCount(plan, person.id, lesson.trainerId), 0);

              return {
                key: String(person.id),
                kind: person.isCouple ? "pár" : "tanečník",
                lessons,
                name: person.isCouple && person.partnerName ? `${person.firstName} ${person.lastName} / ${person.partnerName}` : planName(person),
                note: `${lessons.length} z ${count(wanted)}${declined > 0 ? `, ${declined}× se nevejde` : ""}`,
              };
            }),
        ];

  return (
    <section>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" size={16} />
        <input
          aria-label="Hledat lekce podle trenéra nebo tanečníka"
          className="field-input"
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Hledat lekce podle trenéra nebo tanečníka"
          style={{ paddingLeft: "2.25rem", paddingRight: "2.75rem" }}
          type="text"
          value={query}
        />
        {query ? (
          <button
            aria-label="Smazat hledání"
            className="absolute right-1 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-ink-muted transition hover:bg-subtle"
            onClick={() => setQuery("")}
            type="button"
          >
            <X size={16} />
          </button>
        ) : null}
      </div>
      {words.length > 0 && found.length === 0 ? <p className="mt-2 text-sm text-ink-muted">Nikoho takového v rozpisu není.</p> : null}
      {found.length > 0 ? (
        <div className="mt-2 grid items-start gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {found.map((item) => (
            <div className="rounded-lg border border-line bg-surface p-3" key={`${item.kind}${item.key}`}>
              <p className="font-semibold">{item.name}</p>
              <p className="text-xs text-ink-muted">
                {item.kind} · {item.note}
              </p>
              {[...new Set(item.lessons.map((lesson) => lesson.date))].map((date) => (
                <div className="mt-2" key={date}>
                  <p className="text-xs font-bold capitalize text-ink-muted">{formatCampDay(date)}</p>
                  <ul className="text-sm">
                    {item.lessons
                      .filter((lesson) => lesson.date === date)
                      .map((lesson) => (
                        <li className="flex gap-2" key={`${lesson.start}${lesson.trainerId}`}>
                          <span className="shrink-0 font-semibold tabular-nums">
                            {lesson.start}–{lesson.end}
                          </span>
                          <span className="min-w-0">{lesson.with}</span>
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
