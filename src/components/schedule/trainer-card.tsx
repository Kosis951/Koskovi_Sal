import { CalendarDays } from "lucide-react";
import { formatDayKey, scheduleTrainer, type ScheduleDay } from "@/lib/public-schedule";

export type TrainerCardItem = { days: ScheduleDay[]; id: number; isDraft: boolean; title: string };

function dates(days: ScheduleDay[]) {
  const keys = days.flatMap((day) => day.dateKey ?? []).sort();
  const first = keys[0];
  const last = keys.at(-1);

  return !first || !last ? "" : first === last ? formatDayKey(first) : `${formatDayKey(first)} – ${formatDayKey(last)}`;
}

// Whose lessons these are, big and in the club's colours. More visiting
// trainers at once: one card each, the shown one coloured.
export function TrainerCards({
  items,
  onPick,
  selectedId,
}: {
  items: TrainerCardItem[];
  onPick: (id: number) => void;
  selectedId: number | undefined;
}) {
  const hasMore = items.length > 1;

  return (
    <div className="grid gap-2">
      {hasMore ? <p className="font-semibold">Vyber trenéra</p> : null}
      <div
        aria-label={hasMore ? "Trenér" : undefined}
        className={hasMore ? "grid gap-2 sm:grid-cols-2" : ""}
        role={hasMore ? "tablist" : undefined}
      >
        {items.map((item) => {
          const { detail, name } = scheduleTrainer(item.title);
          const isOn = !hasMore || item.id === selectedId;
          const muted = isOn ? "text-white/85" : "text-ink-muted";
          const when = dates(item.days);
          const content = (
            <>
              <span className={`block text-xs font-semibold uppercase tracking-[0.14em] ${muted}`}>
                Externí trenér{item.isDraft ? " (koncept)" : ""}
              </span>
              <span className={`mt-1 block break-words font-black leading-tight ${hasMore ? "text-2xl" : "text-3xl sm:text-4xl"}`}>{name}</span>
              {detail || when ? (
                <span className={`mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-semibold ${muted}`}>
                  {when ? (
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarDays size={16} />
                      {when}
                    </span>
                  ) : null}
                  {detail ? <span>{detail}</span> : null}
                </span>
              ) : null}
            </>
          );
          const tone = isOn ? "bg-brand-gradient bg-header text-white" : "border border-line-strong bg-surface text-ink transition hover:border-accent";

          return hasMore ? (
            <button
              aria-selected={isOn}
              className={`rounded-2xl px-5 py-4 text-left ${tone}`}
              key={item.id}
              onClick={() => onPick(item.id)}
              role="tab"
              type="button"
            >
              {content}
            </button>
          ) : (
            <h1 className={`rounded-2xl px-5 py-5 ${tone}`} key={item.id}>
              {content}
            </h1>
          );
        })}
      </div>
    </div>
  );
}
