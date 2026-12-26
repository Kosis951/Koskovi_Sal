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
  { id: "schedule", title: "Rozpis", allowed: () => permission("schedule") === "edit" },
  { id: "requests", title: "Žádosti z rozpisu", allowed: () => permission("schedule") === "edit" },
  { id: "camps", title: "Soustředění", allowed: () => permission("camps") === "manage" },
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
  // Soustředění: the list, the shared account and what is open over it
  // (registrations, the editor or the lesson plan).
  account: "",
  campView: null,
  camps: null,
  // Rozpis: the list, the open schedule and the saved one, phone numbers by
  // name, people whose WhatsApp was opened; requests from the schedule.
  draft: null,
  hasList: false,
  opened: new Set(),
  phones: {},
  requests: null,
  requestsAll: false,
  savedDraft: null,
  schedule: null,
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
  camps: () => loadCampsAdmin(),
  history: ["/api/audit-log", (body) => body.entries ?? []],
  holidays: ["/api/recurring-holidays", (body) => body.holidays ?? []],
  requests: ["/api/rozpis/zadosti", (body) => body.requests ?? []],
  schedule: () => loadScheduleAdmin(),
  trainings: ["/api/recurring-trainings", (body) => body.trainings ?? []],
  users: ["/api/admin-users", (body) => ({ canManage: body.canManage ?? true, mailOn: Boolean(body.mailOn), requests: body.trainerRequests ?? [], users: body.users ?? [] })],
};

async function loadAdmin(tabId = adminTab()?.id) {
  const source = adminSources[tabId];
  if (!source) return;

  if (typeof source === "function") {
    admin[tabId] = await source();
    return;
  }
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
    camps: admin.campView ? "" : `<button class="hbtn" data-ax="camp-new">${icon("plus").replace("<svg", '<svg style="width:15px;height:15px"')} Nové soustředění</button>`,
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
      : { bookings: adminBookings, history: adminHistory, holidays: adminHolidays, trainings: adminTrainings, users: adminUsers, schedule: adminSchedule, requests: adminRequests, camps: adminCamps }[tab.id]();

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
  ["busy", "Obsazeno a zavřeno"],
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
          ${user.partner ? `<span class="small muted">v páru: ${esc(user.partner.name)}</span>` : ""}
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

  // The other account of the couple: put together at once, nobody confirms it.
  const accountName = (item) => [item.firstName, item.lastName].filter(Boolean).join(" ") || item.displayName || item.username;
  const asked = new Set((user?.partnerAsked ?? []).map((item) => item.username));
  const free = user ? admin.users.users.filter((item) => item.username !== user.username && !item.partner) : [];
  free.sort((left, right) => (left.lastName ?? "").localeCompare(right.lastName ?? "", "cs") || accountName(left).localeCompare(accountName(right), "cs"));
  const partnerOption = (item) => `<option value="${esc(item.username)}">${esc(item.lastName ? [item.lastName, item.firstName].filter(Boolean).join(" ") : accountName(item))} (${esc(item.username)})</option>`;
  const waiting = free.filter((item) => asked.has(item.username));
  const partner = user?.partnerAsked
    ? `<div class="section"><label class="field">Partner / partnerka<select name="partner"><option value="">– bez partnera –</option>${
        user.partner ? `<option value="${esc(user.partner.username)}" selected>${esc(user.partner.name)}</option>` : ""
      }${waiting.length ? `<optgroup label="Žádost čeká na potvrzení">${waiting.map(partnerOption).join("")}</optgroup>` : ""}<optgroup label="Účty bez partnera">${free
        .filter((item) => !asked.has(item.username))
        .map(partnerOption)
        .join("")}</optgroup></select></label>
        <p class="small muted" style="margin:4px 0 0">Spojí se hned, nikdo nic nepotvrzuje. Oba pak vidí lekce toho druhého a mají společný tréninkový deník.</p></div>`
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
    body: `${facts}${partner}${email}${club}${rights}${password}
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
        const wantedPartner = value("partner");
        const currentPartner = user?.partner?.username ?? "";
        if (user?.partnerAsked && wantedPartner !== currentPartner) {
          if (currentPartner) await send("PATCH", { partner: "", username: name });
          if (wantedPartner) await send("PATCH", { partner: wantedPartner, username: name });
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

// --- Rozpis (the visiting trainer's schedule) ---

// The open schedule: what is in the fields and what was saved.
const draftOf = (entry) => ({
  body: entry?.body ?? "",
  cancelTrainings: Boolean(entry?.cancelTrainings),
  id: entry?.id ?? null,
  published: Boolean(entry?.published),
  title: entry?.title ?? "",
});
const sameDraft = (a, b) => a && b && a.title === b.title && a.body === b.body && a.published === b.published && a.cancelTrainings === b.cancelTrainings;
const scheduleChanged = () => Boolean(admin.draft) && !sameDraft(admin.draft, admin.savedDraft);

function openDraft(entry) {
  admin.draft = draftOf(entry);
  admin.savedDraft = draftOf(entry);
}

async function loadScheduleAdmin(selectId) {
  const [answer, phones] = await Promise.all([api("GET", "/api/rozpis"), api("GET", "/api/rozpis/telefony")]);
  if (answer.status !== 200 || !answer.body) throw new Error(answer.body?.message ?? "Rozpis se nepodařilo načíst.");

  const list = answer.body.schedules;
  admin.phones = Object.fromEntries((phones.body?.phones ?? []).map((item) => [nameKey(item.name), item.phone]));
  admin.hasList = Array.isArray(list);
  if (admin.hasList) {
    const wanted = selectId !== undefined ? selectId : admin.draft?.id;
    openDraft(list.find((item) => item.id === wanted) ?? (wanted === null && admin.draft ? null : list[0]));
  } else {
    openDraft({ ...answer.body, id: null });
  }
  return list ?? [];
}

const nameKey = (name) => normalize(String(name).replace(/\s+/g, " ").trim());
const formatPhone = (digits) =>
  digits.startsWith("420") && digits.length === 12 ? `+420 ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}` : `+${digits}`;

// People with lessons from today on, with their lessons by day.
function schedulePeople(days) {
  const today = todayKey();
  const people = new Map();
  for (const day of days) {
    if (day.key && day.key < today) continue;
    for (const row of day.rows) {
      if (row.kind !== "lesson" || !row.text) continue;
      const key = nameKey(row.text);
      const person = people.get(key) ?? { days: new Map(), key, name: row.text };
      const label = day.key ? `${weekdayShort(day.key)} ${dayShort(day.key)}` : "";
      person.days.set(label, [...(person.days.get(label) ?? []), `${row.start}–${row.end}`]);
      people.set(key, person);
    }
  }
  return [...people.values()].map((person) => ({
    ...person,
    lines: [...person.days].map(([label, times]) => (label ? `${label}: ${times.join(", ")}` : times.join(", "))),
  }));
}

function schedulePreview() {
  const days = parseSchedule(admin.draft.body);
  if (!days.length) {
    return `<div class="empty" style="padding:30px 10px">Náhled se ukáže, až vložíš text rozpisu.</div>`;
  }
  const lessons = days.reduce((sum, day) => sum + day.rows.filter((row) => row.kind === "lesson").length, 0);
  return `<div class="chips" style="margin-bottom:8px"><span class="pill" style="${kindStyle("training")}">${days.length} ${plural(days.length, "den", "dny", "dní")}</span>
      <span class="pill" style="${kindStyle("event")}">${lessons} ${plural(lessons, "lekce", "lekce", "lekcí")}</span></div>
    ${days
      .map(
        (day) => `<div class="preview-day"><b>${esc(day.key ? capital(dayLong(day.key)) : "Bez data")}</b>${day.rows
          .map((row) =>
            row.kind === "note"
              ? `<div class="small muted" style="padding:2px 8px">${esc(row.text)}</div>`
              : `<div class="row" style="${row.kind === "break" ? "color:var(--muted);font-style:italic" : row.kind === "group" ? `${kindStyle("event")};font-weight:700` : ""}"><time>${esc(row.start)}–${esc(row.end)}</time><span>${esc(row.text)}</span></div>`,
          )
          .join("")}</div>`,
      )
      .join("")}`;
}

function scheduleWhatsApp() {
  const people = schedulePeople(parseSchedule(admin.draft.body));
  if (!people.length) return "";
  return `<div class="card" style="margin-top:14px"><div class="card-title">Rozeslat přes WhatsApp</div>
    <p class="small muted" style="margin:-6px 0 8px">Tlačítko otevře WhatsApp s připravenou zprávou, odešleš ji ty. Číslo se ke jménu zapamatuje; bez čísla vybereš kontakt ve WhatsAppu.</p>
    ${people
      .map((person) => {
        const phone = admin.phones?.[person.key];
        return `<div class="wa-row"><div class="grow"><b>${esc(person.name)}</b>${admin.opened?.has(person.key) ? ` <span class="small" style="color:var(--free-ink)">✓ otevřeno</span>` : ""}<div class="small muted">${esc(person.lines.join(" · "))}</div></div>
          <input type="tel" maxlength="30" placeholder="Telefon" data-ax="phone" data-id="${esc(person.key)}" data-name="${esc(person.name)}" value="${esc(phone ? formatPhone(phone) : "")}">
          <button class="btn secondary" data-ax="whatsapp" data-id="${esc(person.key)}">WhatsApp</button></div>`;
      })
      .join("")}
    ${admin.savedDraft.published ? "" : `<p class="small warn-text">Rozpis zatím není zveřejněný, zpráva proto nebude obsahovat odkaz na celý rozpis.</p>`}
    <p class="small muted" style="margin:6px 0 0">Čísla vidí jen správa sálu. Smažeš je vymazáním pole.</p></div>`;
}

function adminSchedule() {
  const list = admin.schedule;
  const draft = admin.draft;
  const chips = admin.hasList
    ? `<div class="chips">${list
        .map((entry) => `<button class="chip sched-chip ${entry.id === draft.id ? "on" : ""}" data-ax="sched-open" data-id="${entry.id}"><b>${esc(entry.title || "Bez názvu")}</b><small>${entry.published ? "zveřejněno" : "koncept"}</small></button>`)
        .join("")}<button class="chip sched-chip ${draft.id === null ? "on" : ""}" data-ax="sched-open" data-id="new"><b>${draft.id === null ? "Nový rozpis" : "+ Další"}</b></button></div>`
    : "";
  const saveTitle = draft.published && !admin.savedDraft.published ? "Uložit a zveřejnit" : !draft.published && admin.savedDraft.published ? "Uložit a skrýt" : "Uložit";

  return `${chips}
    <div class="sched-grid">
      <div class="card sched-edit">
        <label class="field">Nadpis<input data-ax="sched-field" name="title" maxlength="120" placeholder="Externí trenér" value="${esc(draft.title)}"></label>
        <label class="check"><input type="checkbox" data-ax="sched-field" name="published" ${draft.published ? "checked" : ""}><span><b>Zveřejnit</b><br><span class="small muted">Uvidí ho všichni i bez přihlášení, propíše se do kalendáře sálu.</span></span></label>
        <label class="check"><input type="checkbox" data-ax="sched-field" name="cancelTrainings" ${draft.cancelTrainings ? "checked" : ""}><span><b>Zrušit tréninky v té době</b><br><span class="small muted">Jinak poběží tréninky vedle bloku trenéra.</span></span></label>
        <label class="field">Text rozpisu<textarea data-ax="sched-field" name="body" spellcheck="false" placeholder="Vlož rozpis, jak ho trenér poslal.">${esc(draft.body)}</textarea></label>
        <p class="small muted" style="margin:0">Řádek s datem (5.11.) začíná den, „10:00–10:45 – Jméno“ je lekce. Oběd a pauza se poznají, GROUP je seminář.</p>
        <div class="sched-actions">
          <span class="small warn-text" id="sched-dirty" ${scheduleChanged() ? "" : "hidden"}>Máš neuložené změny</span>
          ${admin.hasList && draft.id !== null ? `<button class="btn danger" data-ax="sched-delete">Smazat rozpis</button>` : ""}
          <button class="btn" data-ax="sched-save" id="sched-save" ${scheduleChanged() ? "" : "disabled"}>${saveTitle}</button>
        </div>
      </div>
      <div class="card sched-preview"><div class="card-title">Náhled, jak ho uvidí tanečníci</div><div id="sched-preview">${schedulePreview()}</div></div>
    </div>
    <div id="sched-wa">${scheduleWhatsApp()}</div>`;
}

// Typing changes only the preview (the field keeps its focus).
function scheduleTyped(field) {
  admin.draft[field.name] = field.type === "checkbox" ? field.checked : field.value;
  if (field.type === "checkbox") return render();
  document.getElementById("sched-dirty").hidden = !scheduleChanged();
  document.getElementById("sched-save").disabled = !scheduleChanged();
  if (field.name === "body") {
    document.getElementById("sched-preview").innerHTML = schedulePreview();
    clearTimeout(admin.waTimer);
    admin.waTimer = setTimeout(() => {
      const box = document.getElementById("sched-wa");
      if (box && !box.contains(document.activeElement)) box.innerHTML = scheduleWhatsApp();
    }, 600);
  }
}

async function saveSchedule() {
  const draft = admin.draft;
  const body = { body: draft.body, cancelTrainings: draft.cancelTrainings, published: draft.published, title: draft.title.trim() };
  if (admin.hasList) body.id = draft.id ?? "new";
  const answer = await api("PUT", "/api/rozpis", body);
  if (answer.status !== 200) {
    admin.error = answer.body?.message ?? "Rozpis se nepodařilo uložit.";
    return render();
  }
  admin.draft.id = answer.body?.schedule?.id ?? draft.id;
  admin.savedDraft = { ...admin.draft };
  scheduleReloaded(answer.body?.message ?? "Rozpis je uložený.", admin.draft.id);
}

function scheduleReloaded(message, selectId) {
  admin.notice = message;
  admin.error = "";
  void loadScheduleAdmin(selectId)
    .then((list) => (admin.schedule = list))
    .catch((error) => (admin.error = String(error?.message ?? error)))
    .finally(() => {
      render();
      // The calendar and the public schedule change with it.
      void Promise.all([loadHall(), loadSchedule()]).catch(() => undefined);
    });
  setTimeout(() => {
    if (admin.notice === message) {
      admin.notice = "";
      render();
    }
  }, 5000);
}

// --- Žádosti z rozpisu ---

function adminRequests() {
  const shown = admin.requests
    .filter((request) => admin.requestsAll || request.status === "pending")
    .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
  const toggle = `<div class="chips"><button class="chip ${admin.requestsAll ? "" : "on"}" data-ax="requests-all" data-id="">Čekající</button><button class="chip ${admin.requestsAll ? "on" : ""}" data-ax="requests-all" data-id="1">Všechny</button></div>`;
  if (!shown.length) return `${toggle}<div class="empty">Žádné žádosti.</div>`;

  return `${toggle}<div class="user-grid">${shown
    .map((request) => {
      const move = request.kind === "move";
      return `<div class="card ${request.status === "done" ? "past" : ""}">
        <div class="card-head"><span class="pill" style="${kindStyle(move ? "event" : "busy")}">${move ? "Přesun" : "Zrušení"}</span>${request.status === "done" ? `<span class="pill" style="${kindStyle("free")}">Vyřízeno</span>` : ""}</div>
        <b>${esc(request.lessonName)}</b>
        <div class="small">${esc(capital(dayLong(request.date)))} ${esc(request.start)}–${esc(request.end)}</div>
        <div class="small muted" style="margin-top:6px">Žádá: ${esc(request.requesterName)}</div>
        ${move ? `<div class="small" style="margin-top:4px">Kam: ${request.preferred ? `<b>${esc(request.preferred)}</b>` : `<span class="muted">neuvedeno, zeptej se</span>`}</div>` : ""}
        ${request.note ? `<div class="small muted">${esc(request.note)}</div>` : ""}
        <div class="actions" style="margin-top:10px;justify-content:flex-start">
          ${request.phone ? `<button class="btn secondary" data-ax="request-wa" data-id="${esc(request.id)}">WhatsApp</button>` : ""}
          <button class="btn ${request.status === "done" ? "secondary" : ""}" data-ax="request-status" data-id="${esc(request.id)}">${request.status === "done" ? "Vrátit" : "Vyřízeno"}</button>
        </div>
      </div>`;
    })
    .join("")}</div>`;
}

// --- Soustředění ---

const campAudiences = { all: "Úplně všichni", club: "Jen TK Koškovi", members: "Všichni přihlášení" };

function campAudienceLabel(camp) {
  const label = campAudiences[camp.audience] ?? "";
  if (camp.audience === "all" || !camp.publicFrom) return label;
  return camp.publicFrom <= todayKey() ? "Úplně všichni" : `${label}, od ${shortDay(camp.publicFrom)} všichni`;
}

async function loadCampsAdmin() {
  const answer = await api("GET", "/api/soustredeni?vse=1");
  if (answer.status !== 200 || !answer.body) throw new Error(answer.body?.message ?? "Soustředění se nepodařilo načíst.");
  admin.account = answer.body.defaultAccount ?? "";
  return answer.body.camps ?? [];
}

function adminCamps() {
  if (admin.campView) return { edit: adminCampEdit, plan: adminCampPlan, registrations: adminRegistrations }[admin.campView.kind]();

  const cards = admin.camps
    .map((camp) => {
      const [state, style] = camp.isOpen ? ["Spuštěné", "free"] : camp.isPlanned ? ["Plánované", "training"] : ["Vypnuté", "busy"];
      const count = camp.registrationCount ?? 0;
      const free = camp.freePlaces ? Math.min(...Object.values(camp.freePlaces)) : null;
      const places =
        free === null || !Number.isFinite(free)
          ? ""
          : free > 0
            ? `Ubytování: volno ${free} z ${camp.places} míst`
            : free === 0
              ? `Ubytování je plné (${camp.places} míst)`
              : `Ubytování je přeplněné o ${-free} (${camp.places} míst)`;
      return `<div class="card camp-admin">
        <div class="card-head"><b>${esc(camp.title)}</b><span class="pill" style="${kindStyle(style)}">${state}</span></div>
        <div class="small muted">${esc([campRange(camp), campStyles[camp.style], camp.place].filter(Boolean).join(" · "))}</div>
        <div style="font-weight:700;margin-top:8px">${count} ${plural(count, "přihláška", "přihlášky", "přihlášek")}, zaplaceno ${camp.paidCount ?? 0}</div>
        ${places ? `<div class="small ${free > 0 ? "muted" : "warn-text"}">${places}</div>` : ""}
        <div class="small muted">Uvidí: ${esc(campAudienceLabel(camp))}</div>
        <div class="actions" style="justify-content:flex-start;margin-top:12px">
          <button class="btn" data-ax="camp-registrations" data-id="${esc(camp.id)}">Přihlášky</button>
          <button class="btn secondary" data-ax="camp-plan" data-id="${esc(camp.id)}">Rozpis lekcí</button>
          <button class="btn secondary" data-ax="camp-edit" data-id="${esc(camp.id)}">Upravit</button>
          <button class="btn secondary" data-ax="camp-copy" data-id="${esc(camp.id)}" title="Nové soustředění podle tohoto">Kopírovat</button>
        </div>
      </div>`;
    })
    .join("");

  return `<div class="user-grid camp-grid">${cards || `<div class="empty">Zatím žádné soustředění. Přidáš ho tlačítkem nahoře.</div>`}</div>
    <div class="card" style="max-width:560px;margin-top:14px">
      <div class="card-title">Společné číslo účtu</div>
      <p class="small muted" style="margin:-6px 0 10px">Na něj se platí soustředění, která nemají vlastní účet.</p>
      <div style="display:flex;gap:10px"><input id="camp-account" class="grow" maxlength="40" placeholder="123456789/0100" value="${esc(admin.account ?? "")}" style="flex:1">
      <button class="btn secondary" data-ax="camp-account">Uložit účet</button></div>
    </div>`;
}

// --- Přihlášky ---

const registrationFilters = [
  ["all", "Všechny přihlášky"],
  ["unpaid", "Nezaplacené"],
  ["paid", "Zaplacené"],
  ["cancelled", "Zrušené"],
];

function owes(registration) {
  if (registration.paidAt) return null;
  if (registration.cancelledAt) return registration.cancelFee > 0 ? registration.cancelFee : null;
  return registration.isAmountOpen || registration.amount > 0 ? registration.amount : null;
}

function matchesRegistration(registration, filter) {
  if (filter === "unpaid") return owes(registration) !== null;
  if (filter === "paid") return Boolean(registration.paidAt);
  if (filter === "cancelled") return Boolean(registration.cancelledAt);
  return true;
}

const registrationName = (item) => (item.isCouple ? `${item.firstName} ${item.lastName} a ${item.partnerName}` : `${item.firstName} ${item.lastName}`);
const people = (item) => (item.isCouple ? 2 : 1);

function adminRegistrations() {
  const camp = admin.camps.find((item) => item.id === admin.campView.id);
  const list = admin.campView.registrations;
  const back = `<button class="btn secondary" data-ax="camp-back" style="margin-bottom:12px">‹ Všechna soustředění</button>`;
  if (!camp) return back;
  if (!list) return `${back}<div class="empty">Načítám…</div>`;
  if (!list.length) return `${back}<h2 style="margin:0 0 10px">${esc(camp.title)}</h2><div class="empty">Zatím se nikdo nepřihlásil.</div>`;

  const active = list.filter((item) => !item.cancelledAt);
  const total = active.reduce((sum, item) => sum + item.amount, 0);
  const paid = active.filter((item) => item.paidAt).reduce((sum, item) => sum + item.amount, 0);
  const open = active.filter((item) => item.isAmountOpen).length;
  const filter = admin.campView.filter;

  const byDay = campDays(camp)
    .map((day) => {
      const there = active.filter((item) => item.days.includes(day.date));
      const count = there.reduce((sum, item) => sum + people(item), 0);
      const beds = there.filter((item) => item.accommodation === "camp").reduce((sum, item) => sum + people(item), 0);
      const meals = (camp.meals ?? [])
        .map((meal) => `${meal.name} ${there.filter((item) => item.meals.some((chosen) => chosen.id === meal.id)).reduce((sum, item) => sum + people(item), 0)}`)
        .join(" · ");
      return `<div class="stat-row"><div class="stat-line"><span>${esc(shortDay(day.date))}</span><b>${count}${camp.places > 0 ? ` <span class="small muted">(ubytování ${beds} z ${camp.places})</span>` : ""}</b></div>${meals ? `<div class="small muted">${esc(meals)}</div>` : ""}</div>`;
    })
    .join("");

  const lessons = (camp.trainers ?? [])
    .map((trainer) => {
      const wanted = active.flatMap((item) => item.lessons).filter((lesson) => lesson.trainerId === trainer.id).reduce((sum, lesson) => sum + lesson.count, 0);
      const given = campDays(camp).filter((day) => trainer.days.includes(day.date)).reduce((sum, day) => sum + day.lessons, 0);
      const who = active
        .filter((item) => item.lessons.some((lesson) => lesson.trainerId === trainer.id))
        .map((item) => `${registrationName(item)} ${item.lessons.find((lesson) => lesson.trainerId === trainer.id).count}×`)
        .join(", ");
      return `<div class="stat-row"><div class="stat-line"><span>${esc(trainer.name)}</span><b>${wanted} z ${given}</b></div>${who ? `<div class="small muted">${esc(who)}</div>` : ""}</div>`;
    })
    .join("");

  const shown = list
    .filter((item) => matchesRegistration(item, filter))
    .sort((a, b) => (Boolean(a.isClub) !== Boolean(b.isClub) ? (a.isClub ? -1 : 1) : a.lastName.localeCompare(b.lastName, "cs")));

  const cards = shown.map((item) => registrationCard(camp, item)).join("");
  const missing = filter === "unpaid" ? `<div class="warn-text" style="margin-bottom:8px">Chybí ${czk(list.map(owes).filter((value) => value !== null).reduce((sum, value) => sum + value, 0))}</div>` : "";

  return `${back}
    <h2 style="margin:0 0 12px">${esc(camp.title)}</h2>
    <div class="three" style="align-items:start">
      <div class="card"><div class="card-title">Platby</div><div style="font-size:20px;font-weight:800">${czk(paid)} <span class="small muted">z ${czk(total)}</span></div>
        ${open ? `<div class="small warn-text">${open}× částka k domluvení</div>` : ""}</div>
      <div class="card"><div class="card-title">Kolik lidí který den</div>${byDay}</div>
      ${lessons ? `<div class="card"><div class="card-title">Zájem o lekce</div>${lessons}</div>` : ""}
    </div>
    <div class="chips" style="margin-top:14px">${registrationFilters
      .map(([value, label]) => `<button class="chip ${filter === value ? "on" : ""}" data-ax="registration-filter" data-id="${value}">${label} (${list.filter((item) => matchesRegistration(item, value)).length})</button>`)
      .join("")}</div>
    ${missing}
    <div class="user-grid registration-grid">${cards || `<div class="empty">Žádná taková přihláška.</div>`}</div>`;
}

function registrationCard(camp, item) {
  const arrival = [
    item.arrival && item.arrival !== "day" ? `příjezd: ${(campArrivals.find(([value]) => value === item.arrival)?.[1] ?? "").toLowerCase()}` : "",
    item.departure && item.departure !== "day" ? `odjezd: ${(campDepartures.find(([value]) => value === item.departure)?.[1] ?? "").toLowerCase()}` : "",
  ]
    .filter(Boolean)
    .join(", ");
  const lessons = item.lessons.length ? lessonsTotal(camp, item.lessons) : "";
  const health = campHealth.find(([value]) => value === item.health)?.[1];
  const button = (action, label, extra = "") => `<button class="btn secondary small-btn" data-ax="${action}" data-id="${item.id}" ${extra}>${label}</button>`;
  const actions = [];

  if ((!item.cancelledAt || item.cancelFee > 0) && !item.isAmountOpen) {
    actions.push(button("registration-paid", item.paidAt ? "Zrušit zaplacení" : "Označit zaplacené"));
  }
  if (!item.cancelledAt && !item.paidAt) {
    actions.push(button("registration-amount", item.isAmountOpen ? "Zadat částku" : "Změnit částku"));
    if ((camp.externalMode ?? "none") !== "none") actions.push(button("registration-external", item.isExternal ? "Dát cenu TK" : "Dát externí cenu"));
    if (camp.places > 0 || item.accommodation === "own") actions.push(button("registration-bed", item.accommodation === "own" ? "Dát s ubytováním" : "Dát bez ubytování"));
  }
  if (!item.isCouple && !item.cancelledAt) actions.push(button("registration-partner", "+ Doplnit partnera/ku"));
  actions.push(button("registration-name", "Upravit jméno"));
  actions.push(button("registration-cancel", item.cancelledAt ? "Obnovit přihlášku" : "Zrušit přihlášku"));
  if (item.cancelledAt) actions.push(`<button class="btn danger small-btn" data-ax="registration-delete" data-id="${item.id}">Smazat</button>`);

  return `<div class="card registration ${item.cancelledAt ? "past" : ""}">
    <div class="card-head" style="margin-bottom:4px">
      <b>${esc(registrationName(item))} ${item.isClub ? `<span class="pill" style="${kindStyle("training")}">TK</span>` : ""}</b>
      <span style="text-align:right">${item.isAmountOpen ? `<span class="warn-text">dohodou</span>` : czk(item.amount)}<br><small class="muted" style="font-weight:600">VS ${esc(item.variableSymbol)}</small></span>
    </div>
    ${item.isExternal ? `<div class="small warn-text">externí cena</div>` : ""}
    <div class="small muted selectable">${esc([item.email, item.phone, item.club].filter(Boolean).join(" · "))}</div>
    <div class="small muted">${esc(item.days.map(shortDay).join(", "))}</div>
    ${arrival ? `<div class="small" style="font-weight:600">${esc(arrival)}</div>` : ""}
    ${item.accommodation === "own" ? `<div class="small warn-text">vlastní ubytování</div>` : ""}
    ${(camp.meals ?? []).length ? `<div class="small muted">jídlo: ${esc(item.meals.length ? item.meals.map((meal) => meal.name).join(", ") : "nic")}</div>` : ""}
    ${item.lessons.length ? `<div class="small muted">lekce: ${esc(item.lessons.map((lesson) => `${lesson.name} ${lesson.count}×`).join(", "))}${lessons ? ` (${esc(lessons)})` : ""}</div>` : ""}
    ${item.diet ? `<div class="small warn-text">alergie a dieta: ${esc(item.diet)}</div>` : ""}
    ${health ? `<div class="small muted">způsobilost: ${esc(health)}</div>` : ""}
    ${item.note ? `<div class="small muted">„${esc(item.note)}“</div>` : ""}
    ${item.cancelPercent != null ? `<div class="small warn-text">storno ${item.cancelPercent} % = ${czk(item.cancelFee ?? 0)}${item.paidAt ? `, vrátit ${czk(item.amount - (item.cancelFee ?? 0))}` : ""}</div>` : ""}
    <div class="registration-state">${item.cancelledAt ? `<span class="pill" style="background:var(--subtle);color:var(--muted);border-color:var(--line)">Zrušená</span>` : item.paidAt ? `<span class="pill" style="${kindStyle("free")}">Zaplaceno</span>` : ""}</div>
    <div class="actions" style="justify-content:flex-start;flex-wrap:wrap;margin-top:10px">${actions.join("")}</div>
  </div>`;
}

async function loadRegistrations() {
  const view = admin.campView;
  const answer = await api("GET", `/api/soustredeni/${encodeURIComponent(view.id)}/prihlasky`);
  if (answer.status !== 200) throw new Error(answer.body?.message ?? "Přihlášky se nepodařilo načíst.");
  if (admin.campView === view) view.registrations = answer.body?.registrations ?? [];
}

// A change of one registration, then the list and the camp's counts again.
async function changeRegistration(id, body, method = "PATCH") {
  const view = admin.campView;
  const answer = await api(method, `/api/soustredeni/${encodeURIComponent(view.id)}/prihlasky/${id}`, body);
  if (answer.status !== 200) {
    admin.error = answer.body?.message ?? "Nepodařilo se to uložit.";
    render();
    return false;
  }
  admin.error = "";
  await Promise.all([loadRegistrations(), loadCampsAdmin().then((list) => (admin.camps = list))]).catch((error) => (admin.error = String(error?.message ?? error)));
  render();
  return true;
}

// People fill the names in any way they like; the timetable shows these.
function namesDialog(item) {
  const input = (name, label, max) => `<label class="field">${label}<input name="${name}" maxlength="${max}" required value="${esc(item[name])}"></label>`;
  const form = formDialog({
    body: `${input("firstName", "Jméno", 60)}${input("lastName", "Příjmení", 60)}${item.isCouple ? input("partnerName", "Partner/ka (jméno a příjmení)", 80) : ""}
      <p class="small muted" style="margin:0">Změní se v přihlášce, v rozpisu lekcí i na odkazech pro trenéry. Lekce zůstanou na svém místě.</p>`,
    onSubmit: async () => {
      const value = (name) => form.querySelector(`[name="${name}"]`)?.value ?? "";
      const ok = await changeRegistration(item.id, { names: { firstName: value("firstName"), lastName: value("lastName"), partnerName: value("partnerName") } });
      return ok ? { message: "", ok: true } : { message: admin.error, ok: false };
    },
    subtitle: registrationName(item),
    title: "Upravit jméno",
    width: 420,
  });
}

// Somebody registered alone: the partner's name makes it a couple's registration.
function partnerDialog(item) {
  const form = formDialog({
    body: `<label class="field">Partner/ka (jméno a příjmení)<input name="partner" maxlength="80" required value="${esc(item.partnerName ?? "")}"></label>
      <p class="small muted" style="margin:0">Z přihlášky bude přihláška páru, i v rozpisu lekcí. Částka se přepočítá na dva, když přihláška není zaplacená a částka nebyla domluvená zvlášť.</p>`,
    onSubmit: async () => {
      const ok = await changeRegistration(item.id, { partner: form.querySelector('[name="partner"]')?.value ?? "" });
      return ok ? { message: "", ok: true } : { message: admin.error, ok: false };
    },
    subtitle: registrationName(item),
    title: "Doplnit partnera/ku",
    width: 420,
  });
}

function amountDialog(item) {
  const form = formDialog({
    body: `<label class="field">Částka (Kč)<input type="number" name="amount" min="0" step="1" required value="${item.isAmountOpen ? "" : item.amount}"></label>
      <p class="small muted" style="margin:0">Na stránce přihlášky se podle ní ukáže QR kód.</p>`,
    onSubmit: async () => {
      const ok = await changeRegistration(item.id, { amount: Number(form.querySelector('[name="amount"]').value) });
      return ok ? { message: "", ok: true } : { message: admin.error, ok: false };
    },
    subtitle: registrationName(item),
    title: "Částka",
    width: 420,
  });
}

// --- Úprava soustředění ---

const campParts = [
  ["basics", "Základní údaje"],
  ["days", "Dny a program"],
  ["trainers", "Trenéři a lekce"],
  ["price", "Cena a platba"],
  ["places", "Ubytování"],
  ["meals", "Jídlo a další v ceně"],
  ["info", "Informace pro účastníky"],
  ["cancel", "Storno"],
  ["publish", "Zveřejnění a přihlášky"],
];
const externalModes = [["none", "Stejné pro všechny"], ["price", "Vlastní ceny"], ["surcharge", "Pevná přirážka"]];
const ownModes = [["full", "Až když dojdou místa"], ["always", "Kdykoli"], ["never", "Ne, pak už je plno"]];
const stamp = () => String(Date.now());

function newCamp() {
  return {
    audience: "club", cancelFees: [], days: [], description: "", id: "", isOpen: false, isPlanned: true, maxLessons: 5,
    meals: [{ id: "obedy", name: "Obědy" }, { id: "svaciny", name: "Svačiny" }],
    ownAccommodation: "full", place: "", places: 0, pricePer: "person", pricePerDay: 0, pricePeriod: "camp", sections: [], style: "ten", title: "", trainers: [],
  };
}

function copyCamp(camp) {
  const copy = JSON.parse(JSON.stringify(camp));
  Object.assign(copy, { days: [], deadline: null, id: "", isOpen: false, payBy: null, publicFrom: null, title: `${camp.title} (kopie)`, vsPrefix: "" });
  for (const trainer of copy.trainers ?? []) trainer.days = [];
  delete copy.registrationCount;
  delete copy.paidCount;
  delete copy.freePlaces;
  return copy;
}

function openCampEdit(camp) {
  const working = JSON.parse(JSON.stringify(camp));
  for (const key of ["days", "trainers", "meals", "sections", "cancelFees"]) working[key] = working[key] ?? [];
  const last = campDays(working).at(-1)?.date;
  const next = last ? addDays(last, 1) : todayKey();
  admin.campView = { camp: working, from: next, kind: "edit", original: JSON.stringify(working), part: "basics", to: next };
  admin.error = "";
  render();
}

const trainerLessons = (camp, trainer) => campDays(camp).filter((day) => trainer.days.includes(day.date)).reduce((sum, day) => sum + day.lessons, 0);

function campPartSummary(camp, id) {
  const joined = (parts, separator = " · ") => parts.filter(Boolean).join(separator);
  const days = (count) => `${count} ${plural(count, "den", "dny", "dní")}`;
  switch (id) {
    case "basics":
      return camp.title ? joined([camp.title, campStyles[camp.style], camp.place]) : "";
    case "days":
      return camp.days.length ? joined([campRange(camp), days(camp.days.length)]) : "Zatím žádné dny";
    case "trainers":
      return joined(camp.trainers.map((trainer) => trainer.name), ", ") || "Zatím žádní";
    case "price":
      return joined([
        camp.pricePerDay > 0 ? `${czk(camp.pricePerDay)} ${priceUnit(camp)}` : "Cena není vyplněná",
        (camp.externalMode ?? "none") === "none" ? "" : "externí jinak",
        camp.payBy ? `zaplatit do ${shortDay(camp.payBy)}` : "",
      ]);
    case "places":
      return joined([
        camp.places > 0 ? `${camp.places} ${plural(camp.places, "místo", "místa", "míst")}` : "Bez omezení",
        `vlastní: ${(ownModes.find(([value]) => value === camp.ownAccommodation)?.[1] ?? "").toLowerCase()}`,
      ]);
    case "meals":
      return joined(camp.meals.filter((meal) => meal.name).map((meal) => (meal.discount > 0 ? `${meal.name} (sleva ${czk(meal.discount)})` : meal.name)), ", ") || "Nic";
    case "info": {
      const items = [camp.arrivalInfo || camp.departureInfo ? "Příjezd a odjezd" : "", camp.notice ? "Upozornění" : "", ...camp.sections.map((section) => section.title)];
      if (camp.asksHealth && !items.includes("Zdravotní způsobilost")) items.push("Zdravotní způsobilost");
      return joined(items, ", ") || "Zatím nic";
    }
    case "cancel": {
      const fees = [...camp.cancelFees].sort((a, b) => b.daysBefore - a.daysBefore);
      return fees.length ? joined(fees.map((fee) => `${days(fee.daysBefore)} předem ${fee.percent} %`), ", ") : "Zrušení zdarma";
    }
    case "publish":
      return joined([camp.isOpen ? "Spuštěné" : camp.isPlanned ? "Jen v plánovaných akcích" : "Vypnuté", campAudienceLabel(camp)]);
  }
  return "";
}

// Fields: data-cf is the path in the camp, data-t how to read the value.
const cf = (path, value, attributes = "", type = "text") =>
  `<input data-cf="${path}" data-t="${type === "number" ? "int" : "text"}" type="${type}" value="${esc(value ?? "")}" ${attributes}>`;
const cfOpt = (path, value, attributes = "") => `<input data-cf="${path}" data-t="optint" type="number" min="0" value="${value ?? ""}" ${attributes}>`;
const cfCheck = (path, on, title, detail = "", attributes = "") =>
  `<label class="check"><input type="checkbox" data-cf="${path}" data-t="bool" ${on ? "checked" : ""} ${attributes}><span><b>${title}</b>${detail ? `<br><span class="small muted">${detail}</span>` : ""}</span></label>`;
const cfChips = (path, options, current) =>
  `<div class="chips" style="margin:0">${options
    .map(([value, label]) => `<button type="button" class="chip ${current === value ? "on" : ""}" data-ax="cf-set" data-path="${path}" data-value="${value}">${label}</button>`)
    .join("")}</div>`;
const cfSelect = (path, options, current) =>
  `<select data-cf="${path}" data-t="text">${options.map(([value, label]) => `<option value="${value}" ${current === value ? "selected" : ""}>${esc(label)}</option>`).join("")}</select>`;
const field = (label, input, note = "") => `<label class="field">${label}${input}${note ? `<span class="small muted" style="font-weight:400">${note}</span>` : ""}</label>`;
const removeButton = (action, id, title) => `<button type="button" class="btn secondary small-btn" data-ax="${action}" data-id="${id}" title="${title}">${icon("trash").replace("<svg", '<svg style="width:14px;height:14px"')}</button>`;
const subhead = (text) => `<div class="subhead">${text}</div>`;

function campPartBody(camp, part) {
  switch (part) {
    case "basics":
      return `${field("Název", cf("title", camp.title, 'maxlength="120" placeholder="Zimní soustředění"'))}
        ${cfChips("style", Object.entries(campStyles), camp.style)}
        ${field("Místo", cf("place", camp.place, 'maxlength="120" placeholder="Taneční sál Koškovi"'))}
        ${field("Popis", `<textarea data-cf="description" data-t="text" rows="5">${esc(camp.description)}</textarea>`)}`;
    case "days": {
      const view = admin.campView;
      return `${campDays(camp)
        .map(
          (day) => `<div class="inner-card camp-day"><b>${esc(capital(dayLong(day.date)))}</b>
            ${field("Seminářů", cf(`day:${day.date}.seminars`, day.seminars, 'min="0" max="20"', "number"))}
            ${field("Lekcí na trenéra", cf(`day:${day.date}.lessons`, day.lessons, 'min="0" max="30"', "number"))}
            ${field("Poznámka", cf(`day:${day.date}.note`, day.note ?? "", 'maxlength="120" placeholder="např. začátek v 10:00"'))}
            ${removeButton("cf-day-remove", day.date, "Odebrat den")}</div>`,
        )
        .join("")}
        ${camp.days.length > 1 ? `<button type="button" class="btn secondary" data-ax="cf-days-same" style="justify-self:start">Všechny dny jako první</button>` : ""}
        <div class="three" style="align-items:end">
          <label class="field">Od<input type="date" data-ax="cf-range" name="from" value="${view.from}"></label>
          <label class="field">Do<input type="date" data-ax="cf-range" name="to" value="${view.to}"></label>
          <button type="button" class="btn" data-ax="cf-days-add">Přidat dny</button>
        </div>`;
    }
    case "trainers":
      return `${camp.trainers
        .map((trainer, index) => {
          const unit = trainer.currency === "EUR" ? "€" : "Kč";
          const lessons = trainerLessons(camp, trainer);
          return `<div class="inner-card">
            <div class="three" style="align-items:end">
              ${field("Jméno", cf(`trainers.${index}.name`, trainer.name, 'maxlength="60"'))}
              ${field(`Cena lekce (${unit})`, cf(`trainers.${index}.price`, trainer.price, 'min="0"', "number"))}
              ${field("Měna", cfSelect(`trainers.${index}.currency`, [["CZK", "Koruny"], ["EUR", "Eura"]], trainer.currency ?? "CZK"))}
            </div>
            ${camp.externalMode === "price" ? field(`Cena pro externí (${unit})`, cfOpt(`trainers.${index}.externalPrice`, trainer.externalPrice, 'placeholder="stejná"')) : ""}
            ${camp.days.length
              ? `<div class="small muted">Učí ve dnech · celkem ${lessons} ${plural(lessons, "lekce", "lekce", "lekcí")}</div>
                <div class="chips" style="margin:0">${campDays(camp)
                  .map((day) => `<button type="button" class="chip ${trainer.days.includes(day.date) ? "on" : ""}" data-ax="cf-trainer-day" data-index="${index}" data-id="${day.date}">${esc(shortDay(day.date))}</button>`)
                  .join("")}</div>`
              : `<div class="small muted">Nejdřív přidej dny.</div>`}
            <div>${removeButton("cf-trainer-remove", index, "Odebrat trenéra")}</div>
          </div>`;
        })
        .join("")}
        <button type="button" class="btn secondary" data-ax="cf-trainer-add" style="justify-self:start">+ Přidat trenéra</button>
        ${field("Nejvíc lekcí u trenéra (na jednu přihlášku)", cf("maxLessons", camp.maxLessons ?? 5, 'min="0" max="100"', "number"))}
        ${camp.trainers.some((trainer) => trainer.currency === "EUR")
          ? field("Kurz (Kč za 1 €)", `<input data-cf="eurRate" data-t="float" value="${camp.eurRate ?? ""}" placeholder="např. 25">`, "S kurzem se u lekcí v eurech ukáže i přibližná cena v korunách.")
          : ""}`;
    case "price": {
      const prefix = camp.vsPrefix ?? "";
      return `<div class="two" style="align-items:end">${field("Cena (Kč)", cf("pricePerDay", camp.pricePerDay, 'min="0"', "number"))}
          <div style="display:grid;gap:8px">${cfChips("pricePeriod", [["camp", "Za soustředění"], ["day", "Za den"]], camp.pricePeriod ?? "day")}${cfChips("pricePer", [["person", "Za osobu"], ["couple", "Za pár"]], camp.pricePer)}</div></div>
        ${cfCheck("wholeOnly", camp.wholeOnly, "Jen na celé soustředění", camp.wholeOnly ? "Dny nejdou vybírat." : "Teď si lidé můžou vybrat dny a zaplatí poměrnou část.")}
        ${subhead("Externí tanečníci (bez označení TK Koškovi)")}
        ${cfChips("externalMode", externalModes, camp.externalMode ?? "none")}
        ${camp.externalMode === "price"
          ? `<div class="two">${field("Cena pro externí (Kč)", cfOpt("externalDay", camp.externalDay, 'placeholder="stejná"'))}
              ${camp.ownAccommodation !== "never" && camp.ownPricePerDay != null ? field("Bez ubytování (Kč)", cfOpt("externalOwnDay", camp.externalOwnDay, 'placeholder="stejná"')) : ""}</div>
            <p class="small muted" style="margin:0">Cenu lekce pro externí vyplníš u každého trenéra. Členové uvidí svoje ceny po přihlášení.</p>`
          : camp.externalMode === "surcharge"
            ? `<div class="two">${field("Přirážka k ceně (Kč)", cfOpt("externalDay", camp.externalDay))}${field("Přirážka za lekci", cfOpt("externalLesson", camp.externalLesson))}</div>
              <p class="small muted" style="margin:0">Členové uvidí svoje ceny po přihlášení.</p>`
            : ""}
        ${subhead("Platba")}
        ${cfCheck("payBy", Boolean(camp.payBy), "Splatnost")}
        ${camp.payBy ? field("Zaplatit do", `<input type="date" data-cf="payBy" data-t="text" value="${camp.payBy}">`) : ""}
        ${field("Variabilní symbol začíná", cf("vsPrefix", prefix, 'maxlength="7" inputmode="numeric" placeholder="např. 2601"'), prefix ? `Přihlášky dostanou ${esc(prefix)}001, ${esc(prefix)}002… Platby různých soustředění se tak nepletou.` : "2601 = přihlášky dostanou 2601001, 2601002… Platby různých soustředění se tak nepletou.")}
        ${field("Poznámka k platbě", cf("payNote", camp.payNote, 'maxlength="200" placeholder="nebo v hotovosti na místě"'))}
        ${field("Jiné číslo účtu", cf("account", camp.account, 'maxlength="40" placeholder="prázdné = společný účet"'), "QR kód je jen na soustředění, lekce se doplácejí na místě.")}`;
    }
    case "places":
      return `${field("Počet míst", cf("places", camp.places || "", 'min="0" placeholder="bez omezení"', "number"), "Pár zabere dvě místa, počítá se každý den zvlášť.")}
        ${field("Jde přijet s vlastním ubytováním?", cfSelect("ownAccommodation", ownModes, camp.ownAccommodation))}
        ${camp.ownAccommodation !== "never"
          ? `${subhead("Cena s vlastním ubytováním")}
            ${cfChips("ownPriceMode", [["agreed", "Dohodou"], ["fixed", "Pevná cena"]], camp.ownPricePerDay == null ? "agreed" : "fixed")}
            ${camp.ownPricePerDay == null
              ? `<p class="small muted" style="margin:0">Částku doplníš u přihlášky a člověku se pak objeví QR kód.</p>`
              : field("Cena bez ubytování (Kč)", cf("ownPricePerDay", camp.ownPricePerDay, 'min="0"', "number"))}`
          : ""}`;
    case "meals":
      return `<p class="small muted" style="margin:0">Lidé mají vše zaškrtnuté a můžou odebrat, co nechtějí. Se slevou pak zaplatí méně (za osobu a celé soustředění).</p>
        ${camp.meals.length ? `<div class="meal-row small muted" style="font-weight:700"><span>Položka</span><span>Sleva (Kč)</span><span></span></div>` : ""}
        ${camp.meals
          .map((meal, index) => `<div class="meal-row">${cf(`meals.${index}.name`, meal.name, 'maxlength="40" placeholder="např. Večeře"')}${cfOpt(`meals.${index}.discount`, meal.discount)}${removeButton("cf-meal-remove", index, "Odebrat položku")}</div>`)
          .join("")}
        ${camp.meals.length < 12 ? `<button type="button" class="btn secondary" data-ax="cf-meal-add" style="justify-self:start">+ Přidat položku</button>` : ""}`;
    case "info":
      return `<div class="two">${field("Příjezd", cf("arrivalInfo", camp.arrivalInfo, 'maxlength="200" placeholder="v pátek do 14:15"'))}${field("Odjezd", cf("departureInfo", camp.departureInfo, 'maxlength="200" placeholder="v neděli asi v 18:30"'))}</div>
        ${field("Důležité upozornění (ukáže se výrazně)", `<textarea data-cf="notice" data-t="text" rows="2" placeholder="Vstup do haly jen po přezutí!">${esc(camp.notice ?? "")}</textarea>`)}
        ${cfCheck("asksHealth", camp.asksHealth, "Ptát se na zdravotní způsobilost", "Vyberou si: v evidenci ČSTS, nebo doložím na místě.")}
        ${subhead("Oddíly, které si lidé rozkliknou")}
        ${camp.sections
          .map(
            (section, index) => `<div class="inner-card"><div class="meal-row" style="grid-template-columns:1fr auto">${cf(`sections.${index}.title`, section.title, 'maxlength="80" placeholder="Nadpis"')}${removeButton("cf-section-remove", index, "Odebrat oddíl")}</div>
              <textarea data-cf="sections.${index}.text" data-t="text" rows="4" placeholder="Text">${esc(section.text)}</textarea></div>`,
          )
          .join("")}
        ${camp.sections.length < 10
          ? `<div class="chips" style="margin:0">${["Co s sebou", "Zdravotní způsobilost", "Podmínky účasti", "Jiný oddíl"]
              .map((title) => `<button type="button" class="chip" data-ax="cf-section-add" data-id="${title === "Jiný oddíl" ? "" : title}">+ ${title}</button>`)
              .join("")}</div>`
          : ""}`;
    case "cancel":
      return `<p class="small muted" style="margin:0">Lidé můžou přihlášku zrušit až do dne začátku. Kolik z ceny přitom zaplatí, podle toho, kolik dní předem:</p>
        ${camp.cancelFees
          .map((fee, index) => `<div class="meal-row">${field("Dní předem", cf(`cancelFees.${index}.daysBefore`, fee.daysBefore, 'min="0" max="365"', "number"))}${field("Zaplatí (%)", cf(`cancelFees.${index}.percent`, fee.percent, 'min="0" max="100"', "number"))}${removeButton("cf-fee-remove", index, "Odebrat pravidlo")}</div>`)
          .join("")}
        ${camp.cancelFees.length < 10 ? `<button type="button" class="btn secondary" data-ax="cf-fee-add" style="justify-self:start">+ Přidat pravidlo</button>` : ""}`;
    case "publish":
      return `${cfCheck("isPlanned", camp.isOpen || camp.isPlanned, "Ukázat v plánovaných akcích", "Lidé ho uvidí v Info už předem, bez přihlášky.", camp.isOpen ? "disabled" : "")}
        ${cfCheck("isOpen", camp.isOpen, "Spustit přihlášky", "V Info se otevře přihláška. Po uzávěrce a po skončení zmizí sama.")}
        ${field("Kdo ho uvidí", cfSelect("audience", Object.entries(campAudiences).reverse(), camp.audience),
          camp.audience === "club" ? "Jen účty s označením TK Koškovi (dává se v Uživatelích)." : camp.audience === "members" ? "Každý, kdo má účet a je přihlášený." : "I lidé bez účtu.")}
        ${camp.audience !== "all"
          ? `${cfCheck("publicFrom", Boolean(camp.publicFrom), "Později zveřejnit pro všechny", "Od zvoleného dne ho uvidí všichni, i na webu soustředění.")}
            ${camp.publicFrom ? field("Pro všechny od", `<input type="date" data-cf="publicFrom" data-t="text" value="${camp.publicFrom}">`) : ""}`
          : ""}
        ${cfCheck("deadline", Boolean(camp.deadline), "Uzávěrka")}
        ${camp.deadline ? field("Přihlášky do", `<input type="date" data-cf="deadline" data-t="text" value="${camp.deadline}">`) : ""}`;
  }
  return "";
}

function adminCampEdit() {
  const view = admin.campView;
  const camp = view.camp;
  const nav = campParts
    .map(([id, title]) => {
      const summary = campPartSummary(camp, id);
      return `<button class="part-link ${view.part === id ? "on" : ""}" data-ax="cf-part" data-id="${id}"><b>${title}</b>${summary ? `<small>${esc(summary)}</small>` : ""}</button>`;
    })
    .join("");
  const title = campParts.find(([id]) => id === view.part)?.[1] ?? "";

  return `<div class="camp-edit-head">
      <button class="btn secondary" data-ax="camp-back">‹ Zpět</button>
      <h2 class="grow" style="margin:0">${camp.id ? "Upravit soustředění" : "Nové soustředění"}${campRange(camp) ? ` <span class="muted" style="font-weight:600;font-size:15px">${esc(campRange(camp))}</span>` : ""}</h2>
      ${camp.id ? `<button class="btn danger" data-ax="cf-delete">Smazat</button>` : ""}
      <button class="btn" data-ax="cf-save">Uložit</button>
    </div>
    <div class="camp-edit">
      <div class="part-nav">${nav}</div>
      <div class="card part-body"><div class="card-title">${title}</div>${campPartBody(camp, view.part)}</div>
    </div>`;
}

// A value at a path in the camp ("trainers.0.name", "day:2026-12-20.note").
function setCampValue(camp, path, value) {
  const [first, ...rest] = path.split(".");
  let target = first.startsWith("day:") ? camp.days.find((day) => day.date === first.slice(4)) : camp;
  const keys = first.startsWith("day:") ? rest : [first, ...rest];
  for (const key of keys.slice(0, -1)) target = target?.[key];
  if (target) target[keys.at(-1)] = value;
}

function readCampField(input) {
  const type = input.dataset.t;
  if (type === "bool") return input.checked;
  if (type === "int") return Math.max(0, Math.min(Number.parseInt(input.value, 10) || 0, 100000));
  if (type === "optint") return input.value === "" ? null : Math.max(0, Number.parseInt(input.value, 10) || 0);
  if (type === "float") {
    const number = Number.parseFloat(input.value.replace(",", "."));
    return Number.isFinite(number) ? number : null;
  }
  return input.value;
}

// Typing: stored without drawing again; switches and lists: drawn again.
function campFieldChanged(input, redraw) {
  const camp = admin.campView?.camp;
  if (!camp) return;
  const path = input.dataset.cf;
  const value = readCampField(input);

  // Switches that turn a date on and off.
  if (input.dataset.t === "bool" && ["payBy", "publicFrom", "deadline"].includes(path)) {
    camp[path] = value ? (path === "payBy" ? campDays(camp)[0]?.date ?? todayKey() : path === "publicFrom" ? addDays(todayKey(), 7) : todayKey()) : null;
  } else if (path === "vsPrefix") {
    camp.vsPrefix = String(value).replace(/\D/g, "").slice(0, 7);
  } else {
    setCampValue(camp, path, value);
  }
  if (path === "isOpen" && value) camp.isPlanned = true;
  if (redraw) render();
}

function campPayload(camp) {
  const payload = {
    account: camp.account ?? "",
    arrivalInfo: camp.arrivalInfo ?? "",
    asksHealth: Boolean(camp.asksHealth),
    audience: camp.audience,
    cancelFees: camp.cancelFees.map((fee) => ({ daysBefore: fee.daysBefore, percent: fee.percent })),
    days: camp.days.map((day) => ({ date: day.date, lessons: day.lessons, note: day.note ?? "", seminars: day.seminars })),
    departureInfo: camp.departureInfo ?? "",
    description: camp.description ?? "",
    eurRate: camp.eurRate ?? null,
    externalDay: camp.externalDay ?? null,
    externalLesson: camp.externalLesson ?? null,
    externalMode: camp.externalMode ?? "none",
    externalOwnDay: camp.externalOwnDay ?? null,
    isOpen: Boolean(camp.isOpen),
    isPlanned: Boolean(camp.isPlanned),
    maxLessons: camp.maxLessons ?? 5,
    meals: camp.meals.map((meal) => ({ discount: meal.discount || null, id: meal.id, name: meal.name })),
    notice: camp.notice ?? "",
    ownAccommodation: camp.ownAccommodation,
    payBy: camp.payBy ?? null,
    payNote: camp.payNote ?? "",
    phoneRequired: camp.phoneRequired ?? true,
    place: camp.place ?? "",
    places: camp.places ?? 0,
    pricePer: camp.pricePer,
    pricePerDay: camp.pricePerDay ?? 0,
    pricePeriod: camp.pricePeriod ?? "day",
    publicFrom: camp.publicFrom ?? null,
    sections: camp.sections.map((section) => ({ id: section.id, text: section.text, title: section.title })),
    style: camp.style,
    title: camp.title,
    trainers: camp.trainers.map((trainer) => ({
      currency: trainer.currency ?? "CZK", days: trainer.days, externalPrice: trainer.externalPrice ?? null, id: trainer.id, name: trainer.name, price: trainer.price ?? 0,
    })),
    vsPrefix: camp.vsPrefix ?? "",
    wholeOnly: Boolean(camp.wholeOnly),
  };
  if (camp.deadline) payload.deadline = camp.deadline;
  if (camp.ownPricePerDay != null) payload.ownPricePerDay = camp.ownPricePerDay;
  return payload;
}

async function saveCamp() {
  const view = admin.campView;
  const camp = view.camp;
  const blank = (text) => !String(text ?? "").trim();
  const missing = blank(camp.title)
    ? ["basics", "Vyplň název soustředění."]
    : !camp.days.length
      ? ["days", "Přidej aspoň jeden den."]
      : camp.trainers.some((trainer) => blank(trainer.name))
        ? ["trainers", "Vyplň jméno každého trenéra."]
        : null;
  if (missing) {
    view.part = missing[0];
    admin.error = missing[1];
    return render();
  }

  const answer = await api(camp.id ? "PUT" : "POST", camp.id ? `/api/soustredeni/${encodeURIComponent(camp.id)}` : "/api/soustredeni", campPayload(camp));
  if (answer.status !== 200) {
    admin.error = answer.body?.message ?? "Soustředění se nepodařilo uložit.";
    return render();
  }
  admin.campView = null;
  campsChanged(answer.body?.message ?? "Soustředění je uložené.");
}

function campsChanged(message) {
  adminChanged(message, "camps");
  // What people see: camps and Info.
  void Promise.all([loadCamps(), loadInfo()]).catch(() => undefined);
}

// Clicks inside the editor.
function campEditClick(action, target) {
  const view = admin.campView;
  const camp = view?.camp;
  if (!camp) return;
  const index = Number(target.dataset.index ?? target.dataset.id);

  if (action === "cf-part") {
    view.part = target.dataset.id;
    admin.error = "";
  } else if (action === "cf-set") {
    const value = target.dataset.value;
    if (target.dataset.path === "ownPriceMode") {
      camp.ownPricePerDay = value === "agreed" ? null : camp.ownPricePerDay ?? camp.pricePerDay;
    } else {
      camp[target.dataset.path] = value;
    }
  } else if (action === "cf-day-remove") {
    camp.days = camp.days.filter((day) => day.date !== target.dataset.id);
    for (const trainer of camp.trainers) trainer.days = trainer.days.filter((date) => date !== target.dataset.id);
  } else if (action === "cf-days-same") {
    const first = campDays(camp)[0];
    for (const day of camp.days) Object.assign(day, { lessons: first.lessons, seminars: first.seminars });
  } else if (action === "cf-days-add") {
    const pattern = campDays(camp).at(-1);
    const last = view.to > view.from ? view.to : view.from;
    const added = [];
    let key = view.from;
    while (key <= last && camp.days.length + added.length < 21) {
      if (!camp.days.some((day) => day.date === key)) added.push(key);
      key = addDays(key, 1);
    }
    camp.days.push(...added.map((date) => ({ date, lessons: pattern?.lessons ?? 6, note: "", seminars: pattern?.seminars ?? 2 })));
    // Trainers teach the new days too, unless said otherwise.
    for (const trainer of camp.trainers) trainer.days.push(...added);
    view.from = key;
    view.to = key;
  } else if (action === "cf-trainer-day") {
    const trainer = camp.trainers[index];
    const date = target.dataset.id;
    trainer.days = trainer.days.includes(date) ? trainer.days.filter((item) => item !== date) : [...trainer.days, date];
  } else if (action === "cf-trainer-add") {
    camp.trainers.push({ currency: "CZK", days: camp.days.map((day) => day.date), id: `t${stamp()}`, name: "", price: camp.trainers.at(-1)?.price ?? 0 });
  } else if (action === "cf-trainer-remove") {
    camp.trainers.splice(index, 1);
  } else if (action === "cf-meal-add") {
    camp.meals.push({ id: `m${stamp()}`, name: "" });
  } else if (action === "cf-meal-remove") {
    camp.meals.splice(index, 1);
  } else if (action === "cf-section-add") {
    camp.sections.push({ id: `s${stamp()}`, text: "", title: target.dataset.id });
  } else if (action === "cf-section-remove") {
    camp.sections.splice(index, 1);
  } else if (action === "cf-fee-add") {
    const isFirst = !camp.cancelFees.length;
    camp.cancelFees.push({ daysBefore: isFirst ? 14 : 1, percent: isFirst ? 50 : 100 });
  } else if (action === "cf-fee-remove") {
    camp.cancelFees.splice(index, 1);
  }
  render();
}

// --- Rozpis lekcí na soustředění ---
// Made from what people asked for, then moved by hand; the web works out
// what fits (POST …/rozpis/nahled), so the rules stay in one place.

const planPath = (view) => `/api/soustredeni/${encodeURIComponent(view.id)}/rozpis`;
const planKey = (trainerId, date, start) => `${trainerId}|${date}|${start}`;

async function askPlan(view, plan, more = {}) {
  const body = { ...more };
  if (plan) body.plan = plan;
  const answer = await api("POST", `${planPath(view)}/nahled`, body);
  if (answer.status !== 200 || !answer.body?.plan) throw new Error(answer.body?.message ?? "Rozpis se nepodařilo spočítat.");
  if (answer.body.links) view.links = answer.body.links;
  // Missing with an older web.
  view.accounts = answer.body.accounts ?? view.accounts ?? {};
  view.trainerAccounts = answer.body.trainerAccounts ?? view.trainerAccounts ?? null;
  return answer.body;
}

async function openCampPlan(id) {
  const view = { date: "", dirty: false, id, kind: "plan", plan: null, seed: 0, showsPeople: false, view: null };
  admin.campView = view;
  admin.error = "";
  render();
  try {
    const answer = await askPlan(view, null);
    Object.assign(view, { plan: answer.plan, updatedAt: answer.updatedAt ?? null, view: answer.view });
  } catch (error) {
    admin.error = String(error?.message ?? error);
  }
  render();
}

// A change by hand, then what it does to the rules (older answers dropped).
function changePlan(edit) {
  const view = admin.campView;
  edit(view.plan);
  view.dirty = true;
  admin.notice = "";
  render();
  const asked = (view.asked = (view.asked ?? 0) + 1);
  void askPlan(view, view.plan)
    .then((answer) => {
      if (view.asked !== asked || admin.campView !== view) return;
      view.view = answer.view;
      admin.error = "";
      render();
    })
    .catch((error) => {
      if (view.asked !== asked) return;
      admin.error = String(error?.message ?? error);
      render();
    });
}

async function makePlan(fill = false) {
  const view = admin.campView;
  view.moving = null;
  view.seed += 1;
  view.asked = (view.asked ?? 0) + 1;
  view.working = true;
  render();
  try {
    const before = view.plan.lessons.length;
    const answer = await askPlan(view, view.plan, { seed: view.seed, fill });
    Object.assign(view, { dirty: true, plan: answer.plan, view: answer.view });
    admin.error = "";
    const added = answer.plan.lessons.length - before;
    admin.notice = !fill
      ? ""
      : added > 0
        ? `Doplněno ${added}× lekce, ostatní zůstaly na místě. Nezapomeň uložit.`
        : "Do volných časů se nic dalšího nevešlo. Přidej sál navíc, nebo časy lekcí.";
  } catch (error) {
    admin.error = String(error?.message ?? error);
  }
  view.working = false;
  render();
}

async function savePlan(publish) {
  const view = admin.campView;
  const plan = { ...view.plan };
  if (publish !== undefined) plan.isPublished = publish;
  view.working = true;
  render();
  const answer = await api("PUT", planPath(view), { plan, updatedAt: view.updatedAt ?? null });
  view.working = false;
  if (answer.status !== 200) {
    admin.error = answer.body?.message ?? "Rozpis se nepodařilo uložit.";
    render();
    return false;
  }
  view.plan = plan;
  view.updatedAt = answer.body?.plan?.updatedAt ?? null;
  view.links = answer.body?.links ?? view.links;
  view.dirty = false;
  admin.error = "";
  admin.notice = answer.body?.message ?? "Rozpis je uložený.";
  render();
  return true;
}

async function setPlanAccount(trainerId, username) {
  const view = admin.campView;
  const answer = await api("PUT", `${planPath(view)}/trener`, { trainerId, username }).catch(() => null);
  if (answer?.status === 200) {
    view.accounts = answer.body?.accounts ?? {};
    admin.error = "";
    admin.notice = answer.body?.message ?? "";
  } else {
    admin.error = answer?.body?.message ?? "Účet se nepodařilo uložit.";
  }
  render();
}

const planTrainer = (view, id) => view.view?.trainers.find((trainer) => trainer.id === id)?.name ?? "";

function adminCampPlan() {
  const view = admin.campView;
  const camp = admin.camps.find((item) => item.id === view.id);
  const head = `<div class="camp-edit-head"><button class="btn secondary" data-ax="camp-back">‹ Všechna soustředění</button>
    <h2 class="grow" style="margin:0">Rozpis lekcí${camp ? ` <span class="muted" style="font-weight:600;font-size:15px">${esc(camp.title)}</span>` : ""}</h2></div>`;
  const { plan, view: shown } = view;
  if (!plan || !shown) return `${head}<div class="empty">${admin.error ? "" : "Načítám…"}</div>`;
  if (!shown.wanted || !shown.trainers.length) {
    return `${head}<div class="empty"><strong>Není z čeho skládat</strong>${shown.trainers.length ? "Zatím si nikdo neobjednal lekci." : "Soustředění nemá žádné trenéry."}</div>`;
  }

  const missing = shown.unplaced.reduce((sum, item) => sum + item.count, 0);
  // Marked as not fitting in: those people do not get them.
  const declined = shown.declined ?? [];
  const wanted = shown.wanted - declined.reduce((sum, item) => sum + item.count, 0);
  const fine = missing + shown.problems === 0;
  const overview = `<div class="card plan-overview">
    ${plan.lessons.length
      ? `<div class="${fine ? "" : "warn-text"}" style="font-weight:700">${fine ? "✓" : "⚠"} V rozpisu je ${wanted - missing} z ${wanted} lekcí${shown.problems > 0 ? `, ${shown.problems} má problém (červeně).` : ", nic se nekříží."}</div>
        ${shown.unplaced.map((item) => `<div class="small warn-text">Nevešlo se: ${esc(item.name)} · ${esc(item.trainer)} · ${item.count}×${item.reason ? ` <span class="muted">(${esc(item.reason)})</span>` : ""}${item.trainerId ? ` <button class="btn secondary" style="padding:2px 10px;font-size:12px" data-ax="plan-decline" data-person="${item.registrationId}" data-trainer="${esc(item.trainerId)}" data-count="${item.count}">Nevejde se</button>` : ""}</div>`).join("")}
        ${declined.length ? `<div class="small muted" style="font-weight:700;margin-top:6px">Nedostanou, nevešlo se</div>${declined.map((item) => `<div class="small muted"><s>${esc(item.name)} · ${esc(item.trainer)} · ${item.count}×</s> <button class="btn secondary" style="padding:2px 10px;font-size:12px" data-ax="plan-decline" data-person="${item.registrationId}" data-trainer="${esc(item.trainerId)}" data-count="0">Vrátit</button></div>`).join("")}` : ""}
        ${shown.outside > 0 ? `<div class="small warn-text">${shown.outside}× lekce mimo nastavené časy. Sestav rozpis znovu, nebo časy vrať.</div>` : ""}`
      : `<b>Rozpis zatím není</b> <span class="muted">· ${shown.wanted} lekcí</span>
        <div class="small muted">Nastav časy, kdy se učí, semináře a oběd. Pak se rozpis sestaví podle příjezdů a přání lidí.</div>`}
    <div class="actions" style="justify-content:flex-start;flex-wrap:wrap;margin-top:10px">
      <button class="btn" data-ax="plan-make" ${view.working ? "disabled" : ""}>${plan.lessons.length ? "Sestavit znovu" : "Sestavit rozpis"}</button>
      ${plan.lessons.length && missing > 0 ? `<button class="btn secondary" data-ax="plan-fill" ${view.working ? "disabled" : ""} title="Dá chybějící lekce do volných časů (i do sálu navíc), ostatní nechá, kde jsou">Doplnit, co se nevešlo</button>` : ""}
      <button class="btn secondary" data-ax="plan-blocks">+ Seminář, pohybovka nebo blok</button>
      <button class="btn secondary" data-ax="plan-settings">Časy lekcí a pravidla</button>
      ${plan.lessons.length
        ? `<button class="btn secondary" data-ax="plan-save" ${view.working || !view.dirty ? "disabled" : ""}>Uložit</button>
          <button class="btn secondary" data-ax="plan-publish" ${view.working ? "disabled" : ""}>${plan.isPublished ? "Skrýt lidem" : "Zveřejnit"}</button>`
        : ""}
    </div>
    ${plan.lessons.length ? `<div class="small muted">${view.dirty ? "Neuloženo. " : ""}${plan.isPublished ? "Rozpis vidí každý v aplikaci i na webu v Infu, i bez přihlášení." : "Lidé rozpis zatím nevidí."}</div>` : ""}
  </div>`;

  const days = shown.days.filter((day) => day.rows.length);
  const date = days.some((day) => day.date === view.date) ? view.date : days[0]?.date ?? "";
  const day = days.find((item) => item.date === date);
  const chips = `<div class="chips">${days
    .map((item) => `<button class="chip ${item.date === date ? "on" : ""}" data-ax="plan-day" data-id="${item.date}">${esc(shortDay(item.date))} <small>${item.lessons}</small></button>`)
    .join("")}</div>`;

  // The day as a page in the club's colours, and whose lessons are when.
  const tools = plan.lessons.length
    ? `<div class="actions" style="justify-content:flex-start;flex-wrap:wrap;margin:0 0 10px">
        <button class="btn secondary" data-ax="plan-sheet" data-id="${date}" data-how="print" ${view.working ? "disabled" : ""}>Vytisknout den</button>
        <button class="btn secondary" data-ax="plan-sheet" data-id="${date}" data-how="download" ${view.working ? "disabled" : ""}>Den jako obrázek</button>
        <button class="btn secondary" data-ax="plan-sheet" data-id="" data-how="print" ${view.working ? "disabled" : ""}>Vytisknout všechny dny</button>
        <button class="btn secondary" data-ax="plan-sheet" data-id="" data-how="download" ${view.working ? "disabled" : ""}>Stáhnout všechny dny (PDF)</button>
      </div>
      <input class="search" style="width:100%;margin-bottom:10px" data-ax="plan-query" placeholder="Hledat lekce podle trenéra nebo tanečníka" value="${esc(view.query ?? "")}">
      ${planFound(view)}`
    : "";

  // A lesson chosen to be moved; the next click says where.
  const moving = plan.lessons.find((item) => planKey(item.trainerId, item.date, item.start) === view.moving);
  const movingBar = moving
    ? `<div class="notice plan-moving"><span class="grow"><b>${esc(shown.people.find((person) => person.id === moving.registrationId)?.name ?? "zrušená přihláška")}</b> · ${esc(planTrainer(view, moving.trainerId))}<br>
        <span class="small">Klikni, kam lekci přesunout, nebo s kým ji prohodit. Jde to i na jiný den.</span></span><button class="btn secondary" data-ax="plan-move-cancel">Zrušit</button></div>`
    : plan.lessons.length
      ? `<div class="small muted" style="margin-bottom:8px">Lekci přetáhni na jiný čas u stejného trenéra. Na jiný den ji přetáhneš přes tlačítko toho dne. Když tam už nějaká je, prohodí se.</div>`
      : "";

  const table = day
    ? `<div class="card plan-table" style="--trainers:${shown.trainers.length}">
        <div class="plan-row plan-header"><span></span>${shown.trainers.map((trainer) => `<b>${esc(trainer.name)}</b>`).join("")}</div>
        ${day.rows
          .map((row) => {
            const pauses = row.cells.filter((cell) => !cell.isSlot && cell.pause);
            const shared = pauses.length && pauses.length === row.cells.length && new Set(pauses.map((cell) => cell.pause)).size === 1;
            const cells = shared
              ? `<div class="plan-pause" style="grid-column:2 / -1">${esc(pauses[0].pause)}</div>`
              : row.cells
                  .map((cell) => {
                    // Each trainer in their own column, even when another one does not teach.
                    const column = `grid-column:${shown.trainers.findIndex((trainer) => trainer.id === cell.trainerId) + 2}`;
                    if (!cell.isSlot) return cell.pause ? `<div class="plan-pause" style="${column}">${esc(cell.pause)}</div>` : "";
                    const key = planKey(cell.trainerId, day.date, row.start);
                    const lesson = plan.lessons.find((item) => planKey(item.trainerId, item.date, item.start) === key);
                    const blocked = plan.blocked.some((item) => planKey(item.trainerId, item.date, item.start) === key);
                    const title = lesson ? shown.people.find((person) => person.id === lesson.registrationId)?.name ?? "zrušená přihláška" : blocked ? "neučí" : "volno";
                    const style = cell.issues.length ? kindStyle("busy") : lesson ? kindStyle("training") : "";
                    const target = moving && canMovePlan(plan, moving, key);
                    return `<button class="plan-slot ${lesson ? "taken" : blocked ? "blocked" : ""} ${target ? "target" : ""} ${view.moving === key ? "source" : ""}" style="${column};${style}" data-ax="plan-cell" data-id="${esc(key)}" data-start="${row.start}" data-trainer="${esc(cell.trainerId)}" data-date="${day.date}" title="${esc(cell.issues.join(", "))}">
                      ${target ? `<small>${lesson ? "prohodit" : "sem"}</small>` : ""}${lesson?.isLocked ? "🔒 " : ""}${esc(title)}${cell.issues.length ? `<small>⚠ ${esc(cell.issues.join(", "))}</small>` : ""}</button>`;
                  })
                  .join("");
            return `<div class="plan-row"><time>${esc(row.start)}<small>${esc(row.end)}</small></time>${cells}</div>`;
          })
          .join("")}
      </div>`
    : "";

  // One trainer's lessons on the web, to send them.
  const links = view.links ?? {};
  // Whose account shows the trainer's lessons, saved right away.
  const accountField = (trainer) => {
    if (!view.trainerAccounts) return "";
    const chosen = view.accounts?.[trainer.id] ?? "";
    const known = view.trainerAccounts.some((item) => item.trainer === chosen);
    return `<select data-plan-account="${esc(trainer.id)}" aria-label="Účet, který uvidí rozpis: ${esc(trainer.name)}" style="width:190px">
      <option value="">bez účtu, jen odkaz</option>
      ${view.trainerAccounts.map((item) => `<option value="${esc(item.trainer)}" ${item.trainer === chosen ? "selected" : ""}>${esc(item.name)}</option>`).join("")}
      ${chosen && !known ? `<option value="${esc(chosen)}" selected>${esc(chosen)}</option>` : ""}</select>`;
  };
  const linksCard = plan.lessons.length
    ? `<div class="card" style="margin:12px 0"><div class="card-title" style="margin-bottom:4px">Odkaz pro trenéra</div>
        <div class="small muted">${Object.keys(links).length
          ? "Jen jeho lekce: koho a kdy učí. Trenérovi s účtem vyber účet, rozpis pak najde v aplikaci v Infu a tady v Soustředění. Externímu trenérovi pošli odkaz: otevře se na webu i v telefonu v aplikaci, bez přihlášení, a každému, kdo odkaz má. Ukazuje vždy naposled uložený rozpis."
          : "Nejdřív rozpis ulož, pak tu bude odkaz pro každého trenéra."}</div>
        ${shown.trainers
          .filter((trainer) => links[trainer.id])
          .map((trainer) => `<div style="display:flex;align-items:center;gap:8px;margin-top:8px"><b style="flex:1">${esc(trainer.name)}</b>${accountField(trainer)}
            <button class="btn secondary" data-ax="plan-link-open" data-id="${esc(trainer.id)}">Otevřít</button>
            <button class="btn secondary" data-ax="plan-link-copy" data-id="${esc(trainer.id)}">Kopírovat odkaz</button></div>`)
          .join("")}</div>`
    : "";

  const peopleList = plan.lessons.length
    ? `<details class="card" ${view.showsPeople ? "open" : ""} data-ax="plan-people"><summary><b>Kdo má jaké lekce</b></summary>
        <div class="user-grid" style="margin-top:10px">${shown.people
          .map((person) => {
            const lessons = plan.lessons
              .filter((lesson) => lesson.registrationId === person.id)
              .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
            const wishes = person.wishes.map((wish) => `${planTrainer(view, wish.trainerId)} ${lessons.filter((lesson) => lesson.trainerId === wish.trainerId).length} z ${wish.count}`).join(", ");
            return `<div class="inner-card"><b>${esc(person.name)}</b><div class="small muted">${esc(wishes)}</div>
              ${lessons.map((lesson) => `<div class="small">${esc(shortDay(lesson.date))} ${esc(lesson.start)} · ${esc(planTrainer(view, lesson.trainerId))}</div>`).join("")}</div>`;
          })
          .join("")}</div></details>`
    : "";

  return `${head}${overview}${plan.lessons.length || days.length ? `${tools}${chips}${movingBar}${table}` : ""}${linksCard}${peopleList}`;
}

function planFound(view) {
  const { plan, view: shown } = view;
  const fold = (value) => value.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase().trim();
  const words = fold(view.query ?? "").split(/\s+/).filter(Boolean);
  if (!words.length) return "";
  const matches = (name) => words.every((word) => fold(name).includes(word));
  const card = (name, note, lessons, who) => `<div class="inner-card"><b>${esc(name)}</b><div class="small muted">${esc(note)}</div>
    ${lessons
      .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start))
      .map((lesson) => `<div class="small">${esc(shortDay(lesson.date))} <b>${esc(lesson.start)}–${esc(lesson.end)}</b> · ${esc(who(lesson))}</div>`)
      .join("")}</div>`;
  const cards = [
    ...shown.trainers
      .filter((trainer) => matches(trainer.name))
      .map((trainer) => {
        const lessons = plan.lessons.filter((lesson) => lesson.trainerId === trainer.id);
        return card(trainer.name, `trenér · lekcí: ${lessons.length}`, lessons, (lesson) => shown.people.find((person) => person.id === lesson.registrationId)?.name ?? "zrušená přihláška");
      }),
    ...shown.people
      .filter((person) => matches(`${person.name} ${person.fullName ?? ""}`))
      .map((person) => {
        const lessons = plan.lessons.filter((lesson) => lesson.registrationId === person.id);
        return card(person.name, `${lessons.length} z ${person.wishes.reduce((sum, wish) => sum + wish.count, 0)} lekcí`, lessons, (lesson) => planTrainer(view, lesson.trainerId));
      }),
  ];
  return cards.length
    ? `<div class="card"><div class="user-grid">${cards.join("")}</div></div>`
    : `<div class="small muted" style="margin-bottom:10px">Nikoho takového v rozpisu není.</div>`;
}

// --- The days as pages (src/lib/camp-sheet-files.ts does the same on the web) ---

async function sheetPicture(sheet) {
  const image = new Image(sheet.width, sheet.height);
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sheet.svg)}`;
  await image.decode();
  return image;
}

async function planSheet(date, how) {
  const view = admin.campView;
  view.working = true;
  admin.notice = "";
  render();
  try {
    const { sheets } = await askPlan(view, view.plan, { sheets: true });
    if (!sheets) throw new Error("Rozpis k tisku se nepodařilo vytvořit. Web je možná potřeba nejdřív aktualizovat.");
    const chosen = sheets.filter((sheet) => !date || sheet.date === date);
    const title = `${admin.camps.find((camp) => camp.id === view.id)?.title ?? "Soustředění"} rozpis`;
    if (how === "print") await printSheets(chosen);
    else if (date) await downloadSheet(chosen[0], title);
    else await downloadPdf(chosen, title);
    admin.error = "";
  } catch (error) {
    admin.error = String(error?.message || error);
  }
  view.working = false;
  render();
}

async function drawnSheet(sheet, scale, type) {
  const image = await sheetPicture(sheet);
  const canvas = document.createElement("canvas");
  canvas.width = sheet.width * scale;
  canvas.height = sheet.height * scale;
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, 0.95));
  if (!blob) throw new Error("Rozpis se nepodařilo vytvořit.");
  return { blob, height: canvas.height, width: canvas.width };
}

function saveSheet(blob, name, ending) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${name.replace(/[^\p{L}\p{N} -]+/gu, "").trim()}.${ending}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

async function downloadSheet(sheet, title) {
  saveSheet((await drawnSheet(sheet, 2.5, "image/png")).blob, `${title} ${sheet.date}`, "png");
}

// The pages (JPEG pictures) as one PDF, each on its own A4 page on its side.
function pdfOf(pages) {
  const encoder = new TextEncoder();
  const parts = [];
  const offsets = [];
  let size = 0;
  const add = (part) => {
    const bytes = typeof part === "string" ? encoder.encode(part) : part;

    parts.push(bytes);
    size += bytes.length;
  };
  const object = (head, data) => {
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
async function downloadPdf(sheets, title) {
  const pages = [];
  for (const sheet of sheets) {
    const { blob, height, width } = await drawnSheet(sheet, 3, "image/jpeg");
    pages.push({ data: new Uint8Array(await blob.arrayBuffer()), height, width });
  }
  saveSheet(pdfOf(pages), title, "pdf");
}

async function printSheets(sheets) {
  if (!sheets.length) return;
  document.getElementById("camp-sheets")?.remove();
  const pages = document.createElement("div");
  const style = document.createElement("style");
  pages.id = "camp-sheets";
  style.textContent = `
    @page { margin: 0; size: A4 landscape; }
    @media screen { #camp-sheets { display: none; } }
    @media print {
      html, body { background: #fff !important; display: block !important; height: auto !important; margin: 0 !important; min-height: 0 !important; overflow: visible !important; padding: 0 !important; }
      body > *:not(#camp-sheets) { display: none !important; }
      #camp-sheets img { break-after: page; display: block; height: auto; max-width: none; width: 100%; }
      #camp-sheets img:last-child { break-after: auto; }
    }`;
  pages.append(style, ...(await Promise.all(sheets.map(sheetPicture))));
  document.body.append(pages);
  window.addEventListener("afterprint", () => pages.remove(), { once: true });
  window.print();
}

// What to put in one slot.
// Another time of the same trainer, when the trainer teaches then.
const canMovePlan = (plan, lesson, key) =>
  key !== planKey(lesson.trainerId, lesson.date, lesson.start) &&
  key.startsWith(`${lesson.trainerId}|`) &&
  !plan.blocked.some((item) => planKey(item.trainerId, item.date, item.start) === key);

// The lesson goes to that time; one that is there already goes where the
// first one was. Both stay there when the timetable is made again.
function movePlanLesson(from, to) {
  admin.campView.moving = null;
  changePlan((plan) => {
    const at = (key) => plan.lessons.find((item) => planKey(item.trainerId, item.date, item.start) === key);
    const lesson = at(from);
    const other = at(to.key);
    if (!lesson) return;
    if (other) Object.assign(other, { date: lesson.date, end: lesson.end, isLocked: true, start: lesson.start });
    Object.assign(lesson, { date: to.date, end: minutesToTime(minutes(to.start) + plan.settings.lessonMinutes), isLocked: true, start: to.start });
  });
}

// Dragging a lesson with the mouse. By hand: the app's window takes the
// system's drag and drop for files.
document.addEventListener("pointerdown", (event) => {
  const source = event.target.closest?.(".plan-slot.taken");
  const view = admin.campView;
  if (!source || event.button !== 0 || event.pointerType === "touch" || !view?.plan || view.moving) return;
  const from = source.dataset.id;
  const lesson = view.plan.lessons.find((item) => planKey(item.trainerId, item.date, item.start) === from);
  if (!lesson) return;
  let ghost = null;
  let target = null;

  const find = (x, y) => {
    const element = document.elementFromPoint(x, y);
    // Over another day's button that day opens.
    const day = element?.closest('[data-ax="plan-day"]');
    if (day && day.dataset.id !== view.date) {
      view.date = day.dataset.id;
      render();
      return null;
    }
    const slot = element?.closest(".plan-slot");
    return slot && canMovePlan(view.plan, lesson, slot.dataset.id) ? slot : null;
  };
  const move = (next) => {
    if (!ghost) {
      if (Math.hypot(next.clientX - event.clientX, next.clientY - event.clientY) < 6) return;
      ghost = document.createElement("div");
      ghost.className = "plan-ghost";
      ghost.textContent = view.view.people.find((person) => person.id === lesson.registrationId)?.name ?? "zrušená přihláška";
      document.body.append(ghost);
      document.body.classList.add("plan-dragging");
    }
    ghost.style.left = `${next.clientX + 12}px`;
    ghost.style.top = `${next.clientY + 8}px`;
    target = find(next.clientX, next.clientY);
    for (const slot of document.querySelectorAll(".plan-slot.over")) if (slot !== target) slot.classList.remove("over");
    target?.classList.add("over");
  };
  const end = (last) => {
    document.removeEventListener("pointermove", move);
    document.removeEventListener("pointerup", end);
    document.removeEventListener("pointercancel", end);
    document.removeEventListener("keydown", cancel);
    if (!ghost) return;
    ghost.remove();
    document.body.classList.remove("plan-dragging");
    for (const slot of document.querySelectorAll(".plan-slot.over")) slot.classList.remove("over");
    // The click that comes after dragging is not one.
    const stop = (click) => click.stopPropagation();
    document.addEventListener("click", stop, { capture: true, once: true });
    setTimeout(() => document.removeEventListener("click", stop, { capture: true }), 0);
    if (last.type === "pointerup" && admin.campView === view) {
      const place = find(last.clientX, last.clientY);
      if (place) movePlanLesson(from, { date: place.dataset.date, key: place.dataset.id, start: place.dataset.start });
    }
  };
  const cancel = (key) => {
    if (key.key === "Escape") end(key);
  };
  document.addEventListener("pointermove", move);
  document.addEventListener("pointerup", end);
  document.addEventListener("pointercancel", end);
  document.addEventListener("keydown", cancel);
});

function planCellDialog(target) {
  const view = admin.campView;
  const { plan, view: shown } = view;
  const key = target.dataset.id;
  const trainerId = target.dataset.trainer;
  const lesson = plan.lessons.find((item) => planKey(item.trainerId, item.date, item.start) === key);
  const blocked = plan.blocked.some((item) => planKey(item.trainerId, item.date, item.start) === key);
  const people = shown.people.filter((person) => person.wishes.some((wish) => wish.trainerId === trainerId));
  const option = (person) => {
    const placed = plan.lessons.filter((item) => item.registrationId === person.id && item.trainerId === trainerId).length;
    const wish = person.wishes.find((item) => item.trainerId === trainerId)?.count ?? 0;
    return `<button class="list-row ${lesson?.registrationId === person.id ? "on" : ""}" data-ax="plan-put" data-person="${person.id}"><span class="grow"><b>${esc(person.name)}</b></span><span class="small ${placed >= wish ? "muted" : ""}">${placed} z ${wish}</span></button>`;
  };

  admin.planCell = { date: target.dataset.date, key, start: target.dataset.start, trainerId };
  modal.innerHTML = `<div class="overlay"><div class="dialog" style="width:440px">
    <div class="header"><div class="grow"><h1 style="font-size:20px">${esc(planTrainer(view, trainerId))}</h1><p>${esc(capital(dayLong(target.dataset.date)))} · ${esc(target.dataset.start)}</p></div></div>
    <div class="camp-form">
      <div class="actions" style="justify-content:flex-start;flex-wrap:wrap;margin:0">
        ${lesson ? `<button class="btn" data-ax="plan-move">Přesunout nebo prohodit</button>` : ""}
        ${lesson ? `<button class="btn secondary" data-ax="plan-lock">${lesson.isLocked ? "Odemknout" : "Zamknout na místě"}</button>` : ""}
        ${lesson || blocked ? `<button class="btn secondary" data-ax="plan-put" data-person="">Volno</button>` : ""}
        ${blocked ? "" : `<button class="btn secondary" data-ax="plan-block">Trenér v tu dobu neučí</button>`}
      </div>
      <div class="small muted" style="font-weight:700;margin-top:6px">Kdo</div>
      <div style="max-height:340px;overflow:auto">${people.map(option).join("") || `<div class="small muted">Nikdo si u trenéra lekci nepřeje.</div>`}</div>
      <div class="actions"><button class="btn secondary" data-action="close">Zavřít</button></div>
    </div></div></div>`;
}

function planPut(person) {
  const cell = admin.planCell;
  modal.innerHTML = "";
  changePlan((plan) => {
    plan.blocked = plan.blocked.filter((item) => planKey(item.trainerId, item.date, item.start) !== cell.key);
    plan.lessons = plan.lessons.filter((item) => planKey(item.trainerId, item.date, item.start) !== cell.key);
    // What was put there by hand stays there.
    if (person !== null) {
      plan.lessons.push({
        date: cell.date, end: minutesToTime(minutes(cell.start) + plan.settings.lessonMinutes), isLocked: true, registrationId: person, start: cell.start, trainerId: cell.trainerId,
      });
    }
  });
}

// --- Časy lekcí a pravidla ---

// A function: app.js (pad) is not loaded yet when this file runs.
const quarterHours = () => Array.from({ length: 24 * 4 }, (_, index) => minutesToTime(index * 15));
const timeSelect = (name, value) =>
  `<select data-ps="${name}">${(quarterHours().includes(value) ? quarterHours() : [...quarterHours(), value].sort()).map((time) => `<option ${time === value ? "selected" : ""}>${time}</option>`).join("")}</select>`;

// The days of a block (date is the first one); none: every day.
const blockDays = (item) => (item.dates?.length ? item.dates : item.date ? [item.date] : []);

function planSettingsDialog(message = "") {
  const view = admin.campView;
  const settings = admin.planSettings;
  const days = view.view.days;
  const trainers = view.view.trainers;
  const breakCard = (item, index) => `<div class="inner-card">
    <div class="meal-row" style="grid-template-columns:1fr auto"><input data-ps="breaks.${index}.title" value="${esc(item.title)}" maxlength="40" placeholder="Název, třeba Focení">${removeButton("ps-break-remove", index, "Odebrat")}</div>
    <div class="small muted" style="font-weight:700;margin:6px 0 4px">Dny (můžeš vybrat víc)</div>
    <div class="chips">${[["", "každý den"], ...days.map((day) => [day.date, shortDay(day.date)])]
      .map(([date, label]) => `<button type="button" class="chip ${(date ? blockDays(item).includes(date) : !item.date) ? "on" : ""}" data-ax="ps-break-day" data-id="${index}" data-date="${date}">${esc(label)}</button>`)
      .join("")}</div>
    <div class="two">
      <label class="field" style="grid-column:1 / -1">Kdo<select data-ps="breaks.${index}.trainerId"><option value="">všichni</option>${trainers.map((trainer) => `<option value="${esc(trainer.id)}" ${item.trainerId === trainer.id ? "selected" : ""}>${esc(trainer.name)}</option>`).join("")}</select></label>
      <label class="field">Od${timeSelect(`breaks.${index}.from`, item.from)}</label>
      <label class="field">Do${timeSelect(`breaks.${index}.to`, item.to)}</label>
    </div>
    ${item.trainerId === "" && trainers.length > 1 ? `<div class="small muted" style="font-weight:700;margin-top:6px">Během něj ve druhém sále učí</div>
    ${trainers.map((trainer) => `<label class="check"><input type="checkbox" data-ps="breaks.${index}.teaching.${esc(trainer.id)}" ${(item.teaching ?? []).includes(trainer.id) ? "checked" : ""}><span>${esc(trainer.name)}</span></label>`).join("")}` : ""}</div>`;
  const hallCard = (item, index) => `<div class="inner-card">
    <div class="meal-row" style="grid-template-columns:1fr auto"><label class="field">Den<select data-ps="extraHalls.${index}.date">${days.map((day) => `<option value="${day.date}" ${item.date === day.date ? "selected" : ""}>${esc(shortDay(day.date))}</option>`).join("")}</select></label>${removeButton("ps-hall-remove", index, "Odebrat")}</div>
    <div class="two">
      <label class="field">Od${timeSelect(`extraHalls.${index}.from`, item.from)}</label>
      <label class="field">Do${timeSelect(`extraHalls.${index}.to`, item.to)}</label>
    </div>
    <div class="small muted" style="font-weight:700;margin-top:6px">Učí</div>
    ${trainers.map((trainer) => `<label class="check"><input type="checkbox" data-ps="extraHalls.${index}.trainerIds.${esc(trainer.id)}" ${item.trainerIds.includes(trainer.id) ? "checked" : ""}><span>${esc(trainer.name)}</span></label>`).join("")}
    ${item.trainerIds.length ? "" : `<div class="small warn-text">Vyber, kdo v sále bude učit.</div>`}</div>`;

  // The blocks have a dialog of their own.
  if (admin.planBlocks) {
    modal.innerHTML = `<div class="overlay"><div class="dialog" style="width:720px">
      <div class="header"><div class="grow"><h1 style="font-size:20px">Bloky v rozpisu</h1></div></div>
      <div class="camp-form plan-settings">
        <div class="section">
          <div class="actions" style="justify-content:flex-start;flex-wrap:wrap;margin:0">${[["seminar", "Seminář"], ["movement", "Pohybovka"], ["custom", "Vlastní blok"], ["pause", "Oběd nebo pauza"]]
            .map(([id, label]) => `<button type="button" class="btn secondary" data-ax="ps-break-add" data-id="${id}">+ ${label}</button>`)
            .join("")}</div>
          <p class="small muted">Lekce se rozdělí kolem bloků.${view.plan.lessons.length ? " Po přidání nebo změně bloku klikni v rozpisu na „Sestavit znovu“." : ""} Když má blok jeden trenér, ostatní dál učí. Když na něm mají být všichni, zvol „všichni“.</p>
          <div class="user-grid" style="grid-template-columns:repeat(auto-fill,minmax(300px,1fr))">${settings.breaks.map(breakCard).join("")}</div></div>
        <div class="actions sticky"><button type="button" class="btn secondary" data-action="close">Zrušit</button><button type="button" class="btn" data-ax="ps-done">Hotovo</button></div>
      </div></div></div>`;
    return;
  }

  modal.innerHTML = `<div class="overlay"><div class="dialog" style="width:720px">
    <div class="header"><div class="grow"><h1 style="font-size:20px">Časy lekcí a pravidla</h1></div></div>
    <div class="camp-form plan-settings">
      ${message ? `<div class="error">${esc(message)}</div>` : ""}
      <div class="section"><div class="card-title">Kdy se učí</div>
        <div class="three">${days.map((day) => `<label class="field">${esc(shortDay(day.date))}<input data-ps="windows.${day.date}" value="${esc(settings.windows[day.date] ?? "")}" placeholder="9:00–18:00"></label>`).join("")}</div>
        <p class="small muted">Lekce se rozdělí kolem oběda, seminářů a dalších bloků.</p>
        <button type="button" class="btn secondary" data-ax="ps-suggest">Navrhnout časy znovu</button></div>
      <div class="section"><div class="card-title">Sál navíc</div>
        <p class="small muted" style="margin-top:-6px">Když je jiný sál volný jen v nějaký den a čas, vyber trenéry, kteří v něm budou učit. Platí i přes oběd a semináře. Lekce, které se nevešly, tam dáš tlačítkem „Doplnit, co se nevešlo“.</p>
        <div class="user-grid" style="grid-template-columns:repeat(auto-fill,minmax(300px,1fr))">${(settings.extraHalls ?? []).map(hallCard).join("")}</div>
        <div class="actions" style="justify-content:flex-start;margin:0"><button type="button" class="btn secondary" data-ax="ps-hall-add">+ Sál navíc</button></div></div>
      <div class="section"><div class="card-title">Pravidla</div>
        <div class="three">
          <label class="field">Délka lekce (min)<input type="number" data-ps="lessonMinutes" data-n="1" min="15" max="180" step="5" value="${settings.lessonMinutes}"></label>
          <label class="field">Nejvýš za sebou<input type="number" data-ps="maxInRow" data-n="1" min="1" max="10" value="${settings.maxInRow}"></label>
          <label class="field">Nejvýš za den (0 = bez limitu)<input type="number" data-ps="maxPerDay" data-n="1" min="0" max="20" value="${settings.maxPerDay}"></label>
        </div>
        <label class="check"><input type="checkbox" data-ps="inPairs" ${settings.inPairs ? "checked" : ""}><span><b>Dvě lekce radši za sebou</b><br><span class="small muted">U stejného trenéra, v limitu „Nejvýš za sebou“.</span></span></label>
        <label class="check"><input type="checkbox" data-ps="clubFirst" ${settings.clubFirst ? "checked" : ""}><span><b>Přednost členům TK Koškovi</b><br><span class="small muted">Když lekce nevyjdou na všechny.</span></span></label></div>
      <div class="section"><div class="card-title">Kdo přijede později nebo odjede dřív</div>
        <div class="three">
          <label class="field">Příjezd odpoledne od${timeSelect("arrivalAfternoon", settings.arrivalAfternoon)}</label>
          <label class="field">Příjezd večer od${timeSelect("arrivalEvening", settings.arrivalEvening)}</label>
          <span></span>
          <label class="field">Odjezd dopoledne${timeSelect("departureMorning", settings.departureMorning)}</label>
          <label class="field">Odjezd odpoledne${timeSelect("departureAfternoon", settings.departureAfternoon)}</label>
          <label class="field">Odjezd večer${timeSelect("departureEvening", settings.departureEvening)}</label>
        </div></div>
      <div class="actions sticky"><button type="button" class="btn secondary" data-action="close">Zrušit</button><button type="button" class="btn" data-ax="ps-done">Hotovo</button></div>
    </div></div></div>`;
}

function planSettingChanged(input) {
  const settings = admin.planSettings;
  const path = input.dataset.ps;
  const value = input.type === "checkbox" ? input.checked : input.dataset.n ? Number(input.value) || 0 : input.value;
  const [first, second, third, ...rest] = path.split(".");
  if (first === "windows") {
    settings.windows[second] = value;
  } else if (first === "breaks" && third === "teaching") {
    // Trainers who teach during it anyway (in the other hall).
    const item = settings.breaks[Number(second)];
    const trainerId = rest.join(".");
    const others = (item.teaching ?? []).filter((id) => id !== trainerId);
    item.teaching = value ? [...others, trainerId] : others;
  } else if (first === "extraHalls" && third === "trainerIds") {
    const item = settings.extraHalls[Number(second)];
    const trainerId = rest.join(".");
    const others = item.trainerIds.filter((id) => id !== trainerId);
    item.trainerIds = value ? [...others, trainerId] : others;
    planSettingsDialog();
  } else if (first === "extraHalls") {
    const item = settings.extraHalls[Number(second)];
    item[third] = value;
    // The end always after the start.
    if (item.from >= item.to) {
      if (third === "to") item.from = minutesToTime(Math.max(minutes(item.to) - 60, 0));
      else if (third === "from") item.to = minutesToTime(Math.min(minutes(item.from) + 60, 24 * 60 - 1));
      planSettingsDialog();
    }
  } else if (first === "breaks") {
    const item = settings.breaks[Number(second)];
    item[third] = value;
    if (third === "trainerId") planSettingsDialog();
    // The end always after the start.
    if (item.from >= item.to) {
      if (third === "to") item.from = minutesToTime(Math.max(minutes(item.to) - 60, 0));
      else item.to = minutesToTime(Math.min(minutes(item.from) + 60, 24 * 60 - 1));
      planSettingsDialog();
    }
  } else {
    settings[first] = value;
  }
}

async function planSettingsClick(action, target) {
  const settings = admin.planSettings;
  if (action === "ps-break-add") {
    // On the shown day, from when its lessons start (a movement class before them).
    const { view: shown, date } = admin.campView;
    const day = shown.days.find((item) => item.date === date && item.rows.length) ?? shown.days.find((item) => item.rows.length) ?? shown.days[0];
    const first = day?.rows.find((row) => row.cells.some((cell) => cell.isSlot));
    const start = Math.min(first ? minutes(first.start) : 9 * 60, 22 * 60);
    const block = (title, from, to, trainerId = "") => ({ date: day?.date ?? "", from: minutesToTime(from), title, to: minutesToTime(to), trainerId });
    // The new one is on top, right under the buttons.
    settings.breaks.unshift(
      {
        custom: () => block("", start, start + 60),
        movement: () => block("Pohybovka", Math.max(start - 45, 0), Math.max(start, 45)),
        pause: () => ({ date: "", from: "12:00", title: "Oběd", to: "13:30", trainerId: "" }),
        seminar: () => block("Seminář", start, start + 60, shown.trainers[0]?.id ?? ""),
      }[target.dataset.id](),
    );
    planSettingsDialog();
    if (target.dataset.id === "custom") modal.querySelector('[data-ps="breaks.0.title"]')?.focus();
  } else if (action === "ps-break-day") {
    const item = settings.breaks[Number(target.dataset.id)];
    const { date } = target.dataset;
    const chosen = blockDays(item);
    const next = !date ? [] : chosen.includes(date) ? chosen.filter((day) => day !== date) : [...chosen, date].sort();
    // The last day stays; without any it would be every day.
    if (next.length || !date) {
      item.date = next[0] ?? "";
      delete item.dates;
      if (next.length > 1) item.dates = next;
      planSettingsDialog();
    }
  } else if (action === "ps-break-remove") {
    settings.breaks.splice(Number(target.dataset.id), 1);
    planSettingsDialog();
  } else if (action === "ps-hall-add") {
    settings.extraHalls = [...(settings.extraHalls ?? []), { date: admin.campView.view.days[0]?.date ?? "", from: "18:00", to: "20:00", trainerIds: [] }];
    planSettingsDialog();
  } else if (action === "ps-hall-remove") {
    settings.extraHalls.splice(Number(target.dataset.id), 1);
    planSettingsDialog();
  } else if (action === "ps-suggest") {
    target.disabled = true;
    try {
      const answer = await askPlan(admin.campView, { ...admin.campView.plan, settings }, { suggest: true });
      admin.planSettings = JSON.parse(JSON.stringify(answer.plan.settings));
      planSettingsDialog();
    } catch (error) {
      planSettingsDialog(String(error?.message ?? error));
    }
  } else if (action === "ps-done") {
    modal.innerHTML = "";
    changePlan((plan) => (plan.settings = settings));
  }
}

// --- Clicks ---

document.addEventListener("click", async (event) => {
  const target = event.target.closest("[data-ax]");
  if (!target || target.matches("input")) return;
  const action = target.dataset.ax;
  const id = target.dataset.id;

  if (action === "tab") {
    if (admin.tab === "schedule" && id !== "schedule" && scheduleChanged() && !confirm("Rozpis má neuložené změny. Zahodit je?")) return;
    if (admin.tab === "schedule" && id !== "schedule") admin.draft = null;
    if (admin.tab === "camps" && id !== "camps") {
      if (!leaveCampView()) return;
    }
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
  } else if (action === "sched-open") {
    const wanted = id === "new" ? null : Number(id);
    if (wanted === admin.draft?.id) return;
    if (scheduleChanged() && !confirm("Rozpis má neuložené změny. Zahodit je?")) return;
    openDraft(wanted === null ? null : admin.schedule.find((item) => item.id === wanted));
    render();
  } else if (action === "sched-save") {
    target.disabled = true;
    await saveSchedule();
  } else if (action === "sched-delete") {
    if (!confirm(`Smazat rozpis „${admin.draft.title}“? Zmizí i jeho bloky z kalendáře sálu.`)) return;
    const answer = await api("DELETE", `/api/rozpis?id=${admin.draft.id}`);
    if (answer.status !== 200) {
      admin.error = answer.body?.message ?? "Smazat se nepodařilo.";
      return render();
    }
    admin.draft = null;
    scheduleReloaded(answer.body?.message ?? "Rozpis je smazaný.");
  } else if (action === "whatsapp") {
    const person = schedulePeople(parseSchedule(admin.draft.body)).find((item) => item.key === id);
    if (!person) return;
    const text = [
      `Ahoj, posílám tvoje lekce – ${admin.draft.title.trim() || "Externí trenér"}:`,
      ...person.lines,
      admin.savedDraft.published ? "\nCelý rozpis: https://sal.tkkoskovi.cz/rozpis" : "",
    ]
      .filter(Boolean)
      .join("\n");
    openWeb(`https://wa.me/${admin.phones[id] ?? ""}?text=${encodeURIComponent(text)}`);
    admin.opened.add(id);
    document.getElementById("sched-wa").innerHTML = scheduleWhatsApp();
  } else if (action === "requests-all") {
    admin.requestsAll = Boolean(id);
    render();
  } else if (action === "request-status") {
    const request = admin.requests?.find((item) => item.id === id);
    if (!request) return;
    const answer = await api("PATCH", `/api/rozpis/zadosti/${encodeURIComponent(id)}`, { status: request.status === "done" ? "pending" : "done" });
    if (answer.status !== 200) {
      admin.error = answer.body?.message ?? "Nepodařilo se to.";
      return render();
    }
    refreshAdmin("requests");
  } else if (action === "request-wa") {
    const request = admin.requests?.find((item) => item.id === id);
    if (request?.phone) openWeb(`https://wa.me/${request.phone.replace(/\D/g, "")}`);
  } else if (action === "camp-new") {
    openCampEdit(newCamp());
  } else if (action === "camp-edit" || action === "camp-copy") {
    const camp = admin.camps?.find((item) => item.id === id);
    if (camp) openCampEdit(action === "camp-copy" ? copyCamp(camp) : camp);
  } else if (action === "camp-registrations") {
    admin.campView = { filter: "all", id, kind: "registrations", registrations: null };
    admin.error = "";
    render();
    await loadRegistrations().catch((error) => (admin.error = String(error?.message ?? error)));
    render();
  } else if (action === "camp-plan") {
    await openCampPlan(id);
  } else if (action === "camp-back") {
    if (leaveCampView()) render();
  } else if (action === "camp-account") {
    const answer = await api("PUT", "/api/soustredeni/nastaveni", { account: document.getElementById("camp-account").value.trim() });
    if (answer.status !== 200) {
      admin.error = answer.body?.message ?? "Účet se nepodařilo uložit.";
      return render();
    }
    campsChanged(answer.body?.message ?? "Účet je uložený.");
  } else if (action === "registration-filter") {
    admin.campView.filter = id;
    render();
  } else if (action.startsWith("registration-")) {
    const item = admin.campView?.registrations?.find((registration) => String(registration.id) === id);
    if (!item) return;
    if (action === "registration-paid") await changeRegistration(item.id, { paid: !item.paidAt });
    else if (action === "registration-amount") amountDialog(item);
    else if (action === "registration-name") namesDialog(item);
    else if (action === "registration-partner") partnerDialog(item);
    else if (action === "registration-external") await changeRegistration(item.id, { isExternal: !item.isExternal });
    else if (action === "registration-bed") await changeRegistration(item.id, { accommodation: item.accommodation === "own" ? "camp" : "own" });
    else if (action === "registration-cancel") await changeRegistration(item.id, { cancelled: !item.cancelledAt });
    else if (action === "registration-delete" && confirm(`Smazat přihlášku – ${registrationName(item)}? Smažou se i údaje. Nejde to vrátit.`)) {
      await changeRegistration(item.id, undefined, "DELETE");
    }
  } else if (action === "cf-save") {
    target.disabled = true;
    await saveCamp();
  } else if (action === "cf-delete") {
    const camp = admin.campView?.camp;
    if (!camp || !confirm(`Smazat soustředění ${camp.title}? Smažou se i všechny přihlášky. Nejde to vrátit.`)) return;
    const answer = await api("DELETE", `/api/soustredeni/${encodeURIComponent(camp.id)}`);
    if (answer.status !== 200) {
      admin.error = answer.body?.message ?? "Smazat se nepodařilo.";
      return render();
    }
    admin.campView = null;
    campsChanged(answer.body?.message ?? "Soustředění je smazané.");
  } else if (action.startsWith("cf-")) {
    campEditClick(action, target);
  } else if (action === "plan-make") {
    await makePlan();
  } else if (action === "plan-link-open") {
    openWeb(admin.campView.links[id]);
  } else if (action === "plan-link-copy") {
    try {
      await navigator.clipboard.writeText(admin.campView.links[id]);
      target.textContent = "Zkopírováno";
    } catch {
      target.textContent = "Nejde zkopírovat";
    }
  } else if (action === "plan-sheet") {
    await planSheet(id, target.dataset.how);
  } else if (action === "plan-fill") {
    await makePlan(true);
  } else if (action === "plan-save") {
    await savePlan();
  } else if (action === "plan-publish") {
    await savePlan(!admin.campView.plan.isPublished);
  } else if (action === "plan-settings" || action === "plan-blocks") {
    admin.planBlocks = action === "plan-blocks";
    admin.planSettings = JSON.parse(JSON.stringify(admin.campView.plan.settings));
    planSettingsDialog();
  } else if (action === "plan-day") {
    admin.campView.date = id;
    render();
  } else if (action === "plan-cell") {
    const { moving, plan } = admin.campView;
    const lesson = moving && plan.lessons.find((item) => planKey(item.trainerId, item.date, item.start) === moving);
    if (lesson && canMovePlan(plan, lesson, id)) {
      movePlanLesson(moving, { date: target.dataset.date, key: id, start: target.dataset.start });
    } else {
      planCellDialog(target);
    }
  } else if (action === "plan-move") {
    admin.campView.moving = admin.planCell.key;
    modal.innerHTML = "";
    render();
  } else if (action === "plan-move-cancel") {
    admin.campView.moving = null;
    render();
  } else if (action === "plan-put") {
    planPut(target.dataset.person ? Number(target.dataset.person) : null);
  } else if (action === "plan-decline") {
    // count 0: the lessons fit again; otherwise they are added to those
    // already marked as not fitting in.
    const registrationId = Number(target.dataset.person);
    const trainerId = target.dataset.trainer;
    const count = Number(target.dataset.count);
    changePlan((plan) => {
      const same = (item) => item.registrationId === registrationId && item.trainerId === trainerId;
      const already = (plan.declined ?? []).filter(same).reduce((sum, item) => sum + item.count, 0);
      plan.declined = (plan.declined ?? []).filter((item) => !same(item));
      if (count > 0) plan.declined.push({ count: already + count, registrationId, trainerId });
    });
  } else if (action === "plan-lock") {
    const key = admin.planCell.key;
    modal.innerHTML = "";
    changePlan((plan) => {
      const lesson = plan.lessons.find((item) => planKey(item.trainerId, item.date, item.start) === key);
      if (lesson) lesson.isLocked = !lesson.isLocked;
    });
  } else if (action === "plan-block") {
    const cell = admin.planCell;
    planPut(null);
    changePlan((plan) => plan.blocked.push({ date: cell.date, start: cell.start, trainerId: cell.trainerId }));
  } else if (action.startsWith("ps-")) {
    await planSettingsClick(action, target);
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
  if (which === "sched-field") return scheduleTyped(event.target);
  if (event.target.dataset?.cf && !["bool"].includes(event.target.dataset.t) && event.target.tagName !== "SELECT" && event.target.type !== "date") {
    return campFieldChanged(event.target, false);
  }
  if (event.target.dataset?.ps && event.target.type !== "checkbox" && event.target.tagName !== "SELECT") return planSettingChanged(event.target);
  if (which !== "query" && which !== "user-query" && which !== "plan-query") return;
  if (which === "plan-query") admin.campView.query = event.target.value;
  else admin[which === "query" ? "query" : "userQuery"] = event.target.value;
  const position = event.target.selectionStart;
  render();
  const field = main.querySelector(`[data-ax="${which}"]`);
  field?.focus();
  field?.setSelectionRange(position, position);
});

// A phone number by a name in the schedule: saved when the field is left.
document.addEventListener("change", async (event) => {
  const field = event.target;
  if (field.dataset?.planAccount) return setPlanAccount(field.dataset.planAccount, field.value);
  // The camp editor: switches, choices and dates draw the part again.
  if (field.dataset?.cf && (field.dataset.t === "bool" || field.tagName === "SELECT" || field.type === "date")) return campFieldChanged(field, true);
  if (field.dataset?.cf) return render();
  if (field.dataset?.ax === "cf-range") {
    const view = admin.campView;
    view[field.name] = field.value;
    if (view.to < view.from) view.to = view.from;
    return render();
  }
  if (field.dataset?.ps && (field.type === "checkbox" || field.tagName === "SELECT")) return planSettingChanged(field);
  if (field.dataset?.ax !== "phone") return;
  const answer = await api("PUT", "/api/rozpis/telefony", { name: field.dataset.name, phone: field.value });
  if (answer.status !== 200) {
    field.setCustomValidity(answer.body?.message ?? "Číslo se nepodařilo uložit.");
    field.reportValidity();
    return;
  }
  field.setCustomValidity("");
  if (answer.body?.phone) {
    admin.phones[field.dataset.id] = answer.body.phone;
    field.value = formatPhone(answer.body.phone);
  } else {
    delete admin.phones[field.dataset.id];
  }
});

// Leaving what is open over the camps (unsaved changes are asked about).
function leaveCampView() {
  const view = admin.campView;
  if (!view) return true;
  const changed = view.kind === "plan" ? view.dirty : view.kind === "edit" ? JSON.stringify(view.camp) !== view.original : false;
  if (changed && !confirm("Máš neuložené změny. Zahodit je?")) return false;
  admin.campView = null;
  admin.error = "";
  return true;
}

document.addEventListener("toggle", (event) => {
  if (event.target.dataset?.ax === "plan-people" && admin.campView) admin.campView.showsPeople = event.target.open;
}, true);
