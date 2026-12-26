import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { formatCampDay, type CampTeaching } from "@/lib/camps";

// A camp where the person teaches; leads to their lessons there.
export function TeachingLink({ item }: { item: CampTeaching }) {
  return (
    <Link
      className="flex items-center gap-3 rounded-xl border border-line bg-surface p-4 transition hover:border-accent"
      href={`/soustredeni/trener/${item.token}`}
    >
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{item.title}</span>
        <span className="block text-sm text-ink-muted">
          {item.from === item.to ? formatCampDay(item.from) : `${formatCampDay(item.from)} – ${formatCampDay(item.to)}`}
        </span>
      </span>
      <span className="text-right text-sm font-semibold text-ink-muted">Koho a kdy učím</span>
      <ChevronRight className="shrink-0 text-ink-soft" size={18} />
    </Link>
  );
}
