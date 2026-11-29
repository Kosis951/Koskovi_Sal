import Link from "next/link";
import type { HeaderSession } from "@/components/ui/app-header";
import { can } from "@/lib/permissions";

// Inside Lekce: the club's trainers, or the visiting trainer's schedule. An
// account without lessons has only the schedule, so there is nothing to switch.
export function LessonsSubnav({ active, session }: { active: "schedule" | "trainers"; session: HeaderSession }) {
  if (session?.username && !can.seeLessons(session)) {
    return null;
  }

  const itemClass = (isActive: boolean) =>
    `flex h-10 flex-1 items-center justify-center rounded-full px-4 text-sm font-semibold transition ${
      isActive ? "bg-brand-gradient bg-header text-white shadow-sm" : "text-ink-muted hover:text-ink"
    }`;

  return (
    <nav
      aria-label="Lekce"
      className="flex w-full max-w-md gap-1 rounded-full border border-line bg-surface p-1"
    >
      <Link aria-current={active === "trainers" ? "page" : undefined} className={itemClass(active === "trainers")} href="/lekce">
        Trenéři
      </Link>
      <Link aria-current={active === "schedule" ? "page" : undefined} className={itemClass(active === "schedule")} href="/rozpis">
        Externí trenér
      </Link>
    </nav>
  );
}
