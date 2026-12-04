"use client";

import Link from "next/link";
import type { HeaderSession } from "@/components/ui/app-header";
import { marketPath } from "@/lib/lesson-market";
import { can } from "@/lib/permissions";

type Section = "schedule" | "trainers" | "market";

// Inside Lekce: the club's trainers and the visiting trainer's schedule. An
// account without lessons does not see the trainers.
export function LessonsSubnav({ active, session }: { active: Section; session: HeaderSession }) {
  const seesTrainers = !session?.username || can.seeLessons(session);

  const items: Array<{ href: string; label: string; section: Section }> = [
    ...(seesTrainers ? [{ href: "/lekce", label: "Trenéři", section: "trainers" as const }] : []),
    { href: "/rozpis", label: "Externí trenér", section: "schedule" },
    ...(session?.username && seesTrainers ? [{ href: marketPath, label: "Burza", section: "market" as const }] : []),
  ];

  if (items.length < 2) {
    return null;
  }

  return (
    <nav
      aria-label="Lekce"
      className="flex w-full max-w-md gap-1 rounded-full border border-line bg-surface p-1"
    >
      {items.map(({ href, label, section }) => {
        const isActive = section === active;

        return (
          <Link
            aria-current={isActive ? "page" : undefined}
            className={`flex h-10 min-w-0 flex-1 items-center justify-center whitespace-nowrap rounded-full px-2 text-sm font-semibold transition sm:px-4 ${
              isActive ? "bg-brand-gradient bg-header text-white shadow-sm" : "text-ink-muted hover:text-ink"
            }`}
            href={href}
            key={section}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
