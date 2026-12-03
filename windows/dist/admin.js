// TK Koškovi for Windows: Správa (as on the web and in the phone apps).
// Tabs by the account's permissions (permissions.ts on the web): events,
// regular trainings, holidays, the visiting trainer's schedule, camps, users
// and the history of changes.
// Loaded before app.js, whose helpers (api, state, esc, render…) it uses.
"use strict";

const permission = (key) => (isSignedIn() ? state.session.permissions?.[key] : undefined);
const adminTabs = [
  { id: "bookings", title: "Akce", allowed: () => permission("hall") === "all" },
  { id: "trainings", title: "Pravidelné tréninky", allowed: () => permission("hall") === "all" },
  { id: "holidays", title: "Prázdniny", allowed: () => permission("hall") === "all" },
  { id: "schedule", title: "Rozpis", allowed: () => permission("schedule") === "edit", web: "/admin/rozpis" },
  { id: "camps", title: "Soustředění", allowed: () => permission("camps") === "manage", web: "/admin/soustredeni" },
  { id: "users", title: "Uživatelé", allowed: () => (permission("users") ?? "none") !== "none" },
  { id: "history", title: "Historie změn", allowed: () => permission("stats") === "view" },
];

// Any part of Správa (can.administer on the web).
const canAdminister = () => adminTabs.some((tab) => tab.allowed());

const admin = {
  bookings: null,
  error: "",
  filter: "events",
  history: null,
  holidays: null,
  loading: false,
  notice: "",
  query: "",
  tab: "",
  trainings: null,
  userGroup: "all",
  userQuery: "",
  users: null,
};

try {
  admin.tab = localStorage.getItem("admin.tab") || "";
} catch {
  admin.tab = "";
}

const adminTab = () => {
  const allowed = adminTabs.filter((tab) => tab.allowed());
  return allowed.find((tab) => tab.id === admin.tab) ?? allowed[0];
};

// --- Loading ---

const adminSources = {
  bookings: ["/api/bookings", (body) => body.bookings ?? []],
  history: ["/api/audit-log", (body) => body.entries ?? []],
  holidays: ["/api/recurring-holidays", (body) => body.holidays ?? []],
  trainings: ["/api/recurring-trainings", (body) => body.trainings ?? []],
  users: ["/api/admin-users", (body) => ({ canManage: body.canManage ?? true, mailOn: Boolean(body.mailOn), requests: body.trainerRequests ?? [], users: body.users ?? [] })],
};

async function loadAdmin(tabId = adminTab()?.id) {
  const source = adminSources[tabId];
  if (!source) return;

  const answer = await api("GET", source[0]);
  if (answer.status !== 200 || !answer.body) {
    throw new Error(answer.body?.message ?? "Data se nepodařilo načíst.");
  }
  admin[tabId] = source[1](answer.body);
}

function refreshAdmin(tabId = adminTab()?.id) {
  admin.loading = true;
  admin.error = "";
  render();
  void loadAdmin(tabId)
    .catch((error) => (admin.error = String(error?.message ?? error)))
    .finally(() => {
      admin.loading = false;
      render();
    });
}

function adminChanged(message, tabId) {
  admin.notice = message;
  refreshAdmin(tabId);
  setTimeout(() => {
    if (admin.notice === message) {
      admin.notice = "";
      render();
    }
  }, 5000);
}

// --- Screen ---

function viewAdmin() {
  const tab = adminTab();
  if (!tab) {
    return `${header("Správa")}<div class="content"><div class="empty">Ke správě nemáš přístup.</div></div>`;
  }

  if (!tab.web && admin[tab.id] === null && !admin.loading && !admin.error) {
    setTimeout(() => refreshAdmin(tab.id));
  }

  const tabs = adminTabs
    .filter((item) => item.allowed())
    .map((item) => `<button class="chip ${item.id === tab.id ? "on" : ""}" data-ax="tab" data-id="${item.id}">${esc(item.title)}</button>`)
    .join("");
  const add = {
    bookings: canAddHall() ? `<button class="hbtn" data-hx="add">${icon("plus").replace("<svg", '<svg style="width:15px;height:15px"')} Přidat akci</button>` : "",
    holidays: `<button class="hbtn" data-ax="holiday-add">${icon("plus").replace("<svg", '<svg style="width:15px;height:15px"')} Přidat prázdniny</button>`,
    trainings: `<button class="hbtn" data-ax="training-add">${icon("plus").replace("<svg", '<svg style="width:15px;height:15px"')} Přidat trénink</button>`,
    users: admin.users?.canManage
      ? `${admin.users.mailOn ? `<button class="hbtn" data-ax="mail-test">Zkušební e-mail</button>` : ""}<button class="hbtn" data-ax="user-add">${icon("plus").replace("<svg", '<svg style="width:15px;height:15px"')} Přidat uživatele</button>`
      : "",
  }[tab.id] ?? "";
  const body = tab.web
    ? `<div class="card" style="max-width:560px"><b>${esc(tab.title)}</b>
        <p class="muted" style="margin:6px 0 14px">Tahle část správy je zatím jen na webu.</p>
        <button class="btn" data-web="${esc(tab.web)}">Otevřít na webu</button></div>`
    : admin[tab.id] === null
      ? `<div class="empty">${admin.error ? "" : "Načítám…"}</div>`
      : { bookings: adminBookings, history: adminHistory, holidays: adminHolidays, trainings: adminTrainings, users: adminUsers }[tab.id]();

  return `${header("Správa", tab.title, add)}
    <div class="content">
      <div class="chips admin-tabs">${tabs}</div>
      ${admin.notice ? `<div class="notice">${esc(admin.notice)}</div>` : ""}
      ${admin.error ? `<div class="error">${esc(admin.error)}</div>` : ""}
      ${body}
    </div>`;
}

const dateBadge = (key) =>
  `<div class="date-badge"><small>${esc(weekdayShort(key))}</small><b>${dateOf(key).getDate()}</b><small>${esc(fmt({ month: "short" }).format(dateOf(key)).replace(".", ""))}</small></div>`;

// --- Akce ---

const bookingFilters = [
  ["events", "Akce"],
  ["trainings", "Tréninky"],
  ["busy", "Obsazeno"],
  ["cleanup", "Čeká na úklid"],
  ["lessons", "Lekce"],
  ["all", "Vše"],
];

function matchesBookingFilter(booking) {
  const lesson = booking.bookingKind === "individual-lesson";
  const training = isTraining(booking);
  const busy = !training && booking.status === "maintenance";
  switch (admin.filter) {
    case "events":
      return !lesson && !busy && !training;
    case "trainings":
      return training;
    case "busy":
      return busy;
    case "cleanup":
      return Boolean(booking.cleanupRequired && !booking.cleanedAt);
    case "lessons":
      return lesson;
    default:
      return true;
  }
}

const normalize = (text) =>
  String(text ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

function adminBookings() {
  const today = todayKey();
  const query = normalize(admin.query);
  const list = admin.bookings
    .filter((booking) => booking.status !== "cancelled" && booking.status !== "declined")
    // Waiting for cleaning stays visible after the day.
    .filter((booking) => booking.date >= today || (admin.filter === "cleanup" && booking.cleanupRequired && !booking.cleanedAt))
    .filter(matchesBookingFilter)
    .filter((booking) => !query || normalize(`${booking.title} ${booking.organizer ?? ""} ${booking.trainer ?? ""} ${booking.createdBy ?? ""}`).includes(query))
    .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
  const days = [...new Set(list.map((booking) => booking.date))];

  const toolbar = `<div class="admin-toolbar">
    <input class="search" data-ax="query" placeholder="Hledat název, trenéra, autora" value="${esc(admin.query)}">
    <div class="chips">${bookingFilters
      .map(([value, label]) => `<button class="chip ${admin.filter === value ? "on" : ""}" data-ax="filter" data-id="${value}">${label}</button>`)
      .join("")}</div>
  </div>`;

  if (!days.length) {
    return `${toolbar}<div class="empty">Žádné nadcházející akce.</div>`;
  }

  return `${toolbar}<div class="admin-list">${days
    .map(
      (day) => `<div class="admin-day">${dateBadge(day)}<div class="admin-day-items">${list
        .filter((booking) => booking.date === day)
        .map((booking) => {
          const kind = bookingKind(booking);
          const by = booking.createdBy ? ` · přidal/a ${booking.createdBy}` : "";
          return `<button class="card day-item" data-ax="booking" data-id="${esc(booking.id)}" style="${kindStyle(kind.style)}">
            <div class="grow"><b>${esc(booking.title)}</b><div class="small">${esc(booking.start)}–${esc(booking.end)} · ${esc(kind.label)}${esc(by)}</div></div>
          </button>`;
        })
        .join("")}</div></div>`,
    )
    .join("")}</div>`;
}

// --- Pravidelné tréninky ---

const trainingStates = { finished: "Skončil", paused: "Pozastaven", upcoming: "Začne" };

function adminTrainings() {
  if (!admin.trainings.length) {
    return `<div class="empty">Žádné pravidelné tréninky.</div>`;
  }

  return `<div class="week-cards">${weekdayNames
    .map((name, index) => {
      const day = admin.trainings.filter((training) => training.weekday === index + 1).sort((a, b) => a.start.localeCompare(b.start));
      if (!day.length) return "";
      return `<div class="card"><h3 style="margin:0 0 10px">${name}</h3>${day
        .map((training) => {
          const state = training.status?.state;
          const badge = state && state !== "active" ? `<span class="pill" style="${kindStyle(state === "paused" ? "cleanup" : "busy")}">${trainingStates[state] ?? state}</span>` : "";
          return `<button class="card day-item" data-ax="training" data-id="${esc(training.key)}" style="${kindStyle("training")}">
            <div class="time"><b>${esc(training.start)}</b><small>${esc(training.end)}</small></div>
            <div class="grow"><b>${esc(training.alternateTitle ? `${training.title} / ${training.alternateTitle}` : training.title)}</b>${training.trainer ? `<div class="small">${esc(training.trainer)}</div>` : ""}</div>
            ${badge}
          </button>`;
        })
        .join("")}</div>`;
    })
    .join("")}</div>`;
}

function trainingStatusText(status) {
  if (!status) return "";
  const parts = [`Stav: ${(trainingStates[status.state] ?? "Běží").toLowerCase()}`];
  if (status.heldLessons != null && status.remainingLessons != null) {
    parts.push(`proběhlo ${status.heldLessons}, zbývá ${status.remainingLessons}`);
  }
  if (status.lastDate) parts.push(`poslední ${dayLong(status.lastDate)}`);
  return parts.join(" · ");
}

function trainingDialog(training) {
  const today = todayKey();
  const form = formDialog({
    body: `<label class="field">Název<input name="title" required maxlength="120" placeholder="např. Junioři" value="${esc(training?.title ?? "")}"></label>
      <div class="two">
        <label class="field">Střídavý název (každý druhý týden)<input name="alternateTitle" maxlength="120" placeholder="nepovinné" value="${esc(training?.alternateTitle ?? "")}"></label>
        <label class="field">Trenér<input name="trainer" maxlength="80" placeholder="nepovinné" value="${esc(training?.trainer ?? "")}"></label>
      </div>
      <div class="three">
        <label class="field">Den<select name="weekday">${weekdayNames
          .map((name, index) => `<option value="${index + 1}" ${(training?.weekday ?? 1) === index + 1 ? "selected" : ""}>${name}</option>`)
          .join("")}</select></label>
        <label class="field">Od<input type="time" name="start" step="300" required value="${esc(training?.start ?? "17:00")}"></label>
        <label class="field">Do<input type="time" name="end" step="300" required value="${esc(training?.end ?? "18:00")}"></label>
      </div>
      <label class="check"><input type="checkbox" name="hasPeriod" ${training?.validFrom || training?.validUntil ? "checked" : ""}> Jen v určitém období</label>
      <label class="check"><input type="checkbox" name="isCourse" ${training?.lessonCount ? "checked" : ""}> Kurz na počet lekcí</label>
      <div class="three" data-part="period">
        <label class="field" data-part="from">Od<input type="date" name="validFrom" value="${esc(training?.validFrom ?? today)}"></label>
        <label class="field" data-part="until">Do<input type="date" name="validUntil" value="${esc(training?.validUntil ?? today)}"></label>
        <label class="field" data-part="count">Počet lekcí<input type="number" name="lessonCount" min="1" max="200" value="${esc(training?.lessonCount ?? 10)}"></label>
      </div>
      ${training?.status ? `<p class="small muted" style="margin:0">${esc(trainingStatusText(training.status))}</p>` : ""}
      <label class="check"><input type="checkbox" name="isPaused" ${training?.pausedFrom ? "checked" : ""}> Pozastavit (trénink v tom období neproběhne)</label>
      <div class="two" data-part="pause">
        <label class="field">Pauza od<input type="date" name="pausedFrom" value="${esc(training?.pausedFrom ?? today)}"></label>
        <label class="field">Pauza do<input type="date" name="pausedUntil" value="${esc(training?.pausedUntil ?? today)}"></label>
      </div>
      ${training ? `<button type="button" class="btn danger" data-ax="training-delete" data-id="${esc(training.key)}" style="justify-self:start">Smazat trénink</button>` : ""}`,
    onSubmit: async () => {
      const value = (name) => form.querySelector(`[name="${name}"]`).value.trim();
      const checked = (name) => form.querySelector(`[name="${name}"]`).checked;
      const body = {
        alternateTitle: value("alternateTitle"),
        end: value("end"),
        start: value("start"),
        title: value("title"),
        trainer: value("trainer"),
        weekday: Number(value("weekday")),
      };
      if (checked("hasPeriod") || checked("isCourse")) body.validFrom = value("validFrom");
      if (checked("hasPeriod") && !checked("isCourse")) body.validUntil = value("validUntil");
      if (checked("isCourse")) body.lessonCount = Number(value("lessonCount"));
      if (checked("isPaused")) {
        body.pausedFrom = value("pausedFrom");
        body.pausedUntil = value("pausedUntil");
      }
      if (training) body.key = training.key;

      const answer = await api(training ? "PUT" : "POST", "/api/recurring-trainings", body);
      const result = outcome(answer, training ? "Trénink je uložený." : "Trénink je přidaný.");
      if (result.ok) {
        adminChanged(result.message, "trainings");
        void loadHall().catch(() => undefined);
      }
      return result;
    },
    subtitle: training ? training.title : "Každý týden ve stejný čas",
    title: training ? "Upravit trénink" : "Nový trénink",
    width: 600,
  });

  const update = () => {
    const period = form.querySelector('[name="hasPeriod"]').checked;
    const course = form.querySelector('[name="isCourse"]').checked;
    form.querySelector('[data-part="period"]').hidden = !period && !course;
    form.querySelector('[data-part="until"]').hidden = !period || course;
    form.querySelector('[data-part="count"]').hidden = !course;
    form.querySelector('[data-part="pause"]').hidden = !form.querySelector('[name="isPaused"]').checked;
  };
  form.addEventListener("change", update);
  update();
}

// --- Prázdniny ---

function adminHolidays() {
  if (!admin.holidays.length) {
    return `<div class="empty">Žádné prázdniny. Tréninky běží každý týden.</div>`;
  }

  const today = todayKey();
  return `<div class="admin-list" style="max-width:720px">${[...admin.holidays]
    .sort((a, b) => a.start.localeCompare(b.start))
    .map(
      (holiday) => `<div class="card list-row ${holiday.end < today ? "past" : ""}">
        <div class="grow"><b>${esc(holiday.label)}</b><div class="small muted">${esc(capital(dayLong(holiday.start)))} – ${esc(dayLong(holiday.end))}</div></div>
        <button class="btn secondary" data-ax="holiday-delete" data-id="${esc(holiday.id)}" title="Smazat">${icon("trash").replace("<svg", '<svg style="width:15px;height:15px"')}</button>
      </div>`,
    )
    .join("")}</div>`;
}

function holidayDialog() {
  const today = todayKey();
  const form = formDialog({
    body: `<label class="field">Název<input name="label" required maxlength="80" value="Prázdniny"></label>
      <div class="two">
        <label class="field">Od<input type="date" name="start" required value="${today}"></label>
        <label class="field">Do<input type="date" name="end" required value="${today}"></label>
      </div>`,
    onSubmit: async () => {
      const value = (name) => form.querySelector(`[name="${name}"]`).value.trim();
      const answer = await api("POST", "/api/recurring-holidays", { end: value("end"), label: value("label"), start: value("start") });
      const result = outcome(answer, "Prázdniny jsou přidané.");
      if (result.ok) {
        adminChanged("Prázdniny jsou přidané.", "holidays");
        void loadHall().catch(() => undefined);
      }
      return result;
    },
    submit: "Přidat",
    subtitle: "Tréninky v tom období neproběhnou",
    title: "Nové prázdniny",
    width: 480,
  });
  form.querySelector('[name="start"]').addEventListener("change", (event) => {
    const end = form.querySelector('[name="end"]');
    if (end.value < event.target.value) end.value = event.target.value;
  });
}

// --- Historie změn ---

const auditActions = {
  "booking.clean": ["potvrdil/a úklid", "training"],
  "booking.create": ["přidal/a akci", "event"],
  "booking.delete": ["smazal/a akci", "busy"],
  "booking.rename": ["přejmenoval/a", "training"],
  "booking.undo": ["vrátil/a změnu", "cleanup"],
  "booking.update": ["upravil/a akci", "training"],
};

// As on the web: the main administrator undoes anything that can be; others
// only bring back what they deleted themselves.
function canUndo(entry) {
  const main = state.session?.role === "admin";
  if (!main && (entry.action !== "booking.delete" || entry.actor !== state.session?.username)) return false;
  if (entry.action === "booking.create") return Boolean(entry.bookingId);
  if (entry.action === "booking.delete") return Boolean(entry.details?.booking && entry.details.booking.date >= todayKey());
  if (entry.action === "booking.update" || entry.action === "booking.clean") return Boolean(entry.details?.previousBooking);
  return false;
}

function adminHistory() {
  const main = state.session?.role === "admin";
  const intro = main ? "" : `<p class="muted" style="margin:0 0 12px">Vidíš jen akce, které jsi smazal/a ty. Dokud termín neproběhne, můžeš je vrátit.</p>`;
  if (!admin.history.length) {
    return `${intro}<div class="empty">Zatím tu nejsou žádné změny.</div>`;
  }

  const when = fmt({ day: "numeric", hour: "2-digit", minute: "2-digit", month: "numeric" });
  return `${intro}<div class="card history">${admin.history
    .map((entry) => {
      const [label, style] = auditActions[entry.action] ?? [entry.action, "event"];
      const date = entry.details?.date ?? entry.details?.booking?.date;
      return `<div class="history-row">
        <span class="history-time">${esc(when.format(new Date(entry.timestamp)))}</span>
        <span class="grow"><b>${esc(entry.actor)}</b> <span class="pill" style="${kindStyle(style)}">${esc(label)}</span> ${esc(entry.details?.title ?? "")}${date ? `<span class="muted"> · ${esc(dayLong(date))}</span>` : ""}</span>
        ${canUndo(entry) ? `<button class="btn secondary small-btn" data-ax="undo" data-id="${esc(entry.timestamp)}">Vrátit</button>` : ""}
      </div>`;
    })
    .join("")}</div>${main ? `<p class="small muted">Zobrazeno posledních 100 změn.</p>` : ""}`;
}

// --- Uživatelé ---

const roleLabels = { admin: "Hlavní správce", manager: "Správa sálu", trainer: "Trenér", viewer: "Tanečník" };
const roleStyles = { admin: "busy", manager: "event", trainer: "free", viewer: "training" };
const permissionSections = [
  ["hall", "Kalendář sálu", [["view", "Vidí"], ["own", "Přidává své akce"], ["all", "Upravuje vše"]]],
  ["lessons", "Lekce", [["none", "Nevidí"], ["view", "Vidí trenéry"], ["trainer", "Vlastní kalendář (trenér)"], ["all", "Spravuje všechny"]]],
  ["schedule", "Rozpis", [["view", "Vidí"], ["edit", "Upravuje"]]],
  ["news", "Info (oznámení)", [["view", "Vidí"], ["edit", "Přidává a upravuje"]]],
  ["camps", "Soustředění", [["none", "Nespravuje"], ["manage", "Spravuje přihlášky"]]],
  ["users", "Uživatelé", [["none", "Nevidí"], ["view", "Vidí (bez e-mailů)"], ["manage", "Spravuje"]]],
  ["stats", "Přehled a historie", [["none", "Nevidí"], ["view", "Vidí"]]],
];
const permissionPresets = {
  manager: { camps: "manage", hall: "all", lessons: "view", news: "edit", schedule: "edit", stats: "view", users: "none" },
  trainer: { camps: "none", hall: "own", lessons: "trainer", news: "view", schedule: "view", stats: "none", users: "none" },
  viewer: { camps: "none", hall: "view", lessons: "view", news: "view", schedule: "view", stats: "none", users: "none" },
};

const userGroups = [
  ["all", "Všichni"],
  ["club", "TK Koškovi"],
  ["others", "Bez označení TK"],
  ["noEmail", "Bez e-mailu"],
];

function inUserGroup(user, group) {
  if (group === "noEmail") return !user.email && user.role !== "admin";
  return group === "all" || (user.clubMember === true) === (group === "club");
}

function userBadge(user) {
  if (user.role === "admin") return [roleLabels.admin, roleStyles.admin];
  if (user.preset) return [roleLabels[user.preset] ?? user.preset, roleStyles[user.preset] ?? "training"];
  return user.permissions ? ["Vlastní práva", "cleanup"] : [roleLabels[user.role] ?? user.role, roleStyles[user.role] ?? "training"];
}

function adminUsers() {
  const { canManage, requests, users } = admin.users;
  const query = normalize(admin.userQuery.trim());
  const found = users.filter((user) => !query || normalize(`${user.username} ${user.displayName ?? ""} ${user.email ?? ""}`).includes(query));
  const showGroups = users.some((user) => user.clubMember != null);
  const list = showGroups ? found.filter((user) => inUserGroup(user, admin.userGroup)) : found;
  const when = fmt({ day: "numeric", hour: "2-digit", minute: "2-digit", month: "numeric" });

  const pending = requests.length
    ? `<div class="card requests"><div class="card-title">Žádosti o trenérský účet (${requests.length})</div>${requests
        .map((request) => {
          const name = [request.firstName, request.lastName].filter(Boolean).join(" ") || request.username;
          const detail = [request.username, request.email, request.requestedAt ? when.format(new Date(request.requestedAt)) : ""].filter(Boolean).join(" · ");
          return `<div class="list-row"><div class="grow"><b>${esc(name)}</b><div class="small muted">${esc(detail)}</div></div>
            <button class="btn secondary" data-ax="user-request" data-decision="decline" data-id="${esc(request.username)}">Zamítnout</button>
            <button class="btn" data-ax="user-request" data-decision="approve" data-id="${esc(request.username)}">Schválit</button></div>`;
        })
        .join("")}</div>`
    : "";

  const toolbar = `<div class="admin-toolbar">
    <input class="search" data-ax="user-query" placeholder="Hledat jméno${canManage ? " nebo e-mail" : ""}" value="${esc(admin.userQuery)}">
    ${showGroups ? `<div class="chips">${userGroups
      .map(([value, label]) => `<button class="chip ${admin.userGroup === value ? "on" : ""}" data-ax="user-group" data-id="${value}">${label} (${found.filter((user) => inUserGroup(user, value)).length})</button>`)
      .join("")}</div>` : ""}
  </div>`;

  const rows = list
    .map((user) => {
      const name = user.displayName || user.username;
      const [badge, style] = userBadge(user);
      const detail = [user.displayName ? user.username : "", user.email].filter(Boolean).join(" · ");
      return `<button class="card user-row" data-ax="user" data-id="${esc(user.username)}" ${canManage ? "" : "disabled"}>
        <span class="avatar">${esc(name.charAt(0).toUpperCase())}</span>
        <span class="grow"><b>${esc(name)}</b><span class="small muted">${esc(detail)}</span>
          ${canManage && !user.email && user.role !== "admin" ? `<span class="small warn-text">bez e-mailu</span>` : ""}</span>
        ${user.clubMember ? `<span class="pill" style="${kindStyle("training")}" title="TK Koškovi">TK</span>` : ""}
        <span class="pill" style="${kindStyle(style)}">${esc(badge)}</span>
      </button>`;
    })
    .join("");

  return `${pending}${toolbar}
    ${canManage ? "" : `<p class="muted" style="margin:0 0 12px">Seznam vidíš bez e-mailů, měnit ho nemůžeš.</p>`}
    <div class="user-grid">${rows || `<div class="empty">Nikdo takový tu není.</div>`}</div>
    <p class="small muted">Uživatelů celkem: ${users.length}</p>`;
}

function userDialog(user) {
  const isMain = user?.role === "admin";
  const current = user ? user.permissions ?? permissionPresets[user.role] ?? permissionPresets.viewer : permissionPresets.viewer;
  const preset = user ? (user.preset ?? (user.permissions ? "" : user.role)) : "viewer";
  const when = fmt({ day: "numeric", hour: "2-digit", minute: "2-digit", month: "numeric", year: "numeric" });
  const mailOn = admin.users.mailOn;

  const facts = user
    ? `<div class="facts">
        <span>Přihlašovací jméno</span><b>${esc(user.username)}</b>
        ${user.createdAt ? `<span>Vytvořen</span><b>${esc(when.format(new Date(user.createdAt)))}</b>` : ""}
        ${user.createdBy ? `<span>Kým / jak</span><b>${esc(user.createdBy)}</b>` : ""}
      </div>`
    : `<label class="field">Přihlašovací jméno<input name="username" required minlength="3" maxlength="60" autocomplete="off" spellcheck="false"></label>`;

  const email = user && !isMain
    ? `<div class="section"><label class="field">E-mail<input type="email" name="email" maxlength="200" placeholder="jana@seznam.cz" value="${esc(user.email ?? "")}"></label>
        ${user.email ? "" : `<p class="small muted" style="margin:4px 0 0">Účet nemá e-mail, odkaz na nové heslo mu nepůjde poslat.</p>`}
        <div style="display:flex;gap:10px;align-items:center;margin-top:8px">
          <button type="button" class="btn secondary" data-ax="user-link" data-id="${esc(user.username)}" ${mailOn && user.email ? "" : "disabled"}>Poslat odkaz na nové heslo</button>
          <span class="small muted" id="link-note">${mailOn ? "" : "Půjde to, až bude na serveru zapnuté posílání e-mailů."}</span>
        </div></div>`
    : "";

  const club = user && user.clubMember != null
    ? `<label class="check"><input type="checkbox" name="clubMember" ${user.clubMember ? "checked" : ""}><span><b>TK Koškovi</b><br><span class="small muted">Člen klubu, vidí i soustředění jen pro TK Koškovi.</span></span></label>`
    : "";

  const rights = isMain
    ? `<p class="small muted">Hlavní správce smí všechno, jeho práva měnit nejde.</p>`
    : `<div class="section"><div class="small muted" style="font-weight:700;margin-bottom:6px">Předvolba</div>
        <div class="chips" data-group="preset">${Object.keys(permissionPresets)
          .map((role) => `<button type="button" class="chip ${preset === role ? "on" : ""}" data-value="${role}">${roleLabels[role]}</button>`)
          .join("")}</div>
        ${user ? `<div class="rights">${permissionSections
          .map(([key, label, options]) => `<label class="field">${label}<select name="perm-${key}">${options
            .map(([value, text]) => `<option value="${value}" ${current[key] === value ? "selected" : ""}>${text}</option>`)
            .join("")}</select></label>`)
          .join("")}</div>
        <p class="small muted" style="margin:6px 0 0">Předvolba nastaví sekce, pak je můžeš upravit.</p>` : ""}
      </div>`;

  const password = `<div class="section"><label class="field">${user ? "Nové heslo" : "Heslo (aspoň 8 znaků)"}<input type="password" name="password" autocomplete="new-password" ${user ? 'placeholder="nevyplněno = beze změny"' : "required minlength=\"8\""}></label>
    ${user ? `<p class="small muted" style="margin:4px 0 0">Nové heslo předej uživateli osobně, dosavadní přestane platit.</p>` : ""}</div>`;

  const form = formDialog({
    body: `${facts}${email}${club}${rights}${password}
      ${user && !isMain ? `<button type="button" class="btn danger" data-ax="user-delete" data-id="${esc(user.username)}" style="justify-self:start">Smazat účet</button>` : ""}`,
    onSubmit: async () => {
      const value = (name) => form.querySelector(`[name="${name}"]`)?.value.trim() ?? "";
      const newPassword = form.querySelector('[name="password"]').value;
      if (newPassword && newPassword.length < 8) return { message: "Heslo musí mít aspoň 8 znaků.", ok: false };

      const name = user?.username ?? value("username");
      const role = chipValue(form, "preset") || user?.role || "viewer";
      const messages = [];
      const send = async (method, body) => {
        const answer = await api(method, "/api/admin-users", body);
        if (answer.status !== 200) throw new Error(answer.body?.message ?? "Nepodařilo se to uložit.");
        if (answer.body?.message) messages.push(answer.body.message);
      };

      try {
        if (user && !isMain) {
          const permissions = Object.fromEntries(permissionSections.map(([key]) => [key, value(`perm-${key}`)]));
          const changed = role !== user.role || permissionSections.some(([key]) => permissions[key] !== current[key]);
          if (changed) await send("PATCH", { permissions, role, username: name });
        }
        const member = form.querySelector('[name="clubMember"]');
        if (user && member && member.checked !== Boolean(user.clubMember)) {
          await send("PATCH", { clubMember: member.checked, username: name });
        }
        const wantedEmail = value("email").toLowerCase();
        if (user && !isMain && wantedEmail !== (user.email ?? "")) {
          await send("PATCH", { email: wantedEmail, username: name });
        }
        if (!user || newPassword) {
          const body = { username: name };
          if (!user) body.role = role;
          if (newPassword) body.password = newPassword;
          await send("POST", body);
        }
      } catch (error) {
        if (messages.length) refreshAdmin("users");
        return { message: [...messages, error.message].join(" "), ok: false };
      }

      if (messages.length) adminChanged(messages.join(" "), "users");
      return { message: "", ok: true };
    },
    subtitle: user ? (user.displayName ? user.username : roleLabels[user.role] ?? "") : "Účet s heslem, které mu předáš",
    title: user ? user.displayName || user.username : "Nový uživatel",
    width: 620,
  });

  // A preset fills in the sections (only when chosen, so custom ones stay).
  form.addEventListener("chips", () => {
    const chosen = permissionPresets[chipValue(form, "preset")];
    if (!chosen) return;
    for (const [key] of permissionSections) {
      const select = form.querySelector(`[name="perm-${key}"]`);
      if (select) select.value = chosen[key];
    }
  });
  // Changing a section by hand: no preset any more.
  form.addEventListener("change", (event) => {
    if (!event.target.name?.startsWith("perm-")) return;
    const values = Object.fromEntries(permissionSections.map(([key]) => [key, form.querySelector(`[name="perm-${key}"]`).value]));
    const match = Object.keys(permissionPresets).find((role) => permissionSections.every(([key]) => permissionPresets[role][key] === values[key]));
    form.querySelectorAll('[data-group="preset"] .chip').forEach((chip) => chip.classList.toggle("on", chip.dataset.value === match));
  });
}

function mailTestDialog() {
  const form = formDialog({
    body: `<label class="field">Komu<input type="email" name="to" required maxlength="200" placeholder="tvuj@email.cz"></label>
      <p class="small muted" style="margin:0">Pošle krátký e-mail, aby bylo vidět, že posílání funguje.</p>`,
    onSubmit: async () => {
      const answer = await api("POST", "/api/admin-users/zkusebni-email", { to: form.querySelector('[name="to"]').value.trim() });
      const result = outcome(answer, "E-mail je odeslaný.");
      if (result.ok) adminChanged(result.message, "users");
      return result;
    },
    submit: "Poslat",
    title: "Zkušební e-mail",
    width: 460,
  });
}

// --- Clicks ---

document.addEventListener("click", async (event) => {
  const target = event.target.closest("[data-ax]");
  if (!target || target.matches("input")) return;
  const action = target.dataset.ax;
  const id = target.dataset.id;

  if (action === "tab") {
    admin.tab = id;
    admin.error = "";
    try {
      localStorage.setItem("admin.tab", id);
    } catch {
      // Only a convenience.
    }
    if (adminSources[id]) {
      refreshAdmin(id);
    } else {
      render();
    }
  } else if (action === "filter") {
    admin.filter = id;
    render();
  } else if (action === "booking") {
    const booking = admin.bookings?.find((item) => item.id === id);
    if (booking) bookingDialog(booking);
  } else if (action === "training") {
    trainingDialog(admin.trainings?.find((item) => item.key === id));
  } else if (action === "training-add") {
    trainingDialog(null);
  } else if (action === "training-delete") {
    const training = admin.trainings?.find((item) => item.key === id);
    if (!training || !confirm(`Smazat trénink ${training.title}? Zmizí z kalendáře ve všech týdnech.`)) return;
    const answer = await api("DELETE", "/api/recurring-trainings", { key: id });
    if (answer.status !== 200) return dialogError(answer.body?.message ?? "Smazat se nepodařilo.");
    modal.innerHTML = "";
    adminChanged("Trénink je smazaný.", "trainings");
    void loadHall().catch(() => undefined);
  } else if (action === "holiday-add") {
    holidayDialog();
  } else if (action === "holiday-delete") {
    const holiday = admin.holidays?.find((item) => item.id === id);
    if (!holiday || !confirm(`Smazat ${holiday.label}? Tréninky v tom období se zase objeví.`)) return;
    const answer = await api("DELETE", "/api/recurring-holidays", { id });
    if (answer.status !== 200) {
      admin.error = answer.body?.message ?? "Smazat se nepodařilo.";
      return render();
    }
    adminChanged("Prázdniny jsou smazané.", "holidays");
    void loadHall().catch(() => undefined);
  } else if (action === "user-group") {
    admin.userGroup = id;
    render();
  } else if (action === "user") {
    const user = admin.users?.users.find((item) => item.username === id);
    if (user && admin.users.canManage) userDialog(user);
  } else if (action === "user-add") {
    userDialog(null);
  } else if (action === "user-request") {
    const answer = await api("PATCH", "/api/admin-users", { trainerRequest: target.dataset.decision, username: id });
    if (answer.status !== 200) {
      admin.error = answer.body?.message ?? "Nepodařilo se to.";
      return render();
    }
    adminChanged(answer.body?.message ?? "Hotovo.", "users");
  } else if (action === "user-link") {
    const note = document.getElementById("link-note");
    target.disabled = true;
    const answer = await api("POST", "/api/admin-users/odkaz", { username: id });
    target.disabled = false;
    if (note) note.textContent = answer.body?.message ?? (answer.status === 200 ? "Odkaz je odeslaný." : "Odkaz se nepodařilo poslat.");
  } else if (action === "user-delete") {
    if (!confirm(`Smazat účet ${id}? Účet se smaže i s údaji. Potvrzené lekce u trenérů a akce v sále zůstanou.`)) return;
    const answer = await api("DELETE", "/api/admin-users", { username: id });
    if (answer.status !== 200) return dialogError(answer.body?.message ?? "Smazat se nepodařilo.");
    modal.innerHTML = "";
    adminChanged(answer.body?.message ?? "Účet je smazaný.", "users");
  } else if (action === "mail-test") {
    mailTestDialog();
  } else if (action === "undo") {
    if (!confirm("Vrátit tuhle změnu?")) return;
    const answer = await api("POST", "/api/audit-log/undo", { timestamp: id });
    if (answer.status !== 200) {
      admin.error = answer.body?.message ?? "Změnu se nepodařilo vrátit.";
      return render();
    }
    adminChanged(answer.body?.message ?? "Změna je vrácená.", "history");
    void loadHall().catch(() => undefined);
  }
});

// Searching keeps the field focused while the list changes.
document.addEventListener("input", (event) => {
  const which = event.target.dataset?.ax;
  if (which !== "query" && which !== "user-query") return;
  admin[which === "query" ? "query" : "userQuery"] = event.target.value;
  const position = event.target.selectionStart;
  render();
  const field = main.querySelector(`[data-ax="${which}"]`);
  field?.focus();
  field?.setSelectionRange(position, position);
});
