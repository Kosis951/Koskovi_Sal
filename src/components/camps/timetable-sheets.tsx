"use client";

import { useEffect, useRef } from "react";
import type { DaySheet } from "@/lib/camp-sheet";
import { findWords } from "@/lib/camp-timetable";

// The days as they are in the PDF; the lessons of the person looked for stand
// out (.timetable-sheet in globals.css).
export function TimetableSheets({ query, sheets }: { query: string; sheets: DaySheet[] }) {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const lessons = [...(root.current?.querySelectorAll("[data-lesson]") ?? [])];
    const text = (lesson: Element) => lesson.getAttribute("data-lesson") ?? "";
    const words = findWords(lessons.map(text), query);

    for (const lesson of lessons) {
      lesson.toggleAttribute("data-found", words !== null && words.every((word) => text(lesson).includes(word)));
    }

    root.current?.toggleAttribute("data-searching", words !== null);

    // On a phone the sheet is wider than the screen.
    for (const found of root.current?.querySelectorAll(".timetable-sheet") ?? []) {
      const lesson = found.querySelector("[data-found]");

      if (lesson) {
        const left = lesson.getBoundingClientRect().left - found.getBoundingClientRect().left;

        found.scrollLeft += left - found.clientWidth / 3;
      }
    }
  }, [query, sheets]);

  return (
    <div className="grid grid-cols-1 gap-4" ref={root}>
      {sheets.map((sheet) => (
        <div
          className="timetable-sheet overflow-x-auto rounded-xl border border-line bg-white"
          // Drawn by our server (camp-sheet.ts), with the names escaped.
          dangerouslySetInnerHTML={{ __html: sheet.svg }}
          key={sheet.date}
        />
      ))}
    </div>
  );
}
