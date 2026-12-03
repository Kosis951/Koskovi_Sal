// TK Koškovi for Windows: lessons with trainers, as in the phone apps. A
// dancer books a free time and sees their lessons; a trainer confirms the
// requests, writes a lesson in for a guest and sets when they teach.
// Loaded before app.js, whose helpers (api, state, esc, render…) it uses.
"use strict";

let lessonTrainers = [];
let lessonCalendar = null;
let lessonNotice = "";
let lessonError = "";

function savedLessonTrainer() {
  try {
    return localStorage.getItem("lessons.trainer") || "";
  } catch {
    return "";
  }
}

async function loadLessons() {
  lessonError = "";

  if (!isSignedIn()) {
    lessonTrainers = [];
    lessonCalendar = null;
    return;
  }

  const answer = await api("GET", "/api/lessons").catch(() => null);

  if (answer?.status !== 200) {
    lessonError = answer?.body?.message ?? "Lekce se nepodařilo načíst.";
    return;
  }

  lessonTrainers = answer.body?.trainers ?? [];
  const wanted = lessonCalendar?.trainer || savedLessonTrainer();
  await loadLessonCalendar(lessonTrainers.find((item) => item.trainer === wanted)?.trainer ?? lessonTrainers[0]?.trainer);
}

async function loadLessonCalendar(trainer) {
  if (!trainer) {
    lessonCalendar = null;
    return;
  }

  const answer = await api("GET", `/api/lessons/${encodeURIComponent(trainer)}`).catch(() => null);

  if (answer?.status === 200) {
    lessonCalendar = answer.body;
  } else {
    lessonError = answer?.body?.message ?? "Kalendář trenéra se nepodařilo načíst.";
  }
}

// --- Dialogs (shared with camps.js) ---

// A dialog with a form; onSubmit(form) gives { ok, message } and the dialog
// closes on ok.
function formDialog({ title, subtitle = "", body, submit = "Uložit", width = 540, onSubmit }) {
  modal.innerHTML = `<div class="overlay"><div class="dialog" style="width:${width}px">
    <div class="header"><div class="grow"><h1 style="font-size:20px">${esc(title)}</h1>${subtitle ? `<p>${esc(subtitle)}</p>` : ""}</div></div>
    <form id="extra-form">
      <div class="error" id="form-error" hidden></div>
      ${body}
      <div class="actions"><button type="button" class="btn secondary" data-action="close">Zrušit</button><button class="btn" type="submit">${esc(submit)}</button></div>
    </form></div></div>`;

  const form = document.getElementById("extra-form");

  // Chips in a group: one is on.
  form.querySelectorAll(".chips[data-group]").forEach((group) =>
    group.addEventListener("click", (event) => {
      const chip = event.target.closest(".chip");
      if (!chip) return;
      group.querySelectorAll(".chip").forEach((item) => item.classList.toggle("on", item === chip));
      form.dispatchEvent(new Event("chips"));
    }),
  );

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    const result = await onSubmit(form).catch((error) => ({ message: String(error), ok: false }));
    button.disabled = false;

    // "keep": the dialog has opened itself again.
    if (result.ok === "keep") {
      return;
    } else if (result.ok) {
      modal.innerHTML = "";
    } else {
      const box = document.getElementById("form-error");
      box.hidden = false;
      box.textContent = result.message || "Nepodařilo se to uložit.";
    }
  });

  return form;
}

const chipValue = (form, group) => form.querySelector(`[data-group="${group}"] .chip.on`)?.dataset.value ?? "";

// { ok, message } from an API answer.
const outcome = (answer, fallback) =>
  answer?.status === 200 ? { message: answer.body?.message ?? fallback, ok: true } : { message: answer?.body?.message ?? "Nepodařilo se to uložit.", ok: false };

// --- Screen ---

const greyStyle = "background:var(--subtle);color:var(--muted);border-color:var(--line)";
const lessonStatus = (status) =>
  ({
    confirmed: ["Potvrzená", kindStyle("training")],
    declined: ["Odmítnutá", greyStyle],
    pending: ["Čeká na trenéra", kindStyle("cleanup")],
  })[status] ?? ["Zrušená", greyStyle];

const isAskingMove = (lesson) =>
  lesson.moveState === "asked" && Boolean(lesson.moveUntil) && Date.parse(lesson.moveUntil) > Date.now();

// Lessons follow each other from the start of the trainer's time: one with
// free time before it moves there 24 hours ahead; the dancer confirms it.
function moveText(lesson, isTrainer) {
  if (!isTrainer && lesson.shiftTo) {
    return `Vaše lekce bude posunuta na ${lesson.shiftTo.start}–${lesson.shiftTo.end}, pokud se dřívější časy nezaplní (rozhodne se 24 h předem).`;
  }
  const from = lesson.movedFrom;
  if (!from || lesson.moveState === "declined") return "";
  if (isAskingMove(lesson)) {
    return isTrainer
      ? `Posunuto z ${from}, čeká na potvrzení.`
      : `Lekce se posunula z ${from}. Potvrď to do hodiny, jinak se domluv přímo s trenérem.`;
  }
  if (lesson.moveState === "confirmed") return `Posunuto z ${from}.`;
  return isTrainer
    ? `Posunuto z ${from}, nepotvrzeno – domluvte se.`
    : `Lekce se posunula z ${from} a nestihl/a jsi to potvrdit. Domluv se přímo s trenérem.`;
}

function lessonCard(lesson, { asTrainer, buttons }) {
  const [label, style] = lessonStatus(lesson.status);
  const who = asTrainer
    ? `<div style="font-weight:700">${esc(lesson.requester)}</div>`
    : lesson.partner
      ? `<div class="small muted">s partnerem/kou ${esc(lesson.partner)}</div>`
      : "";
  const move = moveText(lesson, asTrainer);

  return `<div class="entry">
    <div class="entry-top">
      <div class="lesson-day"><b>${esc(weekdayShort(lesson.date))}</b><span>${dateOf(lesson.date).getDate()}. ${dateOf(lesson.date).getMonth() + 1}.</span></div>
      <div class="grow">
        <div style="font-weight:800;font-variant-numeric:tabular-nums">${esc(lesson.start)}–${esc(lesson.end)}</div>
        ${who}
        ${lesson.note ? `<div class="small muted">${esc(lesson.note)}</div>` : ""}
      </div>
      <span class="pill" style="${style}">${esc(label)}</span>
    </div>
    ${move ? `<div class="move-note">${esc(move)}</div>` : ""}
    ${buttons ? `<div class="actions" style="justify-content:flex-start;margin-top:10px">${buttons}</div>` : ""}
  </div>`;
}

function viewLessons() {
  const calendar = lessonCalendar;
  const subtitle = calendar?.trainerName ?? "Objednávání lekcí u trenérů";
  const manage = Boolean(calendar?.canManage);
  const buttons = manage
    ? `<button class="hbtn" data-lx="guest">${icon("plus").replace("<svg", '<svg style="width:15px;height:15px"')}Zapsat lekci</button>
       <button class="hbtn" data-lx="windows">Časy výuky</button>`
    : "";
  const top = `${header("Lekce s trenéry", subtitle, buttons)}`;

  if (!isSignedIn()) {
    return `${top}<div class="body"><div class="empty"><strong>Lekce u trenérů</strong>
      Přihlas se a uvidíš volné termíny svého trenéra, objednáš lekci a budeš mít přehled o svých lekcích.
      <button class="btn" data-go="account">Přihlásit se</button></div></div>`;
  }

  const boxes = `${errorBox()}${lessonError ? `<div class="error">${esc(lessonError)}</div>` : ""}${
    lessonNotice ? `<div class="notice">${esc(lessonNotice)}</div>` : ""
  }`;

  if (!lessonTrainers.length) {
    return `${top}<div class="body">${boxes}<div class="empty"><strong>Žádný trenér</strong>Zatím tu žádný trenér nemá kalendář lekcí.</div></div>`;
  }

  const trainers =
    lessonTrainers.length > 1
      ? `<div class="chips">${lessonTrainers
          .map((item) => `<button class="chip ${item.trainer === calendar?.trainer ? "on" : ""}" data-lx="trainer" data-id="${esc(item.trainer)}">${esc(item.name)}</button>`)
          .join("")}</div>`
      : "";

  if (!calendar) {
    return `${top}<div class="body">${boxes}${trainers}<div class="empty"><strong>Načítám…</strong></div></div>`;
  }

  const columns = [];

  if (manage) {
    const requests = calendar.requests ?? [];
    const lessons = calendar.lessons ?? [];
    columns.push(`<div class="lesson-section">
      ${
        requests.length
          ? `<div class="card-title">${icon("lessons")}Žádosti o lekci (${requests.length})</div>
            <div class="lesson-grid">${requests
              .map((lesson) =>
                lessonCard(lesson, {
                  asTrainer: true,
                  buttons: `<button class="btn secondary" data-lx="change" data-do="decline" data-id="${esc(lesson.id)}">Odmítnout</button>
                    <button class="btn" data-lx="change" data-do="confirm" data-id="${esc(lesson.id)}">Potvrdit</button>`,
                }),
              )
              .join("")}</div><div style="height:18px"></div>`
          : ""
      }
      <div class="card-title">${icon("hall")}Potvrzené lekce</div>
      ${
        lessons.length
          ? `<div class="lesson-grid">${lessons
              .map((lesson) =>
                lessonCard(lesson, {
                  asTrainer: true,
                  buttons: `${
                    lesson.phone
                      ? `<button class="btn secondary" data-lx="whatsapp" data-id="${esc(lesson.id)}">WhatsApp</button>`
                      : ""
                  }<button class="btn danger" data-lx="change" data-do="cancel" data-id="${esc(lesson.id)}">Zrušit lekci</button>`,
                }),
              )
              .join("")}</div>`
          : `<p class="muted">Až někdo lekci objedná a ty ji potvrdíš, bude tady.</p>`
      }
    </div>`);
  }

  // An administrator managing someone else's calendar may sign up too.
  if (!manage || calendar.isOwnCalendar === false) {
    const mine = calendar.mine ?? [];
    const free = (calendar.slots ?? []).filter((slot) => slot.state === "free");
    const byDay = new Map();
    for (const slot of free) byDay.set(slot.date, [...(byDay.get(slot.date) ?? []), slot]);

    // Below the trainer's own part: signing up like a dancer.
    columns.push(`<div class="lesson-section">
      ${manage ? `<h2 class="section-head">Přihlásit se na lekci u trenéra ${esc(calendar.trainerName)}</h2>` : ""}
      <div class="card-title">${icon("lessons")}Moje lekce</div>
      ${
        mine.length
          ? `<div class="lesson-grid">${mine
              .map((lesson) =>
                lessonCard(lesson, {
                  asTrainer: false,
                  buttons: `${
                    isAskingMove(lesson)
                      ? `<button class="btn" data-lx="change" data-do="accept-move" data-id="${esc(lesson.id)}">Potvrdit posun</button>
                         <button class="btn secondary" data-lx="change" data-do="decline-move" data-id="${esc(lesson.id)}">Nechci</button>`
                      : ""
                  }${
                    lesson.status === "pending" || lesson.status === "confirmed"
                      ? `<button class="btn danger" data-lx="change" data-do="cancel" data-id="${esc(lesson.id)}">Zrušit lekci</button>`
                      : ""
                  }`,
                }),
              )
              .join("")}</div>`
          : `<p class="muted">Zatím žádná lekce. Vyber si volný termín.</p>`
      }
      <div class="card-title" style="margin-top:18px">${icon("hall")}Volné termíny</div>
      ${
        byDay.size
          ? `<div class="card">${[...byDay.keys()]
              .sort()
              .map(
                (day) => `<div class="slot-day"><div><b>${esc(capital(weekdayShort(day)))}</b> ${esc(dayShort(day))}</div>
                  <div class="slots">${byDay
                    .get(day)
                    .map((slot) => `<button class="slot" data-lx="slot" data-date="${esc(slot.date)}" data-start="${esc(slot.start)}" data-end="${esc(slot.end)}">${esc(slot.start)}–${esc(slot.end)}</button>`)
                    .join("")}</div></div>`,
              )
              .join("")}</div>`
          : `<p class="muted">Trenér teď nemá volný termín. Zkus to později.</p>`
      }
    </div>`);
  }

  return `${top}<div class="body">${boxes}${trainers}${columns.join("")}</div>`;
}

// --- Actions ---

function findLesson(id) {
  const calendar = lessonCalendar;
  return [...(calendar?.mine ?? []), ...(calendar?.requests ?? []), ...(calendar?.lessons ?? [])].find((lesson) => lesson.id === id);
}

async function afterLessonChange(message) {
  lessonNotice = message ?? "";
  await loadLessonCalendar(lessonCalendar?.trainer);
  render();
}

function lessonRequestDialog(slot) {
  const calendar = lessonCalendar;
  formDialog({
    body: `<div class="free-slot"><span class="pill" style="${kindStyle("free")}">Volný termín</span>
        <div style="font-size:30px;font-weight:800">${esc(slot.start)}–${esc(slot.end)}</div>
        <div style="font-weight:600">${esc(capital(dayLong(slot.date)))}</div></div>
      <label class="field">Partner/ka (prázdné = sólo)<input name="partner" value="${esc(calendar?.viewerPartner ?? "")}" maxlength="80"></label>
      <label class="field">Poznámka pro trenéra<textarea name="note" rows="3" placeholder="na čem chcete pracovat"></textarea></label>
      <p class="small muted" style="margin-top:0">Lekce platí, až ji trenér potvrdí.</p>`,
    onSubmit: async (form) => {
      const data = new FormData(form);
      const result = outcome(
        await api("POST", `/api/lessons/${encodeURIComponent(calendar.trainer)}`, {
          date: slot.date,
          end: slot.end,
          note: String(data.get("note") ?? "").trim(),
          partner: String(data.get("partner") ?? "").trim(),
          start: slot.start,
        }),
        "Žádost je odeslaná.",
      );
      if (result.ok) void afterLessonChange(result.message);
      return result;
    },
    submit: "Objednat lekci",
    subtitle: calendar?.trainerName,
    title: "Objednat lekci",
  });
}

// The trainer writes a lesson in for somebody without an account (any time,
// confirmed right away).
function guestLessonDialog() {
  const calendar = lessonCalendar;
  formDialog({
    body: `<label class="field">Jméno<input name="guest" required maxlength="80" placeholder="kdo přijde"></label>
      <div class="two">
        <label class="field">Partner/ka (nepovinné)<input name="partner" maxlength="80"></label>
        <label class="field">Telefon (nepovinné)<input name="phone" maxlength="30" placeholder="pro WhatsApp"></label>
      </div>
      <div class="three">
        <label class="field">Den<input type="date" name="date" value="${todayKey()}" min="${todayKey()}" required></label>
        <label class="field">Od<input type="time" name="start" value="17:00" step="300" required></label>
        <label class="field">Do<input type="time" name="end" value="17:45" step="300" required></label>
      </div>
      <label class="field">Poznámka<textarea name="note" rows="2" placeholder="nepovinné"></textarea></label>`,
    onSubmit: async (form) => {
      const data = new FormData(form);
      const value = (name) => String(data.get(name) ?? "").trim();
      if (value("start") >= value("end")) return { message: "Konec musí být později než začátek.", ok: false };
      const result = outcome(
        await api("POST", `/api/lessons/${encodeURIComponent(calendar.trainer)}`, {
          date: value("date"),
          end: value("end"),
          guest: value("guest"),
          note: value("note"),
          partner: value("partner"),
          phone: value("phone"),
          start: value("start"),
        }),
        "Lekce je zapsaná.",
      );
      if (result.ok) void afterLessonChange(result.message);
      return result;
    },
    submit: "Zapsat lekci",
    subtitle: "Pro hosta bez účtu",
    title: "Zapsat lekci",
  });
}

const weekdayNames = ["Pondělí", "Úterý", "Středa", "Čtvrtek", "Pátek", "Sobota", "Neděle"];

function windowTitle(window) {
  if (window.date) return capital(dayLong(window.date));
  return ["Každé pondělí", "Každé úterý", "Každou středu", "Každý čtvrtek", "Každý pátek", "Každou sobotu", "Každou neděli"][(window.weekday ?? 1) - 1] ?? "";
}

function windowValidity(window) {
  if (window.validFrom && window.validUntil) return `Od ${dayShort(window.validFrom)} do ${dayShort(window.validUntil)}`;
  if (window.validFrom) return `Od ${dayShort(window.validFrom)}`;
  if (window.validUntil) return `Do ${dayShort(window.validUntil)}`;
  return "";
}

// When the trainer teaches, cut into lessons dancers can book; a new one is
// added below the list.
function windowsDialog(message = "") {
  const calendar = lessonCalendar;
  const windows = calendar?.windows ?? [];
  const list = windows.length
    ? windows
        .map(
          (window) => `<div class="entry" style="display:flex;align-items:center;gap:10px;margin-top:8px">
            <div class="grow" style="flex:1"><div style="font-weight:700">${esc(windowTitle(window))}</div>
              <div class="small muted">${esc(window.start)}–${esc(window.end)} · lekce ${esc(window.lessonMinutes)} min</div>
              ${windowValidity(window) ? `<div class="small muted">${esc(windowValidity(window))}</div>` : ""}</div>
            <button type="button" class="icon-btn" title="Smazat" data-lx="window-delete" data-id="${esc(window.id)}">${icon("trash").replace("<svg", '<svg style="width:15px;height:15px"')}</button>
          </div>`,
        )
        .join("")
    : `<p class="muted">Zatím žádné časy. Přidej, kdy učíš – tanečníci pak uvidí volné lekce a objednají si je.</p>`;

  const form = formDialog({
    body: `${message ? `<div class="notice">${esc(message)}</div>` : ""}${list}
      <p class="small muted">Smazáním času zmizí jen volné lekce v něm; objednané a potvrzené lekce zůstanou.</p>
      <div class="card-title" style="margin-top:18px">${icon("plus")}Přidat čas výuky</div>
      <div class="chips" data-group="repeat"><button type="button" class="chip on" data-value="weekly">Každý týden</button><button type="button" class="chip" data-value="once">Jeden den</button></div>
      <div class="chips" data-group="weekday" data-when="weekly">${weekdayNames
        .map((name, index) => `<button type="button" class="chip ${index === 0 ? "on" : ""}" data-value="${index + 1}">${name.slice(0, 2)}</button>`)
        .join("")}</div>
      <label class="field" data-when="once" hidden>Den<input type="date" name="date" value="${todayKey()}" min="${todayKey()}"></label>
      <div class="three">
        <label class="field">Od<input type="time" name="start" value="14:00" step="300"></label>
        <label class="field">Do<input type="time" name="end" value="18:00" step="300"></label>
        <label class="field">Délka lekce<select name="length">${[30, 45, 60, 90].map((length) => `<option ${length === 45 ? "selected" : ""}>${length}</option>`).join("")}</select></label>
      </div>
      <label class="field" data-when="weekly">Platí do (nepovinné)<input type="date" name="until" min="${todayKey()}"></label>
      <p class="small muted" id="window-count"></p>`,
    onSubmit: async (form) => {
      const data = new FormData(form);
      const repeat = chipValue(form, "repeat");
      const body = {
        end: String(data.get("end") ?? ""),
        lessonMinutes: Number(data.get("length") ?? 45),
        start: String(data.get("start") ?? ""),
      };
      if (repeat === "weekly") {
        body.weekday = Number(chipValue(form, "weekday") || 1);
        if (data.get("until")) body.validUntil = String(data.get("until"));
      } else {
        body.date = String(data.get("date") ?? "");
      }
      const answer = await api("POST", `/api/lessons/${encodeURIComponent(calendar.trainer)}/windows`, body);
      const result = outcome(answer, "Nabídka je přidaná.");
      if (result.ok) {
        await loadLessonCalendar(calendar.trainer);
        render();
        windowsDialog(result.message);
        return { message: "", ok: "keep" };
      }
      return result;
    },
    submit: "Přidat",
    subtitle: "Kdy učíš a jak dlouhé jsou lekce",
    title: "Časy výuky",
    width: 600,
  });

  const update = () => {
    const repeat = chipValue(form, "repeat");
    form.querySelectorAll("[data-when]").forEach((item) => (item.hidden = item.dataset.when !== repeat));
    const data = new FormData(form);
    const span = minutes(String(data.get("end") ?? "0:00")) - minutes(String(data.get("start") ?? "0:00"));
    const count = Math.max(Math.floor(span / Number(data.get("length") ?? 45)), 0);
    form.querySelector("#window-count").textContent = count
      ? `Vejde se ${count} ${count === 1 ? "lekce" : count < 5 ? "lekce" : "lekcí"} po ${data.get("length")} min.`
      : "Do tohoto času se nevejde ani jedna lekce.";
    form.querySelector('button[type="submit"]').disabled = count === 0;
  };
  form.addEventListener("chips", update);
  form.addEventListener("input", update);
  update();
}

document.addEventListener("click", async (event) => {
  const target = event.target.closest("[data-lx]");
  if (!target) return;
  const action = target.dataset.lx;

  if (action === "trainer") {
    try {
      localStorage.setItem("lessons.trainer", target.dataset.id);
    } catch {
      // Only a convenience.
    }
    lessonNotice = "";
    lessonCalendar = { ...lessonCalendar, trainer: target.dataset.id };
    await loadLessonCalendar(target.dataset.id);
    render();
  } else if (action === "slot") {
    lessonRequestDialog({ date: target.dataset.date, end: target.dataset.end, start: target.dataset.start });
  } else if (action === "guest") {
    guestLessonDialog();
  } else if (action === "windows") {
    windowsDialog();
  } else if (action === "window-delete") {
    const window = lessonCalendar?.windows?.find((item) => item.id === target.dataset.id);
    if (!window || !confirm(`Smazat čas výuky ${windowTitle(window)} ${window.start}–${window.end}?`)) return;
    const answer = await api("DELETE", `/api/lessons/${encodeURIComponent(lessonCalendar.trainer)}/windows`, { id: window.id });
    await loadLessonCalendar(lessonCalendar.trainer);
    render();
    windowsDialog(answer.status === 200 ? answer.body?.message ?? "Nabídka je smazaná." : "");
    if (answer.status !== 200) {
      const box = document.getElementById("form-error");
      box.hidden = false;
      box.textContent = answer.body?.message ?? "Smazat se nepodařilo.";
    }
  } else if (action === "whatsapp") {
    const lesson = findLesson(target.dataset.id);
    if (!lesson?.phone) return;
    const text = `Ahoj, připomínám lekci ${dayLong(lesson.date)} ${lesson.start}–${lesson.end}.`;
    openWeb(`https://wa.me/${lesson.phone.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`);
  } else if (action === "change") {
    const lesson = findLesson(target.dataset.id);
    const what = target.dataset.do;
    if (!lesson) return;
    if (what === "cancel" && !confirm(`Zrušit lekci ${dayLong(lesson.date)} ${lesson.start}?`)) return;
    const answer = await api("PATCH", `/api/lessons/${encodeURIComponent(lessonCalendar.trainer)}/${encodeURIComponent(lesson.id)}`, { action: what });
    lessonError = answer.status === 200 ? "" : answer.body?.message ?? "Nepodařilo se to.";
    await afterLessonChange(answer.status === 200 ? answer.body?.message : "");
  }
});
