import { readFileSync } from "node:fs";
import path from "node:path";

let fontCss: string | undefined;

// The club's font inside the picture of a timetable, so that it looks the same
// everywhere.
export function clubFont() {
  if (fontCss === undefined) {
    try {
      fontCss = [
        { file: "br-firma-semibold.woff2", weight: 600 },
        { file: "br-firma-bold.woff2", weight: 700 },
      ]
        .map(({ file, weight }) => {
          const data = readFileSync(path.join(process.cwd(), "public/brand/fonts", file)).toString("base64");

          return `@font-face{font-family:'BR Firma';font-weight:${weight};src:url(data:font/woff2;base64,${data}) format('woff2')}`;
        })
        .join("");
    } catch {
      fontCss = "";
    }
  }

  return fontCss;
}
