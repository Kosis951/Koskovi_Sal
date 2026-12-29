import { box, clubPage, dayTitle, header, height, margin, text, width, type DaySheet } from "@/lib/camp-sheet";
import { formatDayKey, rowLabel, type ScheduleDay, type ScheduleRow } from "@/lib/public-schedule";

// The visiting trainer's schedule as pages in the club's colours, A4 on its
// side like the camps' timetable: the days next to each other.
const mostDays = 4;
const gap = 14;
const timeWidth = 92;

const monthDay = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "long", timeZone: "UTC" });
const columnTitle = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", timeZone: "UTC", weekday: "long" });
const atNoon = (key: string) => new Date(`${key}T12:00:00Z`);
const capital = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

// "5.–7. listopadu 2027", one day with its weekday.
function rangeText(keys: string[]) {
  const [from, to] = [keys[0], keys.at(-1) as string];

  if (from === to) {
    return capital(dayTitle.format(atNoon(from)));
  }

  const year = to.slice(0, 4);
  const start = from.slice(0, 7) === to.slice(0, 7) ? `${Number(from.slice(8))}.` : monthDay.format(atNoon(from));

  return `${start}${from.slice(0, 4) === year ? "" : ` ${from.slice(0, 4)}`} – ${monthDay.format(atNoon(to))} ${year}`;
}

const tones: Record<ScheduleRow["kind"], { fill: string; ink: string }> = {
  break: { fill: "#eef4f8", ink: "#4f6b7e" },
  free: { fill: "#ffffff", ink: "#8198a8" },
  group: { fill: "#e1ddf9", ink: "#3c3489" },
  lesson: { fill: "#cfeafb", ink: "#003758" },
  note: { fill: "#ffffff", ink: "#4f6b7e" },
};

export function scheduleSheets(
  title: string,
  days: ScheduleDay[],
  { fontCss = "", isNameless = false, now = new Date() }: { fontCss?: string; isNameless?: boolean; now?: Date } = {},
): DaySheet[] {
  const dated = days.filter((day) => day.dateKey && day.rows.length > 0);
  // Five days are three and two, not four and one.
  const pages = Math.ceil(dated.length / mostDays);
  const perPage = Math.ceil(dated.length / Math.max(pages, 1));

  return Array.from({ length: pages }, (_, page) => {
    const shown = dated.slice(page * perPage, (page + 1) * perPage);
    const keys = shown.map((day) => day.dateKey as string);
    const columnWidth = (width - 2 * margin - gap * (shown.length - 1)) / shown.length;
    const headY = header + 14;
    const top = headY + 34 + 8;
    // The longest day decides, so that the rows are the same in all of them.
    const rowHeight = Math.min((height - 40 - top) / Math.max(...shown.map((day) => day.rows.length)), 46);
    const cell = rowHeight - Math.min(5, rowHeight * 0.14);
    const parts: string[] = [];

    shown.forEach((day, index) => {
      const x = margin + index * (columnWidth + gap);

      parts.push(
        box(x, headY, columnWidth, 34, "#003758"),
        text(capital(columnTitle.format(atNoon(keys[index]))), {
          anchor: "middle",
          color: "#ffffff",
          size: 15,
          weight: 700,
          width: columnWidth - 16,
          x: x + columnWidth / 2,
          y: headY + 22.5,
        }),
      );

      day.rows.forEach((row, position) => {
        const y = top + position * rowHeight;
        const { fill, ink } = tones[row.kind];
        const middle = (size: number) => y + cell / 2 + size * 0.35;

        if (row.kind === "note") {
          parts.push(text(row.text, { color: ink, size: 12, width: columnWidth - 8, x: x + 4, y: middle(12) }));
          return;
        }

        const name = row.kind === "lesson" && isNameless ? "Lekce" : rowLabel(row) || "–";
        const size = Math.min(row.kind === "lesson" || row.kind === "group" ? 15 : 13, cell * 0.62);
        const nameX = x + 14 + timeWidth;
        const nameWidth = columnWidth - 24 - timeWidth;
        // A couple with long names: one below the other.
        const pair = name.split(" / ");
        const isPair = pair.length === 2 && cell >= 30 && name.length * 0.58 * 12 > nameWidth;

        parts.push(
          row.kind === "free"
            ? box(x + 0.5, y + 0.5, columnWidth - 1, cell - 1, fill, 'stroke="#c3d5e1" stroke-dasharray="4 4"')
            : box(x, y, columnWidth, cell, fill),
          ...(row.kind === "lesson"
            ? [`<path d="M${(x + 8).toFixed(1)} ${y.toFixed(1)}a8 8 0 0 0-8 8v${Math.max(cell - 16, 0).toFixed(1)}a8 8 0 0 0 8 8z" fill="#008fcc"/>`]
            : []),
          text(`${row.start}–${row.end}`, {
            color: row.kind === "lesson" ? "#014d76" : ink,
            size: Math.min(13, cell * 0.6),
            weight: 700,
            width: timeWidth,
            x: x + 16,
            y: middle(Math.min(13, cell * 0.6)),
          }),
          ...(isPair
            ? [
                text(`${pair[0]} /`, { color: ink, size: 12.5, width: nameWidth, x: nameX, y: y + cell / 2 - 2 }),
                text(pair[1], { color: ink, size: 12.5, width: nameWidth, x: nameX, y: y + cell / 2 + 12 }),
              ]
            : [text(name, { color: ink, size, width: nameWidth, x: nameX, y: middle(size) })]),
        );
      });
    });

    return {
      date: keys[0],
      height,
      label: keys.length === 1 ? formatDayKey(keys[0]) : `${formatDayKey(keys[0])} – ${formatDayKey(keys.at(-1) as string)}`,
      svg: clubPage(parts, { fontCss, key: keys[0], now, place: "", small: rangeText(keys), title }),
      width,
    };
  });
}
