// TK Koškovi for Windows: the app's own screens. The data come from the web's
// API through the Rust side (main.rs: "api"), which keeps the login.
"use strict";

const tauri = window.__TAURI__;

// One call to the API: { status, body }. Without Tauri (a preview in a
// browser) the page asks its own server.
async function api(method, path, body) {
  if (tauri) {
    return tauri.core.invoke("api", { body: body ?? null, method, path });
  }

  const response = await fetch(path, {
    body: body ? JSON.stringify(body) : undefined,
    credentials: "include",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    method,
  });

  return { body: await response.json().catch(() => null), status: response.status };
}

function openWeb(url) {
  if (tauri) {
    tauri.core.invoke("open_web", { url }).catch(() => undefined);
  } else {
    window.open(url.startsWith("/") ? `https://sal.tkkoskovi.cz${url}` : url, "_blank");
  }
}

// --- Small helpers ---

const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const pad = (n) => String(n).padStart(2, "0");
const keyOf = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const dateOf = (key) => new Date(`${key}T12:00:00`);
const todayKey = () => keyOf(new Date());
const addDays = (key, days) => {
  const date = dateOf(key);
  date.setDate(date.getDate() + days);
  return keyOf(date);
};
const weekStart = (key) => addDays(key, -((dateOf(key).getDay() + 6) % 7));
const minutes = (time) => {
  const [h, m] = String(time).split(":").map(Number);
  return h * 60 + (m || 0);
};
const nowTime = () => {
  const now = new Date();
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
};

const fmt = (options) => new Intl.DateTimeFormat("cs-CZ", options);
const dayLong = (key) => fmt({ day: "numeric", month: "long", weekday: "long" }).format(dateOf(key));
const dayShort = (key) => fmt({ day: "numeric", month: "numeric" }).format(dateOf(key));
const weekdayShort = (key) => fmt({ weekday: "short" }).format(dateOf(key)).replace(".", "");
const monthTitle = (key) => fmt({ month: "long", year: "numeric" }).format(dateOf(key));
const range = (from, to) => (!to || from === to ? dayLong(from) : `${dayShort(from)} – ${dayShort(to)}`);
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

const icons = {
  hall: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/>',
  schedule: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 8h10M7 12h10M7 16h6"/>',
  info: '<path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12"/>',
  diary: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
  lessons: '<circle cx="12" cy="5" r="2"/><path d="M12 7v6l-3 8M12 13l3 8M8 10l4-1 4 1"/>',
  camps: '<path d="M3 20 12 4l9 16z"/><path d="M12 20v-6l-3 6M12 14l3 6"/>',
  admin: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  account: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  web: '<path d="M14 3h7v7M21 3l-9 9"/><path d="M19 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5"/>',
  coach: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  pin: '<path d="M12 17v5M5 17h14l-2-4V4H7v9z"/>',
};
const icon = (name) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;

// --- State ---

const sections = [
  { id: "hall", title: "Kalendář sálu" },
  { id: "schedule", title: "Rozpis" },
  { id: "info", title: "Info" },
  { id: "diary", title: "Deník", signedIn: true },
  { id: "lessons", title: "Lekce s trenéry" },
  { id: "camps", title: "Soustředění" },
  { id: "admin", title: "Správa", manager: true },
];

const state = {
  appVersion: "",
  bookings: [],
  diary: null,
  diaryError: "",
  diaryPar: "",
  error: "",
  hours: [],
  info: null,
  schedule: null,
  // The trainer's schedule shown (id) and the day ("" = today or next, "all").
  scheduleDay: "",
  scheduleId: null,
  section: "hall",
  selected: todayKey(),
  session: null,
  students: [],
  // A newer version of the app ({ version, url, sha256 }) and how far its
  // installation got ("", "downloading", "failed: …").
  update: null,
  updateStep: "",
  weekStart: weekStart(todayKey()),
};

let savedSection = "";
try {
  savedSection = localStorage.getItem("section") || "";
} catch {
  savedSection = "";
}
if (sections.some((section) => section.id === savedSection) || savedSection === "account") {
  state.section = savedSection;
}

const isSignedIn = () => Boolean(state.session?.authenticated);
// Any part of Správa (admin.js).
const isManager = () => canAdminister();

// --- Loading ---

async function loadSession() {
  const answer = await api("GET", "/api/auth/session").catch(() => null);
  state.session = answer?.status === 200 ? answer.body : null;
}

async function loadHall() {
  const answer = await api("GET", "/api/availability");

  if (answer.status !== 200 || !answer.body) {
    throw new Error("Kalendář sálu se nepodařilo načíst.");
  }

  state.bookings = (answer.body.bookings ?? []).filter((booking) => booking.status !== "cancelled" && booking.status !== "declined");
  state.hours = answer.body.hall?.openingHours ?? [];
  state.cancellations = answer.body.recurringCancellations ?? [];
}

async function loadInfo() {
  const answer = await api("GET", "/api/info");
  state.info = answer.status === 200 ? answer.body : null;
}

async function loadSchedule() {
  const answer = await api("GET", "/api/rozpis");
  state.schedule = answer.status === 200 ? answer.body : null;
}

async function loadDiary() {
  state.diaryError = "";

  if (!isSignedIn()) {
    state.diary = null;
    return;
  }

  const [own, students] = await Promise.all([
    api("GET", `/api/denik${state.diaryPar ? `?par=${encodeURIComponent(state.diaryPar)}` : ""}`),
    api("GET", "/api/denik/zaci"),
  ]);

  state.students = students.status === 200 ? students.body?.students ?? [] : [];

  if (own.status === 200) {
    state.diary = own.body;
  } else {
    state.diary = null;
    state.diaryError = own.body?.message ?? "Deník se nepodařilo načíst.";
  }
}

async function loadAll() {
  state.error = "";
  render();

  try {
    await loadSession();
    // Lessons and camps: lessons.js, camps.js.
    await Promise.all([loadHall(), loadInfo(), loadSchedule(), loadDiary(), loadLessons(), loadCamps()]);
    // Správa loads its tab when shown (admin.js).
    for (const key of Object.keys(adminSources)) admin[key] = null;
  } catch (error) {
    state.error = error?.message || String(error);
  }

  render();
}

// --- Updates ---

// A newer version pops up once per version; later it waits in the sidebar.
async function checkUpdate() {
  if (!tauri) return;
  const answer = await tauri.core.invoke("update_check").catch(() => null);
  if (!answer) return;

  state.appVersion = answer.version;
  state.update = answer.update ?? null;
  renderNav();

  let offered = "";
  try {
    offered = sessionStorage.getItem("update-offered") || "";
  } catch {
    offered = "";
  }

  if (state.update && offered !== state.update.version && !modal.innerHTML) {
    try {
      sessionStorage.setItem("update-offered", state.update.version);
    } catch {
      // Only a convenience.
    }
    updateDialog();
  }
}

function updateDialog() {
  const update = state.update;
  if (!update) return;
  const busy = state.updateStep === "downloading";
  const failed = state.updateStep.startsWith("failed:") ? state.updateStep.slice(7) : "";

  modal.innerHTML = `<div class="overlay"><div class="dialog" style="width:440px">
    <div class="header"><div class="grow"><h1 style="font-size:20px">Nová verze aplikace</h1>
      <p>${esc(state.appVersion)} → ${esc(update.version)}</p></div></div>
    <div style="padding:18px 22px 20px">
      ${failed ? `<div class="error">${esc(failed)}</div>` : ""}
      <p style="margin:0 0 6px">${
        busy
          ? "Stahuji novou verzi… Aplikace se pak sama zavře, nainstaluje a znovu otevře."
          : "Aktualizace trvá chvilku. Aplikace se zavře, nainstaluje novou verzi a sama se znovu otevře."
      }</p>
      ${busy ? `<div class="update-progress"><i></i></div>` : ""}
      <div class="actions">
        ${busy ? "" : `<button type="button" class="btn secondary" data-action="close">Později</button>`}
        <button type="button" class="btn" data-action="update" ${busy ? "disabled" : ""}>${busy ? "Stahuji…" : "Aktualizovat"}</button>
      </div>
    </div></div></div>`;
}

async function installUpdate() {
  state.updateStep = "downloading";
  updateDialog();

  try {
    await tauri.core.invoke("update_install");
  } catch (error) {
    state.updateStep = `failed:${error?.message || String(error)}`;
    updateDialog();
    state.updateStep = "";
  }
}

// --- Rendering ---

const nav = document.getElementById("nav");
const account = document.getElementById("account");
const main = document.getElementById("main");
const modal = document.getElementById("modal");

function go(section) {
  const target = sections.find((item) => item.id === section);

  if (target?.web) {
    openWeb(target.web);
    return;
  }

  state.section = section;
  try {
    localStorage.setItem("section", section);
  } catch {
    // Only a convenience.
  }
  render();
}

function renderNav() {
  nav.innerHTML = sections
    .filter((section) => (!section.signedIn || isSignedIn()) && (!section.manager || isManager()))
    .map(
      (section) =>
        `${section.head ? `<div class="nav-head">${esc(section.head)}</div>` : ""}
        <button class="nav-item ${state.section === section.id ? "on" : ""}" data-go="${section.id}">
          ${icon(section.id)}<span>${esc(section.title)}</span>
          ${section.web ? `<span style="margin-left:auto;opacity:.6">${icon("web").replace("<svg", '<svg style="width:13px;height:13px"')}</span>` : ""}
        </button>`,
    )
    .join("");

  const name = state.session?.displayName || state.session?.username || "";
  const update = state.update
    ? `<button class="update-box" data-action="update-show">${icon("refresh").replace("<svg", '<svg style="width:16px;height:16px"')}
        <span><b>Aktualizovat</b><small>Nová verze ${esc(state.update.version)}</small></span></button>`
    : "";
  account.innerHTML = update + (isSignedIn()
    ? `<button class="account-box ${state.section === "account" ? "on" : ""}" data-go="account">
        <span class="avatar">${esc(name.charAt(0).toUpperCase() || "?")}</span>
        <span style="min-width:0"><div class="account-name">${esc(name)}</div><div class="account-note">Účet</div></span>
      </button>`
    : `<button class="account-box" data-go="account">
        <span class="avatar">${icon("account").replace("<svg", '<svg style="width:18px;height:18px"')}</span>
        <span><div class="account-name">Přihlásit se</div><div class="account-note">Deník, lekce a další</div></span>
      </button>`);
}

function header(title, subtitle, buttons = "") {
  return `<div class="header">
    <div class="grow"><h1>${esc(title)}</h1>${subtitle ? `<p>${esc(subtitle)}</p>` : ""}</div>
    ${buttons}
    <button class="hbtn" data-action="reload" title="Načíst znovu">${icon("refresh").replace("<svg", '<svg style="width:15px;height:15px"')}</button>
  </div>`;
}

const errorBox = () => (state.error ? `<div class="error">${esc(state.error)}</div>` : "");

function render() {
  renderNav();
  const view =
    { account: viewAccount, admin: viewAdmin, camps: viewCamps, diary: viewDiary, hall: viewHall, info: viewInfo, lessons: viewLessons, schedule: viewSchedule }[
      state.section
    ] ?? viewHall;
  main.innerHTML = view();

  // The hall calendar starts at the current hour.
  const body = main.querySelector(".week-body");
  if (body && !body.dataset.scrolled) {
    body.scrollTop = Math.max(0, (new Date().getHours() - firstHour - 1) * hourHeight);
    body.dataset.scrolled = "1";
  }
}

// --- Kalendář sálu ---

const firstHour = 8;
const lastHour = 23;
const hourHeight = 46;

function bookingKind(booking) {
  if (booking.id.startsWith("recurring-")) {
    return { label: "Trénink", style: "training" };
  }

  // A block of a visiting trainer's schedule (its seminars stay seminars).
  if (booking.id.startsWith("rozpis-")) {
    return {
      label: booking.id.includes("-seminar-") ? "Seminář" : "Externí trenér",
      style: booking.status === "maintenance" ? "busy" : "event",
    };
  }

  if (booking.status === "maintenance") {
    return booking.eventType === "zavreno" ? { label: "Zavřeno", style: "closed" } : { label: "Obsazeno", style: "busy" };
  }

  if (booking.cleanupRequired && !booking.cleanedAt) {
    return { label: "Čeká na úklid", style: "cleanup" };
  }

  const label =
    booking.eventType === "soustredeni"
      ? "Soustředění"
      : booking.eventType === "seminar"
        ? "Seminář"
        : booking.bookingKind === "individual-lesson"
          ? "Lekce"
          : "Akce";

  return { label, style: "event" };
}

const kindStyle = (style) =>
  `background:var(--${style}-bg);color:var(--${style}-ink);border-left-color:var(--${style}-line)`;

const hoursOn = (key) => state.hours.find((item) => item.day === dateOf(key).getDay());
const bookingsOn = (key) =>
  state.bookings.filter((booking) => booking.date === key).sort((a, b) => a.start.localeCompare(b.start));

function viewHall() {
  const days = Array.from({ length: 7 }, (_, index) => addDays(state.weekStart, index));
  const y = (time) => ((minutes(time) - firstHour * 60) / 60) * hourHeight;
  const height = (lastHour - firstHour) * hourHeight;
  const today = todayKey();

  const columns = days
    .map((day) => {
      const open = hoursOn(day);
      const closed = open
        ? `<div class="closed" style="top:0;height:${Math.max(y(open.start), 0)}px"></div>
           <div class="closed" style="top:${y(open.end)}px;height:${Math.max(height - y(open.end), 0)}px"></div>`
        : `<div class="closed" style="top:0;height:${height}px"></div>`;
      const events = bookingsOn(day)
        .map((booking) => {
          const kind = bookingKind(booking);
          const top = Math.max(y(booking.start), 0) + 1;
          const size = Math.max(y(booking.end) - y(booking.start) - 2, 18);

          return `<button class="ev" data-day="${day}" data-hx="booking" data-id="${esc(booking.id)}" title="${esc(booking.title)}" style="top:${top}px;height:${size}px;${kindStyle(kind.style)}">
            <b>${esc(booking.title)}</b>${esc(booking.start)}–${esc(booking.end)}</button>`;
        })
        .join("");
      const now =
        day === today && minutes(nowTime()) >= firstHour * 60 && minutes(nowTime()) < lastHour * 60
          ? `<div class="nowline" style="top:${y(nowTime())}px"></div>`
          : "";

      return `<div class="col ${day === state.selected ? "sel" : ""}" data-date="${day}" style="height:${height}px">${closed}${events}${now}</div>`;
    })
    .join("");

  const heads = days
    .map(
      (day) => `<button class="day-head ${day === today ? "today" : ""} ${day === state.selected ? "sel" : ""}" data-day="${day}">
        <b>${esc(weekdayShort(day).toUpperCase())}</b><span>${dateOf(day).getDate()}</span></button>`,
    )
    .join("");

  const hours = Array.from({ length: lastHour - firstHour }, (_, index) => `<div>${firstHour + index}:00</div>`).join("");

  return `${header(
    "Kalendář sálu",
    capital(monthTitle(state.weekStart)),
    `${canAddHall() ? `<button class="hbtn" data-hx="add">${icon("plus").replace("<svg", '<svg style="width:15px;height:15px"')}Přidat akci</button>` : ""}
     <button class="hbtn" data-action="week" data-step="-7">${icon("left").replace("<svg", '<svg style="width:15px;height:15px"')}</button>
     <button class="hbtn" data-action="today">Dnes</button>
     <button class="hbtn" data-action="week" data-step="7">${icon("right").replace("<svg", '<svg style="width:15px;height:15px"')}</button>`,
  )}
  <div class="split">
    <div style="flex:1;display:flex;flex-direction:column;min-width:0">
      ${state.error ? `<div style="padding:12px 16px 0">${errorBox()}</div>` : ""}
      ${hallNotice ? `<div style="padding:12px 16px 0"><div class="notice" style="margin:0">${esc(hallNotice)}</div></div>` : ""}
      <div class="week-head"><div></div>${heads}</div>
      <div class="week-body"><div class="week-grid"><div class="hours">${hours}</div>${columns}</div></div>
    </div>
    <div class="side">${dayDetail(state.selected)}</div>
  </div>`;
}

function dayDetail(day) {
  const open = hoursOn(day);
  const cancelled = (state.cancellations ?? []).filter((item) => item.date === day);
  const items = [
    ...bookingsOn(day).map((booking) => ({ booking, start: booking.start })),
    ...cancelled.map((notice) => ({ notice, start: notice.start })),
  ].sort((a, b) => a.start.localeCompare(b.start));
  const list = items.length
    ? items
        .map(({ booking, notice }) => {
          if (notice) {
            return `<button class="card day-item" data-hx="cancelled" data-id="${esc(notice.id)}" style="border-left:4px solid var(--line);opacity:.75">
              <div class="small muted" style="font-weight:700;text-decoration:line-through">${esc(notice.start)}–${esc(notice.end)}</div>
              <div style="font-weight:700;margin:2px 0;text-decoration:line-through">${esc(notice.title)}</div>
              <span class="pill" style="background:var(--subtle);color:var(--muted);border-color:var(--line)">Trénink zrušen</span>
            </button>`;
          }
          const kind = bookingKind(booking);

          return `<button class="card day-item" data-hx="booking" data-id="${esc(booking.id)}" style="border-left:4px solid var(--${kind.style}-line)">
            <div class="small muted" style="font-weight:700">${esc(booking.start)}–${esc(booking.end)}</div>
            <div style="font-weight:700;margin:2px 0">${esc(booking.title)}</div>
            <span class="pill" style="${kindStyle(kind.style)};border-color:var(--${kind.style}-line)">${esc(kind.label)}</span>
            ${booking.trainer ? `<div class="small muted" style="margin-top:6px">Trenér: ${esc(booking.trainer)}</div>` : ""}
            ${booking.organizer && !booking.id.startsWith("recurring-") ? `<div class="small muted">${esc(booking.organizer)}</div>` : ""}
          </button>`;
        })
        .join("")
    : `<p class="muted">Sál je celý den volný.</p>`;

  return `<div style="font-size:17px;font-weight:800;margin-bottom:2px">${esc(capital(dayLong(day)))}</div>
    <div class="small muted" style="margin-bottom:14px">${open ? `Otevřeno ${esc(open.start)}–${esc(open.end)}` : "Zavřeno"}</div>
    ${list}
    ${
      canAddHall()
        ? `<div style="margin-top:16px"><button class="btn" data-hx="add">Přidat akci</button></div>
           <p class="small muted">Nebo dvakrát klikni do kalendáře na čas, kdy akce začíná.</p>`
        : isSignedIn()
          ? ""
          : `<p class="small muted" style="margin-top:16px">Akce do kalendáře přidávají přihlášení trenéři a správci.</p>`
    }`;
}

// --- Rozpis ---

// The schedule's text, read the same way as on the web (public-schedule.ts):
// a line with a date ("Pátek 4.12", "5.12.") starts a day, "from–to name"
// lines are rows (any dash, the dash before the name optional), anything else
// is a note.
const scheduleDateLine = /^\s*(?:[\p{L}]+\s+)?(\d{1,2})\.\s*(\d{1,2})\.?(?:\s*(\d{4}))?\s*:?\s*$/u;
const scheduleTimeLine = /^\s*(\d{1,2})[:.](\d{2})\s*[-–—]\s*(\d{1,2})[:.](\d{2})\s*(?:[-–—:]\s*)?(.*)$/;
const scheduleBreak = /oběd|obed|coffee|káva|kafe|pauza|přestávka|prestavka|break|svačina/i;
const scheduleGroup = /group|skupin|semin[aá][rř]/i;

// The date nearest to today when the year is missing; "" when there is none.
function scheduleDateKey(day, month, year) {
  if (month < 1 || month > 12 || day < 1 || day > 31) return "";
  const today = todayKey();
  const thisYear = Number(today.slice(0, 4));
  const keys = (year ? [year] : [thisYear - 1, thisYear, thisYear + 1])
    .map((candidate) => `${candidate}-${pad(month)}-${pad(day)}`)
    // 31.11. and the like do not exist.
    .filter((key) => dateOf(key).getDate() === day);
  const distance = (key) => Math.abs(dateOf(key) - dateOf(today));
  return keys.sort((left, right) => distance(left) - distance(right))[0] ?? "";
}

function parseSchedule(body) {
  const days = [];
  let current = null;
  const time = (h, m) => Number(h) < 24 && Number(m) < 60;

  for (const raw of String(body ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;

    const date = scheduleDateLine.exec(line);
    const key = date ? scheduleDateKey(Number(date[1]), Number(date[2]), date[3] ? Number(date[3]) : 0) : "";
    if (key) {
      current = { key, rows: [] };
      days.push(current);
      continue;
    }

    if (!current) {
      current = { key: "", rows: [] };
      days.push(current);
    }

    const row = scheduleTimeLine.exec(line);
    if (row && time(row[1], row[2]) && time(row[3], row[4])) {
      const text = row[5].trim();
      current.rows.push({
        end: `${pad(row[3])}:${row[4]}`,
        kind: scheduleBreak.test(text) ? "break" : scheduleGroup.test(text) ? "group" : "lesson",
        start: `${pad(row[1])}:${row[2]}`,
        text: scheduleGroup.test(text) ? text.replace(/\bgroup\b/gi, "Seminář") : text,
      });
    } else {
      current.rows.push({ kind: "note", text: line });
    }
  }

  return days.filter((day) => day.rows.length || day.key);
}

// The couple's name as a whole word, without case and diacritics ("Novák"
// finds "Novák / Dvořáková", not "Nováková").
function rowBelongsTo(text, name) {
  const fold = (value) => value.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase();
  const target = fold(name).trim().replace(/\s+/g, " ");
  if (!target) return false;
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}])${escaped}($|[^\\p{L}])`, "u").test(fold(text));
}

function viewSchedule() {
  const answer = state.schedule;
  const name = state.session?.scheduleName ?? "";
  // More trainers at once: one schedule each (an older web has only one).
  const published = (answer?.schedules ?? []).filter((item) => item.published && item.body);
  const entries = published.length ? published : answer?.published && answer.body ? [{ ...answer, id: 0 }] : [];
  const schedule = entries.find((item) => item.id === state.scheduleId) ?? entries[0];

  if (!schedule) {
    return `${header("Rozpis", "Lekce na soustředění a seminářích")}
      <div class="body">${errorBox()}<div class="empty"><strong>Rozpis zatím není zveřejněný</strong>Jakmile ho trenéři vydají, objeví se tady.</div></div>`;
  }

  const days = parseSchedule(schedule.body);
  const isMine = (row) => row.kind === "lesson" && rowBelongsTo(row.text, name);
  const swaps = (answer.swaps ?? []).filter((swap) => swap.status === "pending");
  // One day at a time: today, or the next day of the schedule.
  const canPick = days.length > 1 && days.every((day) => day.key);
  const today = todayKey();
  const shown = !canPick
    ? "all"
    : state.scheduleDay === "all" || days.some((day) => day.key === state.scheduleDay)
      ? state.scheduleDay
      : (days.find((day) => day.key >= today)?.key ?? "all");
  const trainerChips =
    entries.length > 1
      ? `<div class="chips">${entries
          .map((item) => `<button class="chip ${item.id === schedule.id ? "on" : ""}" data-schedule="${item.id}">${esc(item.title)}</button>`)
          .join("")}</div>`
      : "";
  const dayChips = canPick
    ? `<div class="chips">${days
        .map(
          (day) =>
            `<button class="chip ${day.key === shown ? "on" : ""}" data-sday="${day.key}" style="${day.key < today && day.key !== shown ? "opacity:.6" : ""}">${
              day.key === today ? "Dnes" : esc(weekdayShort(day.key))
            } ${esc(dayShort(day.key))}</button>`,
        )
        .join("")}<button class="chip ${shown === "all" ? "on" : ""}" data-sday="all">Všechny dny</button></div>`
    : "";

  return `${header(schedule.title || "Rozpis", schedule.updatedAt ? `Aktualizováno ${fmt({ day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(schedule.updatedAt))}` : "")}
    <div class="body">${errorBox()}
      ${schedule.cancelTrainings ? `<div class="error">Běžné tréninky se v tyto dny ruší.</div>` : ""}
      ${
        swaps.length
          ? `<div class="coach"><div class="card-title" style="color:inherit">Prohození čekají na potvrzení</div>
            ${swaps.map((swap) => `<div class="small">${esc(weekdayShort(swap.a.date))} ${esc(swap.a.start)} ${esc(swap.a.text)} ⇄ ${esc(weekdayShort(swap.b.date))} ${esc(swap.b.start)} ${esc(swap.b.text)}</div>`).join("")}
            <button class="link" data-web="/rozpis" style="margin-top:8px">Potvrdit na webu</button></div>`
          : ""
      }
      ${trainerChips}${dayChips}
      <div class="cols">
        ${days
          .filter((day) => shown === "all" || day.key === shown)
          .map(
            (day) => `<div class="card"><div class="card-title">${icon("schedule")}${esc(day.key ? capital(dayLong(day.key)) : "Bez data")}</div>
              ${day.rows
                .map((row) => {
                  if (row.kind === "note") {
                    return `<div class="small muted" style="padding:4px 10px">${esc(row.text)}</div>`;
                  }

                  const style =
                    row.kind === "break"
                      ? "color:var(--muted);font-style:italic"
                      : row.kind === "group"
                        ? `${kindStyle("event")};font-weight:700`
                        : isMine(row)
                          ? "background:var(--training-bg);color:var(--training-ink);font-weight:700"
                          : "";

                  return `<div class="row" style="${style}"><time>${esc(row.start)}–${esc(row.end)}</time><span>${esc(row.text)}</span></div>`;
                })
                .join("")}</div>`,
          )
          .join("")}
      </div>
      ${name ? `<p class="small muted" style="margin-top:14px">Zvýrazněné jsou lekce páru ${esc(name)}.</p>` : ""}
    </div>`;
}

// --- Info ---

function viewInfo() {
  const info = state.info;

  if (!info) {
    return `${header("Info", "Oznámení a akce klubu")}<div class="body">${errorBox()}<div class="empty"><strong>Info se nepodařilo načíst</strong></div></div>`;
  }

  const audience = { club: "Jen TK Koškovi", members: "Jen pro přihlášené" };
  // Web addresses in the text open in the browser.
  const linked = (text) =>
    String(text)
      .split(/(https?:\/\/[^\s]+)/)
      .map((part, index) => (index % 2 ? `<button class="link" data-web="${esc(part)}">${esc(part)}</button>` : esc(part)))
      .join("");
  const announcements = [...(info.announcements ?? [])].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  const news = announcements
    .map(
      (item) => `<article class="news ${item.pinned ? "pinned" : ""}">
        <div class="news-meta">${item.pinned ? `${icon("pin").replace("<svg", '<svg style="width:12px;height:12px"')} Připnuté · ` : ""}${esc(
          fmt({ day: "numeric", month: "long", year: "numeric" }).format(new Date(item.createdAt)),
        )}${audience[item.audience] ? ` · ${audience[item.audience]}` : ""}</div>
        <h2>${esc(item.title)}</h2>
        ${item.body ? `<div class="news-body">${linked(item.body)}</div>` : ""}
      </article>`,
    )
    .join("");

  const today = [...(info.today ?? []), ...(info.mine ?? [])];
  const planned = (info.planned ?? [])
    .map(
      (item) => `<div class="side-item">
        <div class="side-date">${esc(dayShort(item.from))}${item.to && item.to !== item.from ? ` – ${esc(dayShort(item.to))}` : ""}</div>
        <b>${esc(item.title)}</b>${item.label ? `<div class="small muted">${esc(item.label)}</div>` : ""}
        ${
          item.link?.startsWith("/soustredeni/")
            ? `<button class="link" data-cx="register" data-id="${esc(item.link.slice(13))}">Přihláška</button>`
            : item.link
              ? `<button class="link" data-web="${esc(item.link)}">Otevřít</button>`
              : ""
        }
      </div>`,
    )
    .join("");

  // Every published trainer's schedule, with its days.
  const schedules = (state.schedule?.schedules ?? [])
    .filter((item) => item.published && item.body)
    .map((item) => {
      const keys = parseSchedule(item.body).map((day) => day.key).filter(Boolean).sort();
      return { id: item.id, range: keys.length ? range(keys[0], keys.at(-1)) : "", title: item.title };
    });
  if (!schedules.length && info.schedule) {
    schedules.push({ id: null, range: range(info.schedule.from, info.schedule.to), title: info.schedule.title });
  }

  const section = (title, iconName, content) =>
    `<section class="side-section"><div class="card-title">${icon(iconName)}${esc(title)}</div>${content}</section>`;

  return `${header("Info", "Oznámení a akce klubu")}
    <div class="split">
      <div class="body">${errorBox()}
        <div class="news-list">${news || `<div class="empty"><strong>Zatím žádné oznámení</strong>Novinky od klubu se objeví tady.</div>`}</div>
      </div>
      <div class="side">
        ${
          today.length
            ? section(
                "Dnes a moje",
                "hall",
                today
                  .map((item) => `<div class="side-item"><div class="side-date">${esc(item.start ?? "")}${item.end ? `–${esc(item.end)}` : ""}</div><b>${esc(item.title ?? "")}</b></div>`)
                  .join(""),
              )
            : ""
        }
        ${
          schedules.length
            ? section(
                schedules.length > 1 ? "Rozpisy" : "Rozpis",
                "schedule",
                schedules
                  .map(
                    (item) => `<button class="side-item side-link" data-open-schedule="${item.id ?? ""}">
                      <b>${esc(item.title)}</b>${item.range ? `<div class="small muted">${esc(item.range)}</div>` : ""}
                      <span class="link">Zobrazit rozpis</span></button>`,
                  )
                  .join(""),
              )
            : ""
        }
        ${myCamps.length ? section("Moje přihlášky", "camps", myCamps.map((item) => `<button class="side-item side-link" data-cx="payment" data-token="${esc(item.token)}"><b>${esc(item.title)}</b><div class="small muted">${esc(myCampState(item)[0])}</div></button>`).join("")) : ""}
        ${section("Plánované akce", "camps", planned || `<p class="muted small" style="margin:0">Nic naplánovaného.</p>`)}
      </div>
    </div>`;
}

// --- Deník ---

const diaryKinds = [
  ["trenink", "Trénink"],
  ["lekce", "Lekce"],
  ["soutez", "Soutěž"],
  ["kondice", "Kondice"],
  ["plan", "Tréninkový plán"],
  ["jine", "Jiné"],
];
const diaryStyles = [
  ["stt", "Standard"],
  ["lat", "Latina"],
  ["both", "Obojí"],
  ["none", "Bez tance"],
];
const kindLabel = (kind) => diaryKinds.find(([value]) => value === kind)?.[1] ?? "Jiné";
const styleLabel = (style) => diaryStyles.find(([value]) => value === style)?.[1] ?? "";
const hoursText = (total) => {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
};

function viewDiary() {
  const diary = state.diary;
  const students = state.students.length
    ? `<div class="chips">
        <button class="chip ${state.diaryPar ? "" : "on"}" data-par="">Můj deník</button>
        ${state.students.map((student) => `<button class="chip ${state.diaryPar === student.key ? "on" : ""}" data-par="${esc(student.key)}">${esc(student.name)}</button>`).join("")}
      </div>`
    : "";

  if (!diary) {
    return `${header("Deník", "Tréninkový deník páru")}
      <div class="body">${errorBox()}${students}
        <div class="empty"><strong>Deník zatím není</strong>${esc(state.diaryError || "Deník má pár, který je v aplikaci spojený.")}
          <button class="btn secondary" data-web="/profil">Spojit pár na webu</button></div></div>`;
  }

  const stats = diary.stats ?? {};
  const total = (stats.stt ?? 0) + (stats.lat ?? 0);
  const weeks = stats.weeks ?? [];
  const most = Math.max(60, ...weeks.map((week) => week.minutes));
  const notes = (diary.entries ?? []).filter((entry) => entry.coachNote);

  const byWeek = new Map();
  for (const entry of diary.entries ?? []) {
    const key = weekStart(entry.date);
    byWeek.set(key, [...(byWeek.get(key) ?? []), entry]);
  }

  const canAdd = diary.couple?.isMember || state.diaryPar;

  return `${header(
    "Deník",
    diary.couple?.name ?? "",
    canAdd ? `<button class="hbtn" data-action="diary-add">${icon("plus").replace("<svg", '<svg style="width:15px;height:15px"')}Přidat</button>` : "",
  )}
  <div class="split">
    <div class="body">${errorBox()}${students}
      <div class="card">
        <div class="metrics">
          <div class="metric"><span>Za 4 týdny</span><b>${esc(hoursText(stats.minutes ?? 0))}</b></div>
          <div class="metric"><span>Jednotek</span><b>${esc(stats.units ?? 0)}</b></div>
          <div class="metric"><span>Průměrná náročnost</span><b>${esc(stats.averageIntensity ?? 0)}/10</b></div>
          <div class="metric"><span>Zátěž</span><b>${esc(stats.load ?? 0)}</b></div>
        </div>
        <div class="share">
          <div style="width:${total ? ((stats.stt ?? 0) / total) * 100 : 0}%;background:var(--accent)"></div>
          <div style="width:${total ? ((stats.lat ?? 0) / total) * 100 : 0}%;background:#e2803c"></div>
        </div>
        <div class="small muted">Standard ${esc(hoursText(stats.stt ?? 0))} · Latina ${esc(hoursText(stats.lat ?? 0))}</div>
        <div class="bars">
          ${weeks
            .map(
              (week) => `<div><div class="bar" title="${esc(hoursText(week.minutes))}">
                <div style="height:${(week.lat / most) * 100}%;background:#e2803c"></div>
                <div style="height:${(week.stt / most) * 100}%;background:var(--accent)"></div>
                <div style="height:${(Math.max(week.minutes - week.lat - week.stt, 0) / most) * 100}%;background:var(--soft)"></div>
              </div><div class="small muted" style="text-align:center">${esc(dayShort(week.start))}</div></div>`,
            )
            .join("")}
        </div>
      </div>
      ${[...byWeek.entries()]
        .map(
          ([week, entries]) =>
            `<div class="week-title">Týden od ${esc(dayShort(week))}</div>${entries.map((entry) => entryCard(entry, diary)).join("")}`,
        )
        .join("") || `<div class="empty"><strong>Zatím žádný záznam</strong>Přidej první trénink tlačítkem Přidat.</div>`}
    </div>
    <div class="side">
      <div class="card-title">${icon("coach")}Od trenérů</div>
      ${
        notes.length
          ? notes
              .map(
                (entry) => `<div class="coach-note" style="margin:0 0 10px">
                  <div class="small" style="font-weight:700">${esc(entry.coachName ?? "Trenér")} · ${esc(dayShort(entry.date))}</div>
                  <div class="note" style="margin-top:2px">${esc(entry.coachNote)}</div></div>`,
              )
              .join("")
          : `<p class="muted small">Poznámky trenérů k tréninkům se objeví tady.</p>`
      }
      ${
        (diary.trainers ?? []).length
          ? `<div class="small muted" style="margin-top:14px">Deník vidí: ${esc(diary.trainers.map((trainer) => trainer.name).join(", "))}</div>`
          : ""
      }
      ${
        (diary.upcoming ?? []).length
          ? `<div class="card-title" style="margin-top:20px">${icon("hall")}Co nás čeká</div>
            ${diary.upcoming.map((item) => `<div class="row" style="background:var(--subtle);margin-top:6px"><time>${esc(dayShort(item.date))} ${esc(item.start ?? "")}</time><span>${esc(item.title)}</span></div>`).join("")}`
          : ""
      }
    </div>
  </div>`;
}

function entryCard(entry, diary) {
  const mine = entry.author === diary.username || (diary.couple?.isMember && !entry.isTrainer);
  const meta = [
    capital(dayLong(entry.date)),
    entry.minutes ? hoursText(entry.minutes) : "",
    styleLabel(entry.style) && entry.style !== "none" ? styleLabel(entry.style) : "",
    entry.intensity ? `náročnost ${entry.intensity}/10` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return `<div class="entry ${entry.kind === "plan" ? "plan" : ""}">
    <div class="entry-top">
      <div class="grow">
        <div style="font-weight:700">${esc(kindLabel(entry.kind))}</div>
        <div class="small muted">${esc(meta)}</div>
      </div>
      ${mine || !diary.couple?.isMember ? `<button class="icon-btn" title="Upravit" data-edit="${entry.id}">${icon("edit").replace("<svg", '<svg style="width:15px;height:15px"')}</button>` : ""}
      ${mine ? `<button class="icon-btn" title="Smazat" data-delete="${entry.id}">${icon("trash").replace("<svg", '<svg style="width:15px;height:15px"')}</button>` : ""}
    </div>
    ${entry.note ? `<div class="note">${esc(entry.note)}</div>` : ""}
    <div class="small muted" style="margin-top:6px">Zapsal/a ${esc(entry.authorName)}${entry.editors?.length ? ` · doplnil/a ${esc(entry.editors.join(", "))}` : ""}</div>
    ${entry.coachNote ? `<div class="coach-note"><div class="small" style="font-weight:700">Poznámka trenéra · ${esc(entry.coachName ?? "")}</div><div class="note" style="margin-top:2px">${esc(entry.coachNote)}</div></div>` : ""}
  </div>`;
}

// The dialog for a new entry or a change; a trainer of the couple writes a
// note to the couple's entry instead.
function diaryDialog(entry) {
  const diary = state.diary;
  const coachOnly = entry && !diary.couple?.isMember && entry.author !== diary.username;
  const value = entry ?? { date: todayKey(), intensity: 6, kind: "trenink", minutes: 90, note: "", style: "both" };

  const form = coachOnly
    ? `<label class="field">Poznámka trenéra<textarea name="coachNote" rows="6">${esc(entry.coachNote ?? "")}</textarea></label>`
    : `<div class="chips" data-group="kind">${diaryKinds.map(([kind, label]) => `<button type="button" class="chip ${value.kind === kind ? "on" : ""}" data-value="${kind}">${label}</button>`).join("")}</div>
      <label class="field">Den<input type="date" name="date" value="${esc(value.date)}" max="${addDays(todayKey(), 60)}"></label>
      <div class="chips" data-group="style">${diaryStyles.map(([style, label]) => `<button type="button" class="chip ${value.style === style ? "on" : ""}" data-value="${style}">${label}</button>`).join("")}</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
        <label class="field">Délka (minuty)<input type="number" name="minutes" min="0" max="720" step="5" value="${esc(value.minutes)}"></label>
        <label class="field">Náročnost 1–10<input type="number" name="intensity" min="0" max="10" value="${esc(value.intensity)}"></label>
      </div>
      <label class="field">Poznámka<textarea name="note" rows="5" maxlength="3000">${esc(value.note)}</textarea></label>`;

  modal.innerHTML = `<div class="overlay"><div class="dialog">
    <div class="header"><div class="grow"><h1 style="font-size:20px">${coachOnly ? "Poznámka trenéra" : entry ? "Upravit záznam" : "Nový záznam"}</h1>
      <p>${esc(diary.couple?.name ?? "")}</p></div></div>
    <form id="diary-form">
      <div class="error" id="form-error" hidden></div>
      ${form}
      <div class="actions"><button type="button" class="btn secondary" data-action="close">Zrušit</button><button class="btn" type="submit">Uložit</button></div>
    </form></div></div>`;

  const formElement = document.getElementById("diary-form");
  formElement.querySelectorAll(".chips").forEach((group) =>
    group.addEventListener("click", (event) => {
      const chip = event.target.closest(".chip");
      if (!chip) return;
      group.querySelectorAll(".chip").forEach((item) => item.classList.toggle("on", item === chip));
    }),
  );

  formElement.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(formElement);
    const par = state.diaryPar || undefined;
    const body = coachOnly
      ? { coachNote: String(data.get("coachNote") ?? ""), par }
      : {
          entry: {
            date: String(data.get("date") ?? ""),
            intensity: Number(data.get("intensity") ?? 0),
            kind: formElement.querySelector('[data-group="kind"] .chip.on')?.dataset.value,
            minutes: Number(data.get("minutes") ?? 0),
            note: String(data.get("note") ?? ""),
            style: formElement.querySelector('[data-group="style"] .chip.on')?.dataset.value,
          },
          par,
        };
    const answer = await api(entry ? "PUT" : "POST", entry ? `/api/denik/${entry.id}` : "/api/denik", body).catch((error) => ({
      body: { message: String(error) },
      status: 0,
    }));

    if (answer.status === 200) {
      modal.innerHTML = "";
      await loadDiary();
      render();
    } else {
      const box = document.getElementById("form-error");
      box.hidden = false;
      box.textContent = answer.body?.message ?? "Nepodařilo se to uložit.";
    }
  });
}

// --- Účet ---

function viewAccount() {
  if (!isSignedIn()) {
    return `${header("Účet", "Přihlášení do aplikace TK Koškovi")}
      <div class="body"><div class="card" style="max-width:420px">
        <form id="login-form">
          <div class="error" id="form-error" hidden></div>
          <label class="field">Uživatelské jméno nebo e-mail<input name="username" autocomplete="username" required></label>
          <label class="field">Heslo<input name="password" type="password" autocomplete="current-password" required></label>
          <div class="actions" style="justify-content:space-between">
            <button type="button" class="link" data-web="/zapomenute-heslo">Zapomenuté heslo</button>
            <button class="btn" type="submit">Přihlásit se</button>
          </div>
        </form>
        <p class="small muted" style="margin-top:14px">Nemáš účet? <button class="link" data-web="/profil">Zaregistruj se na webu</button></p>
      </div></div>`;
  }

  const session = state.session;
  const labels = { camps: "Soustředění", hall: "Sál", lessons: "Lekce", news: "Info", schedule: "Rozpis", stats: "Statistiky", users: "Uživatelé" };
  const levels = { manage: "spravuje", none: "", view: "vidí" };

  return `${header("Účet", session.displayName || session.username)}
    <div class="body"><div class="cols">
      <div class="card">
        <div class="card-title">${icon("account")}Přihlášený účet</div>
        <div style="font-size:17px;font-weight:700">${esc(session.displayName || session.username)}</div>
        <div class="small muted">${esc(session.username)}${session.clubMember ? " · TK Koškovi" : ""}</div>
        <div class="actions" style="justify-content:flex-start;margin-top:16px">
          <button class="btn secondary" data-web="/profil">Profil a pár na webu</button>
          <button class="btn" data-action="logout">Odhlásit se</button>
        </div>
      </div>
      <div class="card">
        <div class="card-title">${icon("admin")}Oprávnění</div>
        ${Object.entries(session.permissions ?? {})
          .filter(([, level]) => level !== "none")
          .map(([key, level]) => `<div class="row" style="background:var(--subtle)"><time>${esc(labels[key] ?? key)}</time><span>${esc(levels[level] ?? level)}</span></div>`)
          .join("")}
      </div>
      <div class="card">
        <div class="card-title">${icon("info")}O aplikaci</div>
        <div class="small muted">TK Koškovi pro Windows ${esc(state.appVersion || "1.1.0")} · data ze sal.tkkoskovi.cz</div>
        <button class="link" data-web="https://app.tkkoskovi.cz" style="margin-top:8px">Aplikace pro telefony</button>
      </div>
    </div></div>`;
}

// --- Events ---

document.addEventListener("click", async (event) => {
  const target = event.target.closest(
    "[data-go],[data-day],[data-action],[data-web],[data-par],[data-edit],[data-delete],[data-schedule],[data-sday],[data-open-schedule]",
  );
  if (!target) return;

  if (target.dataset.openSchedule !== undefined) {
    // From Info: that trainer's schedule.
    state.scheduleId = target.dataset.openSchedule ? Number(target.dataset.openSchedule) : null;
    state.scheduleDay = "";
    go("schedule");
  } else if (target.dataset.schedule !== undefined) {
    state.scheduleId = Number(target.dataset.schedule);
    state.scheduleDay = "";
    render();
  } else if (target.dataset.sday) {
    state.scheduleDay = target.dataset.sday;
    render();
  } else if (target.dataset.go) {
    go(target.dataset.go);
  } else if (target.dataset.web) {
    openWeb(target.dataset.web);
  } else if (target.dataset.day) {
    state.selected = target.dataset.day;
    render();
  } else if (target.dataset.par !== undefined && target.classList.contains("chip") && !target.closest("form")) {
    state.diaryPar = target.dataset.par;
    await loadDiary();
    render();
  } else if (target.dataset.edit) {
    diaryDialog(state.diary?.entries?.find((entry) => String(entry.id) === target.dataset.edit));
  } else if (target.dataset.delete) {
    const entry = state.diary?.entries?.find((item) => String(item.id) === target.dataset.delete);
    if (!entry || !window.confirm(`Smazat záznam ${kindLabel(entry.kind)} z ${dayShort(entry.date)}?`)) return;
    const answer = await api("DELETE", `/api/denik/${entry.id}${state.diaryPar ? `?par=${encodeURIComponent(state.diaryPar)}` : ""}`);
    if (answer.status !== 200) state.error = answer.body?.message ?? "Smazat se nepodařilo.";
    await loadDiary();
    render();
  } else {
    const action = target.dataset.action;

    if (action === "reload") {
      await loadAll();
    } else if (action === "week") {
      state.weekStart = addDays(state.weekStart, Number(target.dataset.step));
      state.selected = state.weekStart;
      render();
    } else if (action === "today") {
      state.weekStart = weekStart(todayKey());
      state.selected = todayKey();
      render();
    } else if (action === "diary-add") {
      diaryDialog(null);
    } else if (action === "close") {
      modal.innerHTML = "";
    } else if (action === "update-show") {
      updateDialog();
    } else if (action === "update") {
      await installUpdate();
    } else if (action === "logout") {
      await api("POST", "/api/auth/logout").catch(() => null);
      state.session = null;
      state.diary = null;
      state.students = [];
      state.diaryPar = "";
      state.section = "account";
      await loadAll();
    }
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && state.updateStep !== "downloading") modal.innerHTML = "";
  if (event.key === "F5") {
    event.preventDefault();
    void loadAll();
  }
});

document.addEventListener("submit", async (event) => {
  if (event.target.id !== "login-form") return;
  event.preventDefault();
  const data = new FormData(event.target);
  const answer = await api("POST", "/api/auth/login", {
    password: String(data.get("password") ?? ""),
    username: String(data.get("username") ?? "").trim(),
  }).catch((error) => ({ body: { message: String(error) }, status: 0 }));

  if (answer.status === 200) {
    state.section = "diary";
    await loadAll();
  } else {
    const box = document.getElementById("form-error");
    box.hidden = false;
    box.textContent = answer.body?.message ?? "Přihlášení se nepovedlo.";
  }
});

// Fresh data every 5 minutes and when the window comes back.
setInterval(() => void loadAll(), 5 * 60_000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) void loadAll();
});

void loadAll();
void checkUpdate();
// A long-open app finds a new version too.
setInterval(() => void checkUpdate(), 3 * 60 * 60_000);
