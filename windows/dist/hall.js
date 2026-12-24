// TK Koškovi for Windows: changes in the hall calendar, as in the phone apps.
// Adding an event (button, or a double click into the week), its detail with
// cleaning, renaming, moving, another kind and deleting, and bringing back a
// cancelled training.
// Loaded before app.js, whose helpers (api, state, esc, render…) it uses.
"use strict";

// What the signed-in person may do in the hall (permissions.ts on the web:
// "view" | "own" | "all").
const hallRight = () => (isSignedIn() ? state.session.permissions?.hall ?? "view" : "view");
const canAddHall = () => hallRight() !== "view";
const canManageHall = () => hallRight() === "all";
const sameName = (a, b) =>
  String(a ?? "").localeCompare(String(b ?? ""), "cs", { sensitivity: "base" }) === 0;
const isTraining = (booking) => booking.id.startsWith("recurring-");
const canEditBooking = (booking) =>
  canAddHall() && (canManageHall() || (!isTraining(booking) && Boolean(booking.createdBy) && sameName(booking.createdBy, state.session.username)));

const eventKinds = [
  ["seminar", "Seminář"],
  ["soustredeni", "Soustředění"],
  ["obsazeno", "Obsazeno"],
  ["zavreno", "Zavřeno"],
];
// Both close the hall: the trainings at that time are cancelled.
const closesHall = (kind) => kind === "obsazeno" || kind === "zavreno";
const kindOf = (booking) => (booking.status === "maintenance" ? (booking.eventType === "zavreno" ? "zavreno" : "obsazeno") : booking.eventType === "soustredeni" ? "soustredeni" : "seminar");
// Type and day: not for a regular training, a lesson or the visiting
// trainer's block (that one follows the schedule).
const canMoveBooking = (booking) =>
  !isTraining(booking) && !booking.id.startsWith("rozpis-") && booking.bookingKind !== "individual-lesson";

let hallNotice = "";

function showHallNotice(message) {
  hallNotice = message;
  render();
  setTimeout(() => {
    if (hallNotice === message) {
      hallNotice = "";
      render();
    }
  }, 5000);
}

function hallChanged(message) {
  if (state.section === "admin") {
    void loadHall().catch(() => undefined);
    return adminChanged(message);
  }
  void loadHall()
    .catch((error) => (state.error = String(error?.message ?? error)))
    .then(() => showHallNotice(message));
}

// --- Adding ---

function addBookingDialog(date, start = "17:00") {
  const end = minutesToTime(Math.min(minutes(start) + 60, 24 * 60 - 15));
  const form = formDialog({
    body: `<label class="field">Název akce<input name="name" required maxlength="120" placeholder="např. Seminář LAT"></label>
      <div class="chips" data-group="kind">${eventKinds
        .map(([value, label], index) => `<button type="button" class="chip ${index === 0 ? "on" : ""}" data-value="${value}">${label}</button>`)
        .join("")}</div>
      <p class="small muted" id="busy-note" hidden style="margin-top:-6px">Pravidelné tréninky v té době odpadnou.</p>
      <div class="three">
        <label class="field">Den<input type="date" name="date" value="${esc(date)}" required></label>
        <label class="field">Od<input type="time" name="start" value="${esc(start)}" step="300" required></label>
        <label class="field">Do<input type="time" name="end" value="${esc(end)}" step="300" required></label>
      </div>
      <button type="button" class="link" id="whole-day" style="margin:-4px 0 12px"></button>
      <label class="field">Poznámka<textarea name="note" rows="2" placeholder="nepovinné"></textarea></label>
      <label class="consent"><input type="checkbox" name="cleanup"><span><b>Po akci je potřeba uklidit</b><br>Sál se ukáže jako „čeká na úklid“.</span></label>`,
    onSubmit: async (form) => {
      const data = new FormData(form);
      const value = (name) => String(data.get(name) ?? "").trim();
      if (value("start") >= value("end")) return { message: "Konec musí být později než začátek.", ok: false };
      const answer = await api("POST", "/api/booking-request", {
        bookingKind: "hall",
        cleanupRequired: data.get("cleanup") === "on",
        date: value("date"),
        end: value("end"),
        eventType: chipValue(form, "kind"),
        name: value("name"),
        note: value("note"),
        start: value("start"),
      });
      const result = outcome(answer, "Akce je přidaná.");
      if (result.ok) hallChanged(answer.body?.message ?? "Akce je přidaná.");
      return result;
    },
    submit: "Přidat akci",
    subtitle: "Obsazenost sálu",
    title: "Nová akce",
  });

  // The whole day the hall is open.
  const update = () => {
    const day = form.date.value;
    const open = day ? hoursOn(day) : null;
    const button = form.querySelector("#whole-day");
    button.hidden = !open;
    if (open) {
      button.textContent = `Celý den podle otevírací doby (${open.start}–${open.end})`;
      button.onclick = () => {
        form.start.value = open.start;
        form.end.value = open.end;
      };
    }
    form.querySelector("#busy-note").hidden = !closesHall(chipValue(form, "kind"));
  };
  form.addEventListener("chips", update);
  form.date.addEventListener("input", update);
  form.start.addEventListener("change", () => {
    if (form.end.value <= form.start.value) form.end.value = minutesToTime(Math.min(minutes(form.start.value) + 60, 24 * 60 - 15));
  });
  update();
  form.querySelector('[name="name"]').focus();
}

function minutesToTime(total) {
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

// --- Detail ---

function bookingDialog(booking) {
  const kind = bookingKind(booking);
  const today = todayKey();
  const ended = booking.date < today || (booking.date === today && booking.end <= nowTime());
  const waits = booking.cleanupRequired && !booking.cleanedAt;
  const editable = canEditBooking(booking);
  const rows = [
    booking.organizer && booking.organizer !== booking.title && !isTraining(booking) ? ["Pořádá", booking.organizer] : null,
    booking.trainer ? ["Trenér", booking.trainer] : null,
    booking.cleanupRequired ? ["Úklid", booking.cleanedAt ? "Uklizeno" : "Čeká na úklid"] : null,
    booking.note ? ["Poznámka", booking.note] : null,
    isTraining(booking) ? ["Pravidelný trénink", "Každý týden ve stejný čas"] : null,
  ].filter(Boolean);

  modal.innerHTML = `<div class="overlay"><div class="dialog" style="width:480px">
    <div class="header"><div class="grow"><h1 style="font-size:20px">${esc(booking.title)}</h1><p>${esc(kind.label)}</p></div></div>
    <div class="camp-form">
      <div class="booking-head" style="${kindStyle(kind.style)}">
        <span class="pill" style="${kindStyle(kind.style)}">${esc(kind.label)}</span>
        <div style="font-size:30px;font-weight:800;font-variant-numeric:tabular-nums">${esc(booking.start)}–${esc(booking.end)}</div>
        <div style="font-weight:600">${esc(capital(dayLong(booking.date)))}</div>
      </div>
      ${rows.length ? `<div class="card"><div class="facts">${rows.map(([label, value]) => `<span>${esc(label)}</span><b style="white-space:pre-line">${esc(value)}</b>`).join("")}</div></div>` : ""}
      <div class="error" id="form-error" hidden></div>
      <div class="actions" style="justify-content:flex-start;flex-wrap:wrap">
        ${waits && ended ? `<button type="button" class="btn" data-hx="clean" data-id="${esc(booking.id)}">Uklidil/a jsem sál</button>` : ""}
        ${editable && !isTraining(booking) ? `<button type="button" class="btn secondary" data-hx="edit" data-id="${esc(booking.id)}">Upravit</button>` : ""}
        ${editable ? `<button type="button" class="btn danger" data-hx="delete" data-id="${esc(booking.id)}">${isTraining(booking) ? "Zrušit tento trénink" : "Smazat akci"}</button>` : ""}
        <span style="flex:1"></span>
        <button type="button" class="btn secondary" data-action="close">Zavřít</button>
      </div>
    </div></div></div>`;
}

function editBookingDialog(booking) {
  const movable = canMoveBooking(booking);
  const current = kindOf(booking);
  const form = formDialog({
    body: `<label class="field">Název<input name="title" required maxlength="120" value="${esc(booking.title)}"></label>
      ${
        movable
          ? `<div class="chips" data-group="kind">${eventKinds
              .map(([value, label]) => `<button type="button" class="chip ${value === current ? "on" : ""}" data-value="${value}">${label}</button>`)
              .join("")}</div>
            <p class="small muted" id="busy-note" hidden style="margin-top:-6px">Pravidelné tréninky v té době odpadnou.</p>`
          : ""
      }
      <div class="three">
        ${movable ? `<label class="field">Den<input type="date" name="date" value="${esc(booking.date)}" required></label>` : `<span></span>`}
        <label class="field">Od<input type="time" name="start" value="${esc(booking.start)}" step="300" required></label>
        <label class="field">Do<input type="time" name="end" value="${esc(booking.end)}" step="300" required></label>
      </div>`,
    onSubmit: async (form) => {
      const data = new FormData(form);
      const value = (name) => String(data.get(name) ?? "").trim();
      const base = `/api/bookings/${encodeURIComponent(booking.id)}`;
      if (value("start") >= value("end")) return { message: "Konec musí být později než začátek.", ok: false };

      // The time first (it can clash with another event), then the rest; after
      // a failure the calendar shows what got saved.
      const steps = [];
      const date = movable ? value("date") : booking.date;
      if (value("start") !== booking.start || value("end") !== booking.end || date !== booking.date) {
        const body = { end: value("end"), start: value("start") };
        if (date !== booking.date) body.date = date;
        steps.push(["PUT", `${base}/time`, body]);
      }
      if (movable && chipValue(form, "kind") !== current) steps.push(["PUT", `${base}/kind`, { eventType: chipValue(form, "kind") }]);
      if (value("title") !== booking.title) steps.push(["PUT", `${base}/title`, { title: value("title") }]);

      for (const [index, [method, path, body]] of steps.entries()) {
        const answer = await api(method, path, body);
        if (answer.status !== 200) {
          if (index > 0) void loadHall().then(render);
          return outcome(answer);
        }
      }

      if (date !== booking.date) state.selected = date;
      hallChanged("Akce je upravená.");
      return { message: "", ok: true };
    },
    subtitle: capital(dayLong(booking.date)),
    title: "Upravit akci",
  });
  const update = () => {
    const note = form.querySelector("#busy-note");
    if (note) note.hidden = !closesHall(chipValue(form, "kind")) || booking.status === "maintenance";
  };
  form.addEventListener("chips", update);
  update();
}

function cancellationDialog(notice) {
  modal.innerHTML = `<div class="overlay"><div class="dialog" style="width:440px">
    <div class="header"><div class="grow"><h1 style="font-size:20px">${esc(notice.title)}</h1><p>Trénink zrušen</p></div></div>
    <div class="camp-form">
      <div class="booking-head" style="background:var(--subtle);color:var(--muted)">
        <span class="pill" style="background:var(--subtle);color:var(--muted);border-color:var(--line)">Zrušeno</span>
        <div style="font-size:30px;font-weight:800;text-decoration:line-through">${esc(notice.start)}–${esc(notice.end)}</div>
        <div style="font-weight:600">${esc(capital(dayLong(notice.date)))}</div>
      </div>
      <div class="error" id="form-error" hidden></div>
      <div class="actions">
        <button type="button" class="btn secondary" data-action="close">Zavřít</button>
        ${canManageHall() ? `<button type="button" class="btn" data-hx="reinstate" data-id="${esc(notice.id)}">Obnovit trénink</button>` : ""}
      </div>
    </div></div></div>`;
}

function dialogError(message) {
  const box = document.getElementById("form-error");
  if (!box) return;
  box.hidden = false;
  box.textContent = message;
}

document.addEventListener("click", async (event) => {
  const target = event.target.closest("[data-hx]");
  if (!target) return;
  const action = target.dataset.hx;
  // From the calendar, or from the list in Správa (admin.js).
  const booking = [...state.bookings, ...(admin.bookings ?? [])].find((item) => item.id === target.dataset.id);

  if (action === "add") {
    addBookingDialog(state.selected);
  } else if (action === "booking" && booking) {
    bookingDialog(booking);
  } else if (action === "cancelled") {
    const notice = (state.cancellations ?? []).find((item) => item.id === target.dataset.id);
    if (notice) cancellationDialog(notice);
  } else if (action === "edit" && booking) {
    editBookingDialog(booking);
  } else if (action === "delete" && booking) {
    const training = isTraining(booking);
    if (!confirm(training ? `Zrušit trénink ${booking.title} ${dayShort(booking.date)}?` : `Smazat ${booking.title}?`)) return;
    const answer = await api("DELETE", `/api/bookings/${encodeURIComponent(booking.id)}`);
    if (answer.status !== 200) return dialogError(answer.body?.message ?? "Smazat se nepodařilo.");
    modal.innerHTML = "";
    hallChanged(training ? "Trénink je zrušený." : "Akce je smazaná.");
  } else if (action === "clean" && booking) {
    const answer = await api("POST", `/api/bookings/${encodeURIComponent(booking.id)}/clean`);
    if (answer.status !== 200) return dialogError(answer.body?.message ?? "Nepodařilo se to.");
    modal.innerHTML = "";
    hallChanged(answer.body?.message ?? "Díky! Sál je označen jako uklizený.");
  } else if (action === "reinstate") {
    const answer = await api("POST", `/api/bookings/${encodeURIComponent(target.dataset.id)}/reinstate`);
    if (answer.status !== 200) return dialogError(answer.body?.message ?? "Obnovit se nepodařilo.");
    modal.innerHTML = "";
    hallChanged("Trénink je obnovený.");
  }
});

// A double click into the week adds an event at that time.
document.addEventListener("dblclick", (event) => {
  const column = event.target.closest(".col[data-date]");
  if (!column || event.target.closest(".ev") || !canAddHall()) return;
  const offset = event.clientY - column.getBoundingClientRect().top;
  const time = Math.round(((offset / hourHeight) * 60 + firstHour * 60) / 15) * 15;
  addBookingDialog(column.dataset.date, minutesToTime(Math.max(firstHour * 60, Math.min(time, 24 * 60 - 60))));
});
