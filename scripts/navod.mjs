// The apps' guide, news and tour from one file, navod/navod.json:
//   node scripts/navod.mjs          writes the Swift and Kotlin files and the version
//   node scripts/navod.mjs --check  fails when they do not match (runs in CI)
// A new version: change "version" and add its "news"; topics and tour steps
// with "since" equal to the version are marked as new by themselves.
import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8").replace(/\r\n/g, "\n");
const check = process.argv.includes("--check");
const { news, topics, tour, version } = JSON.parse(read("navod/navod.json"));
const problems = [];

if (!/^\d+\.\d+\.\d+$/.test(version)) problems.push(`Verze „${version}“ nemá tvar 1.2.3.`);
if (!news[version]?.length) problems.push(`V navod/navod.json chybí novinky pro verzi ${version}.`);

const numbers = (text) => text.split(".").map(Number);
const isLater = (a, b) => {
  const [x, y] = [numbers(a), numbers(b)];
  for (let i = 0; i < 3; i += 1) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
};
const tabs = {
  "/": ["calendar"],
  "/burza-lekci": ["lessons", "market"],
  "/info": ["info"],
  "/lekce": ["lessons", "trainers"],
  "/profil": ["account"],
  "/rozpis": ["lessons", "schedule"],
};

for (const topic of topics) {
  if (!topic.since || isLater(topic.since, version)) problems.push(`Téma „${topic.id}“ má „since“ po verzi ${version}.`);
}
for (const step of tour) {
  if (!tabs[step.path]) problems.push(`Krok průvodce „${step.title}“ má neznámou obrazovku ${step.path}.`);
}
if (new Set(topics.map((topic) => topic.id)).size !== topics.length) problems.push("Dvě témata mají stejné id.");
if (problems.length > 0) fail(problems);

function fail(lines) {
  for (const line of lines) console.error(process.env.GITHUB_ACTIONS ? `::error::${line}` : line);
  process.exit(1);
}

const swift = (text) => `"${text.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n")}"`;
const kotlin = (text) => swift(text).replace(/\$/g, "\\$");
const pascal = (text) => text[0].toUpperCase() + text.slice(1);
const note = "// Generated from navod/navod.json by scripts/navod.mjs, do not edit.";
const isNew = (topic) => topic.since === version;

const files = {
  "ios/KoskoviSal/Features/Account/HelpContent.swift": `${note}

extension HelpTopic {
    static let version = ${swift(version)}

    static let news: [String] = [
${news[version].map((line) => `        ${swift(line)},`).join("\n")}
    ]

    static let all: [HelpTopic] = [
${topics
  .filter((topic) => topic.ios)
  .map(
    (topic) => `        HelpTopic(id: ${swift(topic.id)}, icon: ${swift(topic.ios)}, audience: .${topic.audience}, isNew: ${isNew(topic)}, title: ${swift(topic.title)}, place: ${swift(topic.place)},
                  text: ${swift(topic.text)},
                  path: ${topic.path ? swift(topic.path) : "nil"}),`,
  )
  .join("\n")}
    ]
}
`,
  "ios/KoskoviSal/Core/TourSteps.swift": `${note}

extension TourModel {
    static let allSteps: [TourStep] = [
${tour
  .map((step) => {
    const [tab, lessons] = tabs[step.path];
    const more = [step.time && `hallTime: ${swift(step.time)}`, lessons && `lessons: .${lessons}`].filter(Boolean);

    return `        TourStep(tab: .${tab}, target: ${step.target ? `.${step.target}` : "nil"}, title: ${swift(step.title)},
                 text: ${swift(step.text)}${more.map((part) => `,\n                 ${part}`).join("")}),`;
  })
  .join("\n")}
    ]
}
`,
  "android/app/src/main/java/cz/tkkoskovi/sal/HelpContent.kt": `package cz.tkkoskovi.sal

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*

${note}
object HelpContent {
    const val VERSION = ${kotlin(version)}

    val news = listOf(
${news[version].map((line) => `        ${kotlin(line)},`).join("\n")}
    )

    val all = listOf(
${topics
  .filter((topic) => topic.android)
  .map(
    (topic) => `        HelpTopic(${kotlin(topic.id)}, Icons.Rounded.${topic.android}, HelpAudience.${pascal(topic.audience)}, ${isNew(topic)}, ${kotlin(topic.title)}, ${kotlin(topic.place)},
            ${kotlin(topic.text)},
            ${topic.path ? kotlin(topic.path) : "null"}),`,
  )
  .join("\n")}
    )
}
`,
  "android/app/src/main/java/cz/tkkoskovi/sal/TourSteps.kt": `package cz.tkkoskovi.sal

${note}
internal val tourSteps = listOf(
${tour
  .map(
    (step) => `    TourStep(
        ${kotlin(step.path)}, ${step.target ? `TourTarget.${pascal(step.target)}` : "null"}, ${kotlin(step.title)},
        ${kotlin(step.text)},${step.time ? `\n        ${kotlin(step.time)},` : ""}
    ),`,
  )
  .join("\n")}
)
`,
};

// The version, where the builds take it from.
for (const [path, pattern] of [
  ["ios/project.yml", /(MARKETING_VERSION: ")[^"]+(")/],
  [".github/workflows/android.yml", /(VERSION_NAME: ")[^"]+(")/],
  ["android/app/build.gradle.kts", /(getenv\("VERSION_NAME"\) \?: ")[^"]+(")/],
]) {
  const text = read(path);
  if (!pattern.test(text)) fail([`V ${path} nejde najít číslo verze.`]);
  files[path] = text.replace(pattern, `$1${version}$2`);
}

const stale = Object.entries(files).filter(([path, text]) => {
  try {
    return read(path) !== text;
  } catch {
    return true;
  }
});

if (check && stale.length > 0) {
  fail(stale.map(([path]) => `${path} neodpovídá navod/navod.json – spusť npm run navod a výsledek commitni.`));
}
for (const [path, text] of stale) {
  writeFileSync(new URL(path, root), text);
  console.log(`Zapsáno: ${path}`);
}
console.log(`Návod pro verzi ${version} je v pořádku.`);
