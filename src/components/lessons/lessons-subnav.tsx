"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { HeaderSession } from "@/components/ui/app-header";
import { can } from "@/lib/permissions";

type Section = "camps" | "schedule" | "trainers";

// Asked once per page load: whether there is a camp to register for.
let campsRequest: Promise<boolean> | null = null;

function hasCamps() {
  campsRequest ??= fetch("/api/soustredeni")
    .then((response) => (response.ok ? response.json() : null))
    .then((data: { camps?: unknown[]; mine?: unknown[] } | null) =>
      (data?.camps?.length ?? 0) + (data?.mine?.length ?? 0) > 0,
    )
    .catch(() => false);

  return campsRequest;
}

// Inside Lekce: the club's trainers, the visiting trainer's schedule and, when
// registrations are open, the camps. An account without lessons does not see
// the trainers.
export function LessonsSubnav({ active, session }: { active: Section; session: HeaderSession }) {
  const [showsCamps, setShowsCamps] = useState(active === "camps");
  const seesTrainers = !session?.username || can.seeLessons(session);

  useEffect(() => {
    let isCancelled = false;

    void hasCamps().then((has) => {
      if (!isCancelled && has) {
        setShowsCamps(true);
      }
    });

    return () => {
      isCancelled = true;
    };
  }, []);

  const items: Array<{ href: string; label: string; section: Section }> = [
    ...(seesTrainers ? [{ href: "/lekce", label: "Trenéři", section: "trainers" as const }] : []),
    { href: "/rozpis", label: "Externí trenér", section: "schedule" },
    ...(showsCamps ? [{ href: "/soustredeni", label: "Soustředění", section: "camps" as const }] : []),
  ];

  if (items.length < 2) {
    return null;
  }

  return (
    <nav
      aria-label="Lekce"
      className={`flex w-full gap-1 rounded-full border border-line bg-surface p-1 ${items.length > 2 ? "max-w-xl" : "max-w-md"}`}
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
