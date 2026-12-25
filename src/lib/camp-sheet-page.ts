import type { DaySheet } from "@/lib/camp-sheet";

// The published timetable as a page for the apps: the days (as in the PDF)
// next to each other, as high as the window. The app chooses the day and finds
// a person with showTimetable(day or "all", query); the search is the one of
// camp-timetable.ts. note: a line above them ("" for none).
export function sheetPage(sheets: DaySheet[], fontCss: string, note: string) {
  const noteHeight = note ? 60 : 0;

  return `<!doctype html><html lang="cs"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=4">
<style>${fontCss}
html,body{margin:0;padding:0;height:100%;background:#fff;-webkit-text-size-adjust:100%}
body{width:max-content;overflow-y:hidden}
p{align-items:center;background:#eef4f8;box-sizing:border-box;color:#003758;display:flex;font:600 13px/1.35 'BR Firma',-apple-system,Roboto,sans-serif;height:${noteHeight}px;left:0;margin:0;padding:0 14px;position:sticky;width:100vw}
main{display:flex;gap:12px}
section{height:calc(100vh - ${noteHeight}px);flex:none}
section[hidden]{display:none}
svg{display:block;height:100%;width:auto}
.searching [data-lesson]:not([data-found]){opacity:.18}
[data-found]>rect{stroke:#003758;stroke-width:2.5}</style></head>
<body>${note ? `<p>${note}</p>` : ""}<main>${sheets.map((sheet) => `<section data-day="${sheet.date}">${sheet.svg}</section>`).join("")}</main>
<script>
(function () {
  var sheets = [].slice.call(document.querySelectorAll("section"));
  var lessons = [].slice.call(document.querySelectorAll("[data-lesson]"));
  function hits(words, lesson) {
    var text = lesson.getAttribute("data-lesson");
    return words.every(function (word) { return text.indexOf(word) >= 0; });
  }
  window.showTimetable = function (day, query) {
    var words = query.normalize("NFD").replace(/[\\u0300-\\u036f]+/g, "").toLowerCase().split(/\\s+/).filter(Boolean);
    var tries = words.length ? [words, words.slice(-1), words.slice(0, 1)] : [];
    var found = [];
    for (var i = 0; i < tries.length && !found.length; i++) {
      found = lessons.filter(hits.bind(null, tries[i]));
    }
    lessons.forEach(function (lesson) { lesson.toggleAttribute("data-found", found.indexOf(lesson) >= 0); });
    document.body.classList.toggle("searching", found.length > 0);
    sheets.forEach(function (sheet) {
      sheet.hidden = found.length ? !sheet.querySelector("[data-found]") : day !== "all" && sheet.dataset.day !== day;
    });
    if (found.length) found[0].scrollIntoView({ block: "nearest", inline: "center" });
    else window.scrollTo(0, 0);
  };
})();
</script></body></html>`;
}
