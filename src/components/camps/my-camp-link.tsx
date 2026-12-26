import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { formatCampDay, formatCzk, type MyCamp } from "@/lib/camps";

// One of the person's own registrations; leads to its payment.
export function MyCampLink({ item }: { item: MyCamp }) {
  return (
    <Link
      className="flex items-center gap-3 rounded-xl border border-line bg-surface p-4 transition hover:border-accent"
      href={`/soustredeni/platba/${item.token}`}
    >
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{item.title}</span>
        <span className="block text-sm">{item.name}</span>
        <span className="block text-sm text-ink-muted">
          {item.from === item.to ? formatCampDay(item.from) : `${formatCampDay(item.from)} – ${formatCampDay(item.to)}`}
        </span>
      </span>
      <span className={`text-right text-sm font-semibold ${item.paidAt ? "text-free-ink" : "text-ink-muted"}`}>
        {item.cancelledAt
          ? "Zrušená"
          : item.paidAt
            ? "Zaplaceno"
            : item.isAmountOpen
              ? "Částka dohodou"
              : item.amount > 0
                ? `K zaplacení ${formatCzk(item.amount)}`
                : "Přihlášeno"}
      </span>
      <ChevronRight className="shrink-0 text-ink-soft" size={18} />
    </Link>
  );
}
