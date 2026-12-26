import type { CampPlan } from "@/lib/camp-plan";
import type { DaySheet } from "@/lib/camp-sheet";

// The days of the timetable as pictures, also of a plan not saved yet;
// nameless: only "Lekce" instead of the names.
export async function loadSheets(campId: string, plan: CampPlan, nameless = false): Promise<DaySheet[]> {
  const response = await fetch(`/api/soustredeni/${campId}/rozpis/nahled`, {
    body: JSON.stringify({ nameless, plan, sheets: !nameless }),
    headers: { "Content-Type": "application/json" },
    method: "POST",
  });
  const data = (await response.json().catch(() => ({}))) as { message?: string; namelessSheets?: DaySheet[]; sheets?: DaySheet[] };
  const sheets = nameless ? data.namelessSheets : data.sheets;

  if (!response.ok || !sheets) {
    throw new Error(data.message ?? "Rozpis se nepodařilo vytvořit.");
  }

  return sheets;
}

async function picture(sheet: DaySheet) {
  const image = new Image(sheet.width, sheet.height);

  image.alt = "";
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sheet.svg)}`;
  await image.decode();

  return image;
}

async function drawn(sheet: DaySheet, scale: number, type: "image/jpeg" | "image/png") {
  const image = await picture(sheet);
  const canvas = document.createElement("canvas");

  canvas.width = sheet.width * scale;
  canvas.height = sheet.height * scale;
  canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.95));

  if (!blob) {
    throw new Error("Rozpis se nepodařilo vytvořit.");
  }

  return { blob, height: canvas.height, width: canvas.width };
}

function save(blob: Blob, name: string, ending: "pdf" | "png") {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = `${name.replace(/[^\p{L}\p{N} -]+/gu, "").trim()}.${ending}`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// One day as a picture to send or to post.
export async function downloadSheet(sheet: DaySheet, title: string) {
  save((await drawn(sheet, 2.5, "image/png")).blob, `${title} ${sheet.date}`, "png");
}

// The pages (JPEG pictures) as one PDF, each on its own A4 page on its side.
function pdfOf(pages: Array<{ data: Uint8Array<ArrayBuffer>; height: number; width: number }>) {
  const encoder = new TextEncoder();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const offsets: number[] = [];
  let size = 0;
  const add = (part: Uint8Array<ArrayBuffer> | string) => {
    const bytes = typeof part === "string" ? encoder.encode(part) : part;

    parts.push(bytes);
    size += bytes.length;
  };
  const object = (head: string, data?: Uint8Array<ArrayBuffer>) => {
    offsets.push(size);
    add(`${offsets.length} 0 obj\n${head}\n`);

    if (data) {
      add("stream\n");
      add(data);
      add("\nendstream\n");
    }

    add("endobj\n");
  };
  const paper = [841.89, 595.28];

  add("%PDF-1.4\n");
  object("<< /Type /Catalog /Pages 2 0 R >>");
  object(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, index) => `${3 + index * 3} 0 R`).join(" ")}] >>`);

  pages.forEach((page, index) => {
    const first = 3 + index * 3;
    const draw = encoder.encode(`q ${paper[0]} 0 0 ${paper[1]} 0 0 cm /Page Do Q`);

    object(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${paper.join(" ")}] /Resources << /XObject << /Page ${first + 2} 0 R >> >> /Contents ${first + 1} 0 R >>`,
    );
    object(`<< /Length ${draw.length} >>`, draw);
    object(
      `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.data.length} >>`,
      page.data,
    );
  });

  const table = size;

  add(
    `xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}` +
      `trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`,
  );

  return new Blob(parts, { type: "application/pdf" });
}

// All the days in one file, a page for each.
export async function downloadPdf(sheets: DaySheet[], title: string) {
  const pages = [];

  for (const sheet of sheets) {
    const { blob, height, width } = await drawn(sheet, 3, "image/jpeg");

    pages.push({ data: new Uint8Array(await blob.arrayBuffer()), height, width });
  }

  save(pdfOf(pages), title, "pdf");
}

// One page for each day.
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
    @page { margin: 0; size: A4 landscape; }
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
