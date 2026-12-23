import type { CampPlan } from "@/lib/camp-plan";
import type { DaySheet } from "@/lib/camp-sheet";

// The days of the timetable as pictures, also of a plan not saved yet.
export async function loadSheets(campId: string, plan: CampPlan): Promise<DaySheet[]> {
  const response = await fetch(`/api/soustredeni/${campId}/rozpis/nahled`, {
    body: JSON.stringify({ plan, sheets: true }),
    headers: { "Content-Type": "application/json" },
    method: "POST",
  });
  const data = (await response.json().catch(() => ({}))) as { message?: string; sheets?: DaySheet[] };

  if (!response.ok || !data.sheets) {
    throw new Error(data.message ?? "Rozpis se nepodařilo vytvořit.");
  }

  return data.sheets;
}

async function picture(sheet: DaySheet) {
  const image = new Image(sheet.width, sheet.height);

  image.alt = "";
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sheet.svg)}`;
  await image.decode();

  return image;
}

// A picture to send or to post.
export async function downloadSheet(sheet: DaySheet, title: string) {
  const scale = 2.5;
  const image = await picture(sheet);
  const canvas = document.createElement("canvas");

  canvas.width = sheet.width * scale;
  canvas.height = sheet.height * scale;
  canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));

  if (!blob) {
    throw new Error("Obrázek se nepodařilo vytvořit.");
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = `${`${title} ${sheet.date}`.replace(/[^\p{L}\p{N} -]+/gu, "").trim()}.png`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// One page for each day; "save as PDF" is in the same window.
export async function printSheets(sheets: DaySheet[]) {
  if (sheets.length === 0) {
    return;
  }

  const id = "camp-sheets";

  document.getElementById(id)?.remove();

  const pages = document.createElement("div");
  const style = document.createElement("style");

  pages.id = id;
  style.textContent = `
    @page { margin: 0; size: A4 ${sheets[0].width > sheets[0].height ? "landscape" : "portrait"}; }
    @media screen { #${id} { display: none; } }
    @media print {
      html, body { background: #fff !important; display: block !important; height: auto !important; overflow: visible !important; margin: 0 !important; min-height: 0 !important; padding: 0 !important; }
      body > *:not(#${id}) { display: none !important; }
      #${id} img { break-after: page; display: block; height: auto; max-width: none; width: 100%; }
      #${id} img:last-child { break-after: auto; }
    }`;
  pages.append(style, ...(await Promise.all(sheets.map(picture))));
  document.body.append(pages);
  window.addEventListener("afterprint", () => pages.remove(), { once: true });
  window.print();
}
