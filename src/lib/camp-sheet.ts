import { blockAt, dayRows, daySlots, isInOtherHall, isRest, planName, slotKey, type CampPlan, type PlanBreak } from "@/lib/camp-plan";
import { fold } from "@/lib/camp-timetable";
import { sortedDays, type Camp, type CampRegistration } from "@/lib/camps";

// The timetable of one day as a picture in the club's colours, an A4 page on
// its side to hang up, print or send. An SVG with everything inside, so that the web, the
// iPhone and the Windows app show the same one.
// `label`: what is on it, where one page has more days.
export type DaySheet = { date: string; height: number; label?: string; svg: string; width: number };

type SheetCamp = Pick<Camp, "days" | "place" | "title" | "trainers">;
type SheetPerson = Pick<CampRegistration, "firstName" | "id" | "isCouple" | "lastName" | "partnerName">;

// A little less than A4: rounding must not spill onto another page.
export const width = 1123;
export const height = 791;
export const margin = 36;
// The strip in the club's colours at the top.
export const header = 92;
const timeWidth = 74;
const gap = 6;

const logo =
  "M25.88,7.69c.06-4.05-3.31-7.29-7.76-7.21-4.46-.08-7.82,3.16-7.76,7.21-.06,4.05,3.3,7.25,7.76,7.17,4.45.08,7.82-3.12,7.76-7.17M24.61,26.64l13.41-4.61-3.54-9.2L0,24.69l3.55,9.2,9.87-3.39v30.54h11.2V26.64ZM58.46,7.69c.06-4.05-3.31-7.29-7.76-7.21-4.46-.08-7.82,3.16-7.76,7.21-.06,4.05,3.31,7.25,7.76,7.17,4.45.08,7.82-3.12,7.76-7.17M68.82,61.03l-17.64-21.34,16.99-21.22h-13.26l-12.81,16.36h-3.8v-10.51l-11.2,3.94v32.78h0s11.2,0,11.2,0h0v-16.48h3.67l13.2,16.48h13.65ZM106.86,39.69l16.99-21.21h-13.26l-12.81,16.35h-3.8v-16.35h-11.2v42.55h11.2v-16.47h3.67l13.19,16.47h13.64l-17.63-21.34ZM159.11,39.82c0,7.11-4.89,12.1-12.16,12.1s-12.16-4.99-12.16-12.1,4.89-12.22,12.16-12.22,12.16,5.11,12.16,12.22M170.83,39.82c.19-12.46-10.17-22.43-23.87-22.19-13.71-.24-24.07,9.73-23.87,22.19-.19,12.46,10.17,22.31,23.87,22.07,13.71.24,24.07-9.6,23.87-22.07M199.14,14.35l9.39-10.4h-10.75l-3.99,4.68-3.99-4.68h-10.75l9.4,10.4h10.68ZM187.17,30.33c0-1.95,2.06-3.28,6.24-3.28s7.79,1.4,10.55,4.25l7.59-5.9c-3.28-4.86-9.85-7.78-18.08-7.78-11,0-17.63,5.29-17.63,12.95,0,6.26,4.31,10.64,12.81,12.58l7.27,1.64c4.12.91,5.47,2.07,5.47,3.83,0,2.37-2.19,3.77-6.5,3.77-5.21,0-9.78-2.07-12.61-5.65l-7.59,5.84c3.35,5.84,10.75,9.3,19.82,9.3,11.39,0,18.21-5.59,18.21-13.8,0-6.32-3.99-10.58-12.23-12.46l-7.53-1.7c-4.38-.97-5.79-2.07-5.79-3.59M242.83,39.69l16.99-21.21h-13.26l-12.81,16.35h-3.8v-16.35h-11.2v42.55h11.2v-16.47h3.67l13.19,16.47h13.64l-17.63-21.34ZM295.08,39.82c0,7.11-4.89,12.1-12.16,12.1s-12.16-4.99-12.16-12.1,4.89-12.22,12.16-12.22,12.16,5.11,12.16,12.22M306.79,39.82c.19-12.46-10.17-22.43-23.87-22.19-13.71-.24-24.07,9.73-23.87,22.19-.19,12.46,10.17,22.31,23.87,22.07,13.71.24,24.07-9.6,23.87-22.07M336.39,61.03l16.02-42.55h-12.03l-10.49,30.09-10.49-30.09h-12.03l16.02,42.55h13ZM368.5,18.48h-11.2v42.55h11.2V18.48Z";
const emblem =
  "M26.65,7.43C26.71,3.26,23.24-.07,18.66,0c-4.59-.08-8.06,3.25-7.99,7.43-.06,4.17,3.4,7.47,7.99,7.38,4.59.08,8.06-3.22,7.99-7.38M25.34,26.95l13.81-4.75-3.65-9.47L0,24.94l3.65,9.47,10.16-3.49v31.44h11.53V26.95ZM60.2,7.43C60.27,3.26,56.8-.07,52.21,0c-4.59-.08-8.05,3.25-7.99,7.43-.06,4.17,3.4,7.47,7.99,7.38,4.59.08,8.06-3.22,7.99-7.38M70.87,62.36l-18.16-21.98,17.5-21.85h-13.65l-13.19,16.84h-3.91v-10.82l-11.53,4.06v33.75h11.53v-16.97h3.78l13.59,16.97h14.05Z";

export const dayTitle = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "long", timeZone: "UTC", weekday: "long", year: "numeric" });
const madeOn = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", timeZone: "Europe/Prague", year: "numeric" });

const escape = (value: string) =>
  value.replace(/[&<>"]/g, (char) => ({ '"': "&quot;", "&": "&amp;", "<": "&lt;", ">": "&gt;" })[char] as string);

// The text no wider than the place for it: smaller first, then shortened.
export function text(
  value: string,
  { anchor = "start", color, size, weight = 600, width, x, y }: {
    anchor?: "end" | "middle" | "start";
    color: string;
    size: number;
    weight?: 600 | 700;
    width: number;
    x: number;
    y: number;
  },
) {
  const letter = 0.58;
  const fitted = Math.max(Math.min(size, width / (value.length * letter)), Math.min(size, 9));
  const most = Math.max(Math.floor(width / (fitted * letter) + 0.01), 1);
  const shown = value.length > most ? `${value.slice(0, Math.max(most - 1, 1)).trimEnd()}…` : value;

  return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${fitted.toFixed(1)}" font-weight="${weight}" fill="${color}" text-anchor="${anchor}">${escape(shown)}</text>`;
}

export const box = (x: number, y: number, width: number, height: number, fill: string, more = "") =>
  `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${width.toFixed(1)}" height="${height.toFixed(1)}" rx="8" fill="${fill}" ${more}/>`;

// The whole page: the strip with the club's logo and two lines (what it is,
// large the title), `parts` and the line at the bottom. `key` is unique among
// the pages shown together.
export function clubPage(
  parts: string[],
  { fontCss, key, now, place, small, title }: { fontCss: string; key: string; now: Date; place: string; small: string; title: string },
) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="'BR Firma', 'Segoe UI', -apple-system, Roboto, Arial, sans-serif">` +
    `<defs><style>${fontCss}</style><linearGradient id="club-${key}" x1="0" y1="0" x2="1" y2="0.35"><stop offset="0" stop-color="#003758"/><stop offset="0.48" stop-color="#014d76"/><stop offset="1" stop-color="#008fcc"/></linearGradient></defs>` +
    [
      `<rect width="${width}" height="${height}" fill="#ffffff"/>`,
      `<rect width="${width}" height="${header}" fill="url(#club-${key})"/>`,
      `<svg x="0" y="0" width="${width}" height="${header}"><path d="${emblem}" fill="#ffffff" fill-opacity="0.07" transform="translate(${width - 330} -26) scale(3.1)"/></svg>`,
      `<path d="${logo}" fill="#ffffff" transform="translate(${width - margin - 176} 31) scale(0.4776)"/>`,
      text(small, { color: "#afdff9", size: 15, width: width - 2 * margin - 200, x: margin, y: 35 }),
      text(title, { color: "#ffffff", size: 29, weight: 700, width: width - 2 * margin - 200, x: margin, y: 68 }),
      ...parts,
      `<rect x="${margin}" y="${height - 34}" width="${width - 2 * margin}" height="1" fill="#dbe6ee"/>`,
      text(["TK Koškovi", place].filter(Boolean).join(" · "), { color: "#4f6b7e", size: 11, width: width / 2, x: margin, y: height - 15 }),
      text(`Rozpis k ${madeOn.format(now)}`, { anchor: "end", color: "#4f6b7e", size: 11, width: width / 3, x: width - margin, y: height - 15 }),
    ].join("") +
    "</svg>"
  );
}

// fontCss: the club's font as @font-face with the data inside; without it the
// system one is used. mine: the registrations whose lessons stand out.
export function daySheets(
  camp: SheetCamp,
  people: SheetPerson[],
  plan: CampPlan,
  { fontCss = "", mine, now = new Date() }: { fontCss?: string; mine?: ReadonlySet<number>; now?: Date } = {},
): DaySheet[] {
  const { settings } = plan;
  const names = new Map(people.map((person) => [person.id, planName(person)]));
  const lessons = new Map(plan.lessons.map((lesson) => [slotKey(lesson), lesson]));
  const blocked = new Set(plan.blocked.map(slotKey));
  const days = sortedDays(camp)
    .map((day) => ({
      date: day.date,
      rows: dayRows(camp, settings, day.date),
      trainers: camp.trainers.filter((trainer) => trainer.days.includes(day.date)),
    }))
    .filter((day) => day.rows.length > 0 && day.trainers.length > 0);

  return days.map(({ date, rows, trainers }) => {
    const parts: string[] = [];
    const columnWidth = (width - 2 * margin - timeWidth - gap * (trainers.length - 1)) / trainers.length;
    const columnX = (index: number) => margin + timeWidth + index * (columnWidth + gap);
    const title = dayTitle.format(new Date(`${date}T12:00:00Z`));

    const headY = header + 14;

    trainers.forEach((trainer, index) => {
      parts.push(
        box(columnX(index), headY, columnWidth, 34, "#003758"),
        text(trainer.name, { anchor: "middle", color: "#ffffff", size: 15, weight: 700, width: columnWidth - 16, x: columnX(index) + columnWidth / 2, y: headY + 22.5 }),
      );
    });

    // Where each row is; a longer gap where nobody teaches for a while.
    const top = headY + 34 + 8;
    const bottom = height - 40;
    const isAfterGap = rows.map((row, index) => index > 0 && rows[index - 1].end < row.start);
    const gaps = isAfterGap.filter(Boolean).length * 8;
    const rowHeight = Math.min((bottom - top - gaps) / rows.length, 52);
    const rowY: number[] = [];

    rows.reduce((y, _, index) => {
      rowY[index] = y + (isAfterGap[index] ? 8 : 0);

      return rowY[index] + rowHeight;
    }, top);

    const cellHeight = rowHeight - 5;
    // The text in the middle of a cell.
    const middle = (y: number, height: number, size: number) => y + height / 2 + size * 0.35;

    rows.forEach((row, index) => {
      const y = rowY[index];
      const isLow = rowHeight < 34;

      parts.push(
        text(row.start, { color: "#003758", size: isLow ? 13 : 16, weight: 700, width: timeWidth, x: margin, y: isLow ? middle(y, cellHeight, 13) : y + cellHeight / 2 }),
        text(isLow ? `–${row.end}` : `do ${row.end}`, { color: "#4f6b7e", size: isLow ? 10 : 11, width: timeWidth, x: isLow ? margin + 38 : margin, y: isLow ? middle(y, cellHeight, 13) : y + cellHeight / 2 + 14 }),
      );
    });

    // The breaks of a trainer over all the rows they take.
    const starts = trainers.map((trainer) => new Set(daySlots(settings, date, trainer.id).map((slot) => slot.start)));
    const pauses = trainers.map((trainer, index) => {
      const found: Array<{ from: number; pause: PlanBreak; to: number }> = [];

      rows.forEach((row, position) => {
        const pause = starts[index].has(row.start)
          ? undefined
          : blockAt(settings, date, trainer.id, row.start);
        const last = found.at(-1);

        if (pause && last?.pause === pause && last.to === position - 1) {
          last.to = position;
        } else if (pause) {
          found.push({ from: position, pause, to: position });
        }
      });

      return found;
    });
    const isShared = (item: { from: number; pause: PlanBreak; to: number }) =>
      trainers.length > 1 &&
      pauses.every((list) => list.some((other) => other.pause === item.pause && other.from === item.from && other.to === item.to));

    trainers.forEach((trainer, index) => {
      const x = columnX(index);

      for (const item of pauses[index]) {
        const isWide = isShared(item);

        // One band for everybody.
        if (isWide && index > 0) {
          continue;
        }

        const y = rowY[item.from];
        const tall = rowY[item.to] + cellHeight - y;
        const wide = isWide ? width - margin - x : columnWidth;
        const { from, title: name, to } = item.pause;
        const [fill, ink] = isRest(item.pause) ? ["#eef4f8", "#4f6b7e"] : ["#e1ddf9", "#3c3489"];

        parts.push(
          box(x, y, wide, tall, fill),
          // The name above the time where they do not fit next to each other.
          ...(name.length > 0 && tall >= 30 && !isWide
            ? [
                text(name, { anchor: "middle", color: ink, size: 13.5, width: wide - 16, x: x + wide / 2, y: y + tall / 2 - 2 }),
                text(`${from}–${to}`, { anchor: "middle", color: ink, size: 11, width: wide - 16, x: x + wide / 2, y: y + tall / 2 + 12 }),
              ]
            : [text(`${name || "Pauza"} ${from}–${to}`, { anchor: "middle", color: ink, size: 13.5, width: wide - 16, x: x + wide / 2, y: middle(y, tall, 13.5) })]),
        );
      }

      rows.forEach((row, position) => {
        if (!starts[index].has(row.start)) {
          return;
        }

        const key = slotKey({ date, start: row.start, trainerId: trainer.id });
        const lesson = lessons.get(key);
        const name = lesson ? names.get(lesson.registrationId) : undefined;
        const y = rowY[position];

        if (!name) {
          parts.push(
            box(x + 0.5, y + 0.5, columnWidth - 1, cellHeight - 1, "#ffffff", `stroke="#dbe6ee"${blocked.has(key) ? "" : ' stroke-dasharray="4 4"'}`),
            text(blocked.has(key) ? "neučí" : "volno", { anchor: "middle", color: "#8198a8", size: 12, width: columnWidth - 16, x: x + columnWidth / 2, y: middle(y, cellHeight, 12) }),
          );

          return;
        }

        const isElsewhere = isInOtherHall(settings, { date, start: row.start, trainerId: trainer.id });
        const isMine = lesson !== undefined && mine?.has(lesson.registrationId) === true;
        const ink = isMine ? "#ffffff" : "#003758";
        const isTwoLines = isElsewhere && cellHeight >= 32;
        const note = isElsewhere && !isTwoLines ? 62 : 0;
        // A couple with long names: one below the other.
        const pair = name.split(" / ");
        const isPair = pair.length === 2 && !isElsewhere && cellHeight >= 28 && name.length * 0.58 * 12 > columnWidth - 28;

        parts.push(
          // Who it is for the search in the published timetable.
          `<g data-lesson="${escape(fold(`${name} ${trainer.name}`))}">`,
          box(x, y, columnWidth, cellHeight, isMine ? "#0079ad" : "#cfeafb"),
          `<path d="M${(x + 8).toFixed(1)} ${y.toFixed(1)}a8 8 0 0 0-8 8v${(cellHeight - 16).toFixed(1)}a8 8 0 0 0 8 8z" fill="${isMine ? "#003758" : "#008fcc"}"/>`,
          ...(isPair
            ? [
                text(`${pair[0]} /`, { color: ink, size: 12.5, width: columnWidth - 28, x: x + 18, y: y + cellHeight / 2 - 2 }),
                text(pair[1], { color: ink, size: 12.5, width: columnWidth - 28, x: x + 18, y: y + cellHeight / 2 + 12 }),
              ]
            : [text(name, { color: ink, size: 15, width: columnWidth - 28 - note, x: x + 18, y: isTwoLines ? y + cellHeight / 2 - 1 : middle(y, cellHeight, 15) })]),
        );

        if (isElsewhere) {
          parts.push(
            isTwoLines
              ? text("druhý sál", { color: isMine ? "#cfeafb" : "#0079ad", size: 11, width: columnWidth - 28, x: x + 18, y: y + cellHeight / 2 + 13 })
              : text("druhý sál", { anchor: "end", color: isMine ? "#cfeafb" : "#0079ad", size: 10.5, width: 60, x: x + columnWidth - 9, y: middle(y, cellHeight, 10.5) }),
          );
        }

        parts.push("</g>");
      });
    });

    return {
      date,
      height,
      svg: clubPage(parts, {
        fontCss,
        key: date,
        now,
        place: camp.place,
        small: camp.title,
        title: title.charAt(0).toUpperCase() + title.slice(1),
      }),
      width,
    };
  });
}
