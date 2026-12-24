// TK Koškovi for Windows: camps, as in the phone apps. The camps one can
// register for, the registration itself and one's own registrations with the
// payment (QR code) and cancelling.
// Loaded before app.js, whose helpers (api, state, esc, render…) it uses.
"use strict";

let camps = [];
let myCamps = [];
// The camps where the account teaches.
let teachingCamps = [];
// The timetables that are out, for everybody, and the one shown.
let timetableCamps = [];
let shownTimetable = null;
let campError = "";

const campStyles = { lat: "Latina", stt: "Standard", ten: "10 tanců" };
const campArrivals = [["day", "Od začátku programu"], ["afternoon", "Až odpoledne"], ["evening", "Až večer"]];
const campDepartures = [["day", "Po skončení programu"], ["evening", "Už večer"], ["afternoon", "Už odpoledne"], ["morning", "Už dopoledne"]];
const campHealth = [["csts", "Mám platnou v evidenci ČSTS"], ["bring", "Doložím ji na místě"]];

const plural = (count, one, few, many) => (count === 1 ? one : count >= 2 && count <= 4 ? few : many);
const czk = (amount) => `${new Intl.NumberFormat("cs-CZ").format(amount)} Kč`;
const money = (amount, currency) => (currency === "EUR" ? `${new Intl.NumberFormat("cs-CZ").format(amount)} €` : czk(amount));
const shortDay = (key) => `${weekdayShort(key)} ${dayShort(key)}`;
const campDays = (camp) => [...(camp.days ?? [])].sort((a, b) => a.date.localeCompare(b.date));
const campRange = (camp) => {
  const days = campDays(camp);
  if (!days.length) return "";
  const from = days[0].date;
  const to = days.at(-1).date;
  return from === to ? shortDay(from) : `${shortDay(from)} – ${shortDay(to)}`;
};
const priceUnit = (camp) => `za ${camp.pricePeriod === "camp" ? "soustředění" : "den"} a ${camp.pricePer === "couple" ? "pár" : "osobu"}`;

// The registrations sent from this computer without an account.
function savedCampTokens() {
  try {
    return JSON.parse(localStorage.getItem("camps.tokens") || "[]");
  } catch {
    return [];
  }
}

function rememberCampToken(token) {
  try {
    localStorage.setItem("camps.tokens", JSON.stringify([token, ...savedCampTokens().filter((item) => item !== token)].slice(0, 8)));
  } catch {
    // Only a convenience.
  }
}

async function loadCamps() {
  campError = "";
  const answer = await api("GET", "/api/soustredeni").catch(() => null);

  if (answer?.status !== 200) {
    campError = answer?.body?.message ?? "Soustředění se nepodařilo načíst.";
    return;
  }

  camps = answer.body?.camps ?? [];
  const mine = answer.body?.mine ?? [];
  const today = todayKey();

  for (const token of savedCampTokens()) {
    if (mine.some((item) => item.token === token)) continue;
    const found = await api("GET", `/api/soustredeni/platba/${encodeURIComponent(token)}`).catch(() => null);
    const days = found?.status === 200 ? campDays(found.body.camp) : [];
    if (!days.length || days.at(-1).date < today) continue;
    mine.push({
      amount: found.body.registration.amount,
      cancelledAt: found.body.registration.cancelledAt,
      from: days[0].date,
      isAmountOpen: found.body.registration.isAmountOpen,
      paidAt: found.body.registration.paidAt,
      title: found.body.camp.title,
      to: days.at(-1).date,
      token,
    });
  }

  myCamps = mine;
  teachingCamps = answer.body?.teaching ?? [];
  timetableCamps = answer.body?.timetables ?? [];
}

// --- Prices (as camps.ts on the web) ---

function campAmount(camp, f, days) {
  const price = f.accommodation === "own" ? camp.ownPricePerDay : camp.pricePerDay;
  if (price === undefined || price === null) return null;
  const base = camp.pricePeriod === "camp" ? Math.round((price * days) / Math.max(camp.days.length, 1)) : price * days;
  const discount = (camp.meals ?? []).filter((meal) => !f.meals.has(meal.id)).reduce((sum, meal) => sum + (meal.discount ?? 0), 0);
  const total = base * (f.isCouple && camp.pricePer === "person" ? 2 : 1);
  return Math.max(total - (days > 0 ? discount * (f.isCouple ? 2 : 1) : 0), 0);
}

function lessonLimit(camp, trainer, chosen) {
  const given = (camp.days ?? [])
    .filter((day) => trainer.days.includes(day.date) && chosen.has(day.date))
    .reduce((sum, day) => sum + day.lessons, 0);
  return camp.maxLessons > 0 ? Math.min(given, camp.maxLessons) : given;
}

function lessonsTotal(camp, items) {
  const eur = items.filter((item) => item.currency === "EUR").reduce((sum, item) => sum + item.count * item.price, 0);
  const crowns = items.filter((item) => item.currency !== "EUR").reduce((sum, item) => sum + item.count * item.price, 0);
  const parts = [crowns > 0 ? czk(crowns) : "", eur > 0 ? money(eur, "EUR") : ""].filter(Boolean);
  if (!parts.length) return "";
  const text = parts.join(" + ");
  return eur > 0 && camp.eurRate ? `${text} (asi ${czk(crowns + Math.round(eur * camp.eurRate))})` : text;
}

function freePlaces(camp, days) {
  const known = days.map((day) => camp.freePlaces?.[day]).filter((value) => typeof value === "number");
  return known.length ? Math.max(Math.min(...known), 0) : null;
}

function accommodations(camp, days, people) {
  const left = freePlaces(camp, days);
  const hasPlace = left === null || left >= people;
  const canOwn = camp.ownAccommodation === "always" || (camp.ownAccommodation === "full" && !hasPlace);
  return [...(hasPlace ? ["camp"] : []), ...(canOwn ? ["own"] : [])];
}

// --- Screen ---

function myCampState(item) {
  if (item.cancelledAt) return ["Zrušená", "background:var(--subtle);color:var(--muted);border-color:var(--line)"];
  if (item.paidAt) return ["Zaplaceno", kindStyle("free")];
  if (item.isAmountOpen) return ["Částka dohodou", kindStyle("cleanup")];
  return [item.amount > 0 ? `K zaplacení ${czk(item.amount)}` : "Přihlášeno", kindStyle("cleanup")];
}

// One trainer's lessons at a camp (/soustredeni/trener/<token> on the web).
async function openTeaching(token) {
  const show = (title, subtitle, body) => {
    modal.innerHTML = `<div class="overlay"><div class="dialog" style="width:600px"><div class="header"><div class="grow"><h1 style="font-size:20px">${esc(title)}</h1><p>${esc(subtitle)}</p></div></div>
      <div style="padding:18px 22px 20px">${body}<div class="actions"><button type="button" class="btn" data-action="close">Zavřít</button></div></div></div></div>`;
  };
  show("Moje lekce", "Načítám…", "");
  const answer = await api("GET", `/api/soustredeni/trener/${encodeURIComponent(token)}`).catch(() => null);
  if (answer?.status !== 200) {
    return show("Moje lekce", "", `<div class="error">${esc(answer?.body?.message ?? "Rozpis se nepodařilo načíst.")}</div>`);
  }
  const { camp, days, trainer } = answer.body;
  const styles = { break: "color:var(--muted);font-style:italic", group: `${kindStyle("event")};font-weight:700` };
  show(
    trainer,
    camp.title,
    days.length
      ? days
          .map(
            (day) => `<div class="card-title" style="margin-top:12px">${icon("schedule")}${esc(day.dateKey ? capital(dayLong(day.dateKey)) : "")}</div>${day.rows
              .map((row) => `<div class="row" style="${styles[row.kind] ?? ""}"><time>${esc(row.start)}–${esc(row.end)}</time><span>${esc(row.text)}</span></div>`)
              .join("")}`,
          )
          .join("")
      : `<div class="empty"><strong>Rozpis zatím není hotový</strong>Až budou lekce uložené, najdeš je tady.</div>`,
  );
}

// The whole timetable (/soustredeni/<id>/rozpis on the web), with a search.
async function openTimetable(id) {
  const camp = timetableCamps.find((item) => item.id === id);
  modal.innerHTML = `<div class="overlay"><div class="dialog" style="width:760px"><div class="header"><div class="grow"><h1 style="font-size:20px">Rozpis soustředění</h1><p>${esc(camp?.title ?? "")}</p></div></div>
    <div style="padding:18px 22px 20px"><input class="search" style="width:100%" data-timetable-search placeholder="Najdi svoje jméno nebo trenéra">
    <div data-timetable>Načítám…</div><div class="actions"><button type="button" class="btn" data-action="close">Zavřít</button></div></div></div></div>`;
  const answer = await api("GET", `/api/soustredeni/${encodeURIComponent(id)}/program`).catch(() => null);
  const place = modal.querySelector("[data-timetable]");
  if (!place) return;
  if (answer?.status !== 200) {
    place.innerHTML = `<div class="error" style="margin-top:12px">${esc(answer?.body?.message ?? "Rozpis se nepodařilo načíst.")}</div>`;
    return;
  }
  shownTimetable = answer.body;
  drawTimetable();
  modal.querySelector("[data-timetable-search]").focus();
}

// As searchTimetable in camp-timetable.ts on the web.
function searchTimetable(days, query) {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (!words.length) return days;
  for (const wanted of [words, words.slice(-1), words.slice(0, 1)]) {
    const found = days
      .map((day) => ({ ...day, rows: day.rows.filter((row) => row.kind === "lesson" && wanted.every((word) => normalize(`${row.text} ${row.trainer}`).includes(word))) }))
      .filter((day) => day.rows.length);
    if (found.length) return found;
  }
  return [];
}

function drawTimetable() {
  const place = modal.querySelector("[data-timetable]");
  if (!place || !shownTimetable) return;
  const days = searchTimetable(shownTimetable.days, modal.querySelector("[data-timetable-search]").value);
  const styles = { break: "color:var(--muted);font-style:italic", group: `${kindStyle("event")};font-weight:700` };
  place.innerHTML = days.length
    ? days
        .map(
          (day) => `<div class="card-title" style="margin-top:14px">${icon("schedule")}${esc(capital(dayLong(day.dateKey)))}</div>${day.rows
            .map((row) => `<div class="row" style="${styles[row.kind] ?? ""}"><time>${esc(row.start)}–${esc(row.end)}</time><span style="flex:1">${esc(row.text)}</span><span class="small muted">${esc(row.trainer)}</span></div>`)
            .join("")}`,
        )
        .join("")
    : `<div class="empty">Nikoho takového v rozpisu není. Zkus jen příjmení.</div>`;
}

document.addEventListener("input", (event) => {
  if (event.target.dataset?.timetableSearch !== undefined) drawTimetable();
});

function viewCamps() {
  const timetables = timetableCamps.length
    ? `<div class="card" style="margin-bottom:16px"><div class="card-title">${icon("schedule")}Rozpis soustředění</div>
        ${timetableCamps
          .map(
            (item) => `<button class="list-row" data-cx="timetable" data-id="${esc(item.id)}">
              <span style="flex:1"><b>${esc(item.title)}</b><br><span class="small muted">${esc(item.from === item.to ? shortDay(item.from) : `${shortDay(item.from)} – ${shortDay(item.to)}`)}</span></span>
              <span class="small muted">Najdi svoje lekce</span>${icon("right").replace("<svg", '<svg style="width:14px;height:14px;opacity:.6"')}</button>`,
          )
          .join("")}</div>`
    : "";
  const teaching = teachingCamps.length
    ? `<div class="card" style="margin-bottom:16px"><div class="card-title">${icon("schedule")}Učím na soustředění</div>
        ${teachingCamps
          .map(
            (item) => `<button class="list-row" data-cx="teaching" data-token="${esc(item.token)}">
              <span style="flex:1"><b>${esc(item.title)}</b><br><span class="small muted">${esc(item.from === item.to ? shortDay(item.from) : `${shortDay(item.from)} – ${shortDay(item.to)}`)}</span></span>
              <span class="small muted">Koho a kdy učím</span>${icon("right").replace("<svg", '<svg style="width:14px;height:14px;opacity:.6"')}</button>`,
          )
          .join("")}</div>`
    : "";
  const mine = myCamps.length
    ? `<div class="card" style="margin-bottom:16px"><div class="card-title">${icon("account")}Moje přihlášky</div>
        ${myCamps
          .map((item) => {
            const [label, style] = myCampState(item);
            return `<button class="list-row" data-cx="payment" data-token="${esc(item.token)}">
              <span style="flex:1"><b>${esc(item.title)}</b><br><span class="small muted">${esc(item.from === item.to ? shortDay(item.from) : `${shortDay(item.from)} – ${shortDay(item.to)}`)}</span></span>
              <span class="pill" style="${style}">${esc(label)}</span>${icon("right").replace("<svg", '<svg style="width:14px;height:14px;opacity:.6"')}</button>`;
          })
          .join("")}</div>`
    : "";

  const list = camps.length
    ? `<div class="cols">${camps
        .map((camp) => {
          const days = campDays(camp);
          const left = freePlaces(camp, days.map((day) => day.date));
          const lines = [
            camp.place ? ["Místo", camp.place] : null,
            ["Tance", campStyles[camp.style] ?? ""],
            camp.trainers?.length ? ["Trenéři", camp.trainers.map((trainer) => trainer.name).join(", ")] : null,
            camp.pricePerDay !== undefined ? ["Cena", `${czk(camp.pricePerDay)} ${priceUnit(camp)}`] : null,
            camp.deadline ? ["Přihlášky do", shortDay(camp.deadline)] : null,
            camp.places > 0 && left !== null ? ["Ubytování", left > 0 ? `${left} ${plural(left, "volné místo", "volná místa", "volných míst")}` : "obsazené"] : null,
          ].filter(Boolean);

          return `<div class="card">
            <div class="card-title" style="margin-bottom:2px">${icon("camps")}${esc(camp.title)}</div>
            <div class="small muted" style="margin-bottom:10px">${esc(campRange(camp))}</div>
            ${camp.notice ? `<div class="warn">${esc(camp.notice)}</div>` : ""}
            ${camp.description ? `<div class="note clamp">${esc(camp.description)}</div>` : ""}
            <div class="facts">${lines.map(([label, value]) => `<span>${esc(label)}</span><b>${esc(value)}</b>`).join("")}</div>
            <div class="actions" style="justify-content:flex-start;margin-top:14px"><button class="btn" data-cx="register" data-id="${esc(camp.id)}">Přihlásit se</button></div>
          </div>`;
        })
        .join("")}</div>`
    : `<div class="empty"><strong>Teď není otevřené žádné soustředění</strong>Jakmile se spustí přihlášky, objeví se tady.</div>`;

  return `${header("Soustředění", "Přihlášky na soustředění klubu")}
    <div class="body">${errorBox()}${campError ? `<div class="error">${esc(campError)}</div>` : ""}${timetables}${teaching}${mine}${list}</div>`;
}

// --- Registration ---

let campForm = null;

async function openCampRegistration(id) {
  const camp = camps.find((item) => item.id === id);
  if (!camp) return;

  campForm = {
    arrival: "day",
    camp,
    chosen: new Set(camp.days.map((day) => day.date)),
    club: "",
    consent: false,
    departure: "day",
    diet: "",
    email: "",
    error: "",
    firstName: "",
    health: "",
    isCouple: false,
    lastName: "",
    lessons: {},
    meals: new Set((camp.meals ?? []).map((meal) => meal.id)),
    note: "",
    partnerName: "",
    phone: "",
    sending: false,
    wanted: "camp",
  };
  renderCampForm();

  // The places left now, and the person from the account.
  const [fresh, profile] = await Promise.all([
    api("GET", `/api/soustredeni/${encodeURIComponent(id)}`).catch(() => null),
    isSignedIn() ? api("GET", "/api/account/profile").catch(() => null) : null,
  ]);
  // Closed meanwhile.
  if (!campForm || campForm.camp.id !== id || !document.getElementById("camp-form")) return;
  if (fresh?.status === 200) campForm.camp = { ...fresh.body.camp, freePlaces: fresh.body.freePlaces };
  const person = profile?.status === 200 ? profile.body?.profile ?? {} : {};
  for (const key of ["firstName", "lastName", "email", "partnerName"]) {
    if (!campForm[key] && person[key]) campForm[key] = person[key];
  }
  if (!campForm.club && state.session?.clubMember) campForm.club = "TK Koškovi";
  renderCampForm();
}

function campFormDerived(f) {
  const camp = f.camp;
  const days = campDays(camp).map((day) => day.date).filter((day) => f.chosen.has(day));
  const people = f.isCouple ? 2 : 1;
  const choices = accommodations(camp, days, people);
  const accommodation = choices.includes(f.wanted) ? f.wanted : choices[0] ?? null;
  const left = freePlaces(camp, days);
  const count = (trainer) => Math.min(f.lessons[trainer.id] ?? 0, lessonLimit(camp, trainer, f.chosen));
  const ready =
    days.length > 0 &&
    accommodation !== null &&
    f.consent &&
    (!camp.asksHealth || f.health) &&
    (!camp.phoneRequired || f.phone.replace(/\D/g, "").length >= 9) &&
    f.firstName.trim() &&
    f.lastName.trim() &&
    f.email.includes("@") &&
    (!f.isCouple || f.partnerName.trim());

  return {
    accommodation,
    amount: campAmount(camp, { ...f, accommodation: accommodation ?? "camp" }, days.length),
    choices,
    count,
    days,
    isFull: days.length > 0 && left !== null && left < people,
    left,
    people,
    ready: Boolean(ready),
  };
}

const checkChip = (on, title, detail, attributes, warning = "") =>
  `<button type="button" class="check ${on ? "on" : ""}" ${attributes}>
    <span class="tick">${on ? "✓" : ""}</span>
    <span><b>${esc(title)}</b>${detail ? `<small>${esc(detail)}</small>` : ""}${warning ? `<small class="bad">${esc(warning)}</small>` : ""}</span></button>`;

function renderCampForm() {
  const f = campForm;
  if (!f) return;
  const camp = f.camp;
  const d = campFormDerived(f);
  const isOwn = d.accommodation === "own";
  const scroll = modal.querySelector(".dialog")?.scrollTop ?? 0;
  const price = isOwn ? camp.ownPricePerDay : camp.pricePerDay;
  const sections = camp.sections ?? [];
  const lessonsText = lessonsTotal(camp, (camp.trainers ?? []).map((trainer) => ({ count: d.count(trainer), currency: trainer.currency, price: trainer.price })));
  const fees = camp.cancelFees ?? [];
  const feeText = (fee) =>
    `${fee.daysBefore === 0 ? "v den začátku" : fee.daysBefore === 1 ? "den předem a později" : `${fee.daysBefore} ${plural(fee.daysBefore, "den", "dny", "dní")} předem a později`} ${fee.percent} %`;
  const canOwn = camp.ownAccommodation !== "never";
  const ownText =
    camp.ownPricePerDay === undefined || camp.ownPricePerDay === null
      ? "Na soustředění můžeš přijet s vlastním ubytováním – upravenou částku bez ubytování s tebou domluvíme."
      : `Na soustředění můžeš přijet s vlastním ubytováním, cena bez ubytování je ${czk(camp.ownPricePerDay)} ${priceUnit(camp)}.`;
  const select = (name, options, value) =>
    `<select name="${name}">${options.map(([key, label]) => `<option value="${key}" ${key === value ? "selected" : ""}>${esc(label)}</option>`).join("")}</select>`;
  const input = (name, label, attributes = "") =>
    `<label class="field">${esc(label)}<input name="${name}" value="${esc(f[name])}" ${attributes}></label>`;

  const info = [
    camp.place ? ["Místo", camp.place] : null,
    ["Tance", campStyles[camp.style] ?? ""],
    camp.arrivalInfo ? ["Příjezd", camp.arrivalInfo] : null,
    camp.departureInfo ? ["Odjezd", camp.departureInfo] : null,
    camp.trainers?.length ? ["Trenéři", camp.trainers.map((trainer) => trainer.name).join(", ")] : null,
    camp.deadline ? ["Přihlášky do", shortDay(camp.deadline)] : null,
  ].filter(Boolean);

  const body = `
    ${camp.notice ? `<div class="warn">${esc(camp.notice)}</div>` : ""}
    <div class="card">
      ${camp.description ? `<div class="note" style="margin:0 0 10px">${esc(camp.description)}</div>` : ""}
      <div class="facts">${info.map(([label, value]) => `<span>${esc(label)}</span><b>${esc(value)}</b>`).join("")}</div>
      ${sections.map((section) => `<details class="section"><summary>${esc(section.title)}</summary><div class="note">${esc(section.text)}</div></details>`).join("")}
    </div>
    ${
      camp.isExternal
        ? `<div class="notice">${
            isSignedIn()
              ? "Ceny jsou pro tanečníky mimo TK Koškovi. Jsi člen a nemáš slevu? Ozvi se správci, ať tvůj účet označí."
              : "Ceny jsou pro tanečníky mimo TK Koškovi. Členové klubu mají slevu, přihlas se v Účtu."
          }</div>`
        : ""
    }
    ${
      d.isFull
        ? `<div class="error"><b>${
            (d.left ?? 0) > 0
              ? `Ubytování: zbývá už jen ${d.left} ${plural(d.left, "místo", "místa", "míst")}, pro pár nestačí.`
              : "Ubytování na tyhle dny je obsazené."
          }</b><br>${canOwn ? esc(ownText) : "Zkus vybrat jiné dny, nebo se ozvi organizátorovi, kdyby se nějaké místo uvolnilo."}</div>`
        : ""
    }
    <div class="card">
      <div class="card-head"><b>Které dny přijedeš</b><span>${esc(price === undefined || price === null ? "cena bez ubytování dohodou" : `${czk(price)} ${priceUnit(camp)}`)}</span></div>
      <div class="checks">${campDays(camp)
        .map((day) => {
          const free = camp.freePlaces?.[day.date];
          const program = [
            day.seminars > 0 ? `${day.seminars} ${plural(day.seminars, "seminář", "semináře", "seminářů")}` : "",
            day.lessons > 0 ? `${day.lessons} ${plural(day.lessons, "lekce", "lekce", "lekcí")}` : "",
          ]
            .filter(Boolean)
            .join(" a ");
          const detail = [
            [program, day.note ?? ""].filter(Boolean).join(" · "),
            typeof free === "number" && free > 0 ? `ubytování: ${free} ${plural(free, "volné místo", "volná místa", "volných míst")}` : "",
          ]
            .filter(Boolean)
            .join(" · ");
          return checkChip(f.chosen.has(day.date), shortDay(day.date), detail, `data-cf="day" data-id="${day.date}"`, typeof free === "number" && free <= 0 ? "ubytování je obsazené" : "");
        })
        .join("")}</div>
      ${
        camp.wholeOnly
          ? `<p class="small muted">Soustředění jde jen celé.</p>`
          : camp.pricePeriod === "camp" && d.days.length && d.days.length < camp.days.length
            ? `<p class="small muted">Cena je poměrná podle počtu dní (${d.days.length} z ${camp.days.length}).</p>`
            : ""
      }
      ${
        d.days.length
          ? `<div class="two" style="margin-top:10px">
              <label class="field">Příjezd ${esc(shortDay(d.days[0]))}${select("arrival", campArrivals, f.arrival)}</label>
              <label class="field">Odjezd ${esc(shortDay(d.days.at(-1)))}${select("departure", campDepartures, f.departure)}</label>
            </div>`
          : ""
      }
    </div>
    ${
      d.choices.length > 1
        ? `<div class="card"><div class="card-head"><b>Ubytování</b></div>
            <div class="chips">${d.choices
              .map((choice) => `<button type="button" class="chip ${choice === d.accommodation ? "on" : ""}" data-cf="accommodation" data-id="${choice}">${choice === "own" ? "Vlastní" : "S ubytováním"}</button>`)
              .join("")}</div>
            <p class="small muted" style="margin:0">${
              !isOwn
                ? "Ubytování je v ceně."
                : camp.ownPricePerDay !== undefined && camp.ownPricePerDay !== null
                  ? `Bez ubytování je to ${czk(camp.ownPricePerDay)} ${priceUnit(camp)}.`
                  : "Částku bez ubytování s tebou domluví organizátor."
            }</p></div>`
        : ""
    }
    ${
      camp.meals?.length
        ? `<div class="card"><div class="card-head"><b>Jídlo a další</b><span>v ceně</span></div>
            <p class="small muted" style="margin-top:0">${
              camp.meals.some((meal) => meal.discount)
                ? "Odškrtni, co nechceš, cena se o to sníží (částka je za osobu)."
                : "Odškrtni, co nechceš, ať víme, kolik toho objednat."
            }</p>
            <div class="checks grid2">${camp.meals
              .map((meal) => checkChip(f.meals.has(meal.id), meal.name, meal.discount ? czk(meal.discount) : "", `data-cf="meal" data-id="${esc(meal.id)}"`))
              .join("")}</div></div>`
        : ""
    }
    ${
      camp.trainers?.length
        ? `<div class="card"><div class="card-head"><b>Lekce s trenéry</b><span>platí se na místě</span></div>
            <p class="small muted" style="margin-top:0">Kolik lekcí bys u koho chtěl/a${
              camp.maxLessons > 0 ? `, nejvýš ${camp.maxLessons} u jednoho trenéra` : ""
            }. Je to předběžné, organizátor je potvrdí podle počtu přihlášek.</p>
            ${camp.trainers
              .map((trainer) => {
                const most = lessonLimit(camp, trainer, f.chosen);
                return `<div class="trainer-row"><div style="flex:1"><b>${esc(trainer.name)}</b>
                    <div class="small muted">${esc(money(trainer.price, trainer.currency))} za lekci · učí ${esc([...trainer.days].sort().map(shortDay).join(", "))}</div></div>
                  ${
                    most > 0
                      ? `<div class="stepper"><button type="button" data-cf="lesson" data-id="${esc(trainer.id)}" data-step="-1" ${d.count(trainer) <= 0 ? "disabled" : ""}>−</button>
                          <b>${d.count(trainer)}</b>
                          <button type="button" data-cf="lesson" data-id="${esc(trainer.id)}" data-step="1" ${d.count(trainer) >= most ? "disabled" : ""}>+</button></div>`
                      : `<span class="small muted">Ve vybraných dnech neučí.</span>`
                  }</div>`;
              })
              .join("")}</div>`
        : ""
    }
    <div class="card">
      <div class="card-head"><b>Kdo se hlásí</b></div>
      <div class="chips"><button type="button" class="chip ${f.isCouple ? "" : "on"}" data-cf="couple" data-id="one">Jednotlivec</button><button type="button" class="chip ${f.isCouple ? "on" : ""}" data-cf="couple" data-id="couple">Pár</button></div>
      <div class="two">${input("firstName", "Jméno", 'autocomplete="given-name" maxlength="60"')}${input("lastName", "Příjmení", 'autocomplete="family-name" maxlength="60"')}</div>
      ${f.isCouple ? input("partnerName", "Partner/ka (jméno a příjmení)", 'maxlength="120"') : ""}
      <div class="two">${input("email", "E-mail", 'type="email" autocomplete="email" maxlength="120"')}${input("phone", camp.phoneRequired ? "Telefon" : "Telefon (nepovinné)", 'type="tel" autocomplete="tel" maxlength="30"')}</div>
      <div class="two">${input("club", "Klub (nepovinné)", 'maxlength="80"')}${camp.meals?.length ? input("diet", "Alergie a dieta (nepovinné)", 'maxlength="200" placeholder="např. bez lepku"') : ""}</div>
      ${
        camp.asksHealth
          ? `<div class="small muted" style="font-weight:600;margin-bottom:6px">Zdravotní způsobilost${f.isCouple ? " (oba)" : ""}</div>
            <div class="checks grid2" style="margin-bottom:12px">${campHealth.map(([key, label]) => checkChip(f.health === key, label, "", `data-cf="health" data-id="${key}"`)).join("")}</div>`
          : ""
      }
      <label class="field">Poznámka (nepovinné)<textarea name="note" rows="2" maxlength="1000" placeholder="např. s kým chceš na pokoj">${esc(f.note)}</textarea></label>
    </div>
    <div class="card">
      <div class="card-head"><b>Souhrn</b></div>
      <div class="facts">
        <span>Soustředění, ${d.days.length} ${plural(d.days.length, "den", "dny", "dní")}${f.isCouple && camp.pricePer === "person" ? " × 2 osoby" : ""}</span><b>${esc(d.amount === null ? "dohodou" : czk(d.amount))}</b>
        ${camp.places > 0 || isOwn ? `<span>Ubytování</span><b>${isOwn ? "vlastní" : d.accommodation === null ? "obsazené" : "v ceně"}</b>` : ""}
        ${lessonsText ? `<span>Lekce (na místě)</span><b>${esc(lessonsText)}</b>` : ""}
      </div>
      <div class="total"><span>${d.amount === null ? "Cena" : "Zaplatíš teď"}</span><b>${esc(d.amount === null ? "dohodou" : czk(d.amount))}</b></div>
      <p class="small muted">${
        d.amount === null
          ? "Částku bez ubytování s tebou domluví organizátor. QR kód k platbě pak najdeš u své přihlášky."
          : "Po odeslání uvidíš QR kód k platbě."
      } Lekce se doplácejí na místě.</p>
      ${fees.length ? `<p class="small muted">Storno: ${esc(fees.map(feeText).join(", "))} z ceny. Přihlášku můžeš zrušit v Moje přihlášky.</p>` : ""}
      <label class="consent"><input type="checkbox" name="consent" ${f.consent ? "checked" : ""}>
        <span>Souhlasím${sections.length || fees.length ? " s podmínkami soustředění a s tím" : ""}, aby klub použil tyhle údaje k pořádání soustředění.</span></label>
    </div>
    ${f.error ? `<div class="error">${esc(f.error)}</div>` : ""}`;

  modal.innerHTML = `<div class="overlay"><div class="dialog" style="width:680px">
    <div class="header"><div class="grow"><h1 style="font-size:20px">${esc(camp.title)}</h1><p>${esc(campRange(camp))}</p></div></div>
    <form id="camp-form" class="camp-form">${body}
      <div class="actions sticky"><button type="button" class="btn secondary" data-action="close">Zrušit</button>
        <button class="btn" type="submit" ${d.ready && !f.sending ? "" : "disabled"}>${
          f.sending ? "Odesílám…" : d.accommodation === null ? "Obsazeno" : isOwn ? "Odeslat (vlastní ubytování)" : "Odeslat přihlášku"
        }</button></div>
    </form></div></div>`;

  const dialog = modal.querySelector(".dialog");
  dialog.scrollTop = scroll;
  const form = document.getElementById("camp-form");

  // Typing only keeps the values (no redraw, the cursor stays).
  form.addEventListener("input", (event) => {
    const field = event.target;
    if (field.name && field.type !== "checkbox" && field.tagName !== "SELECT") {
      f[field.name] = field.value;
      form.querySelector('button[type="submit"]').disabled = !campFormDerived(f).ready || f.sending;
    }
  });
  form.addEventListener("change", (event) => {
    const field = event.target;
    if (field.name === "consent") f.consent = field.checked;
    else if (field.tagName === "SELECT") f[field.name] = field.value;
    else return;
    renderCampForm();
  });
  form.addEventListener("click", (event) => {
    const button = event.target.closest("[data-cf]");
    if (!button) return;
    const { cf, id } = button.dataset;
    if (cf === "day" && !camp.wholeOnly) {
      if (!f.chosen.delete(id)) f.chosen.add(id);
    } else if (cf === "meal") {
      if (!f.meals.delete(id)) f.meals.add(id);
    } else if (cf === "accommodation") {
      f.wanted = id;
    } else if (cf === "couple") {
      f.isCouple = id === "couple";
    } else if (cf === "health") {
      f.health = id;
    } else if (cf === "lesson") {
      const trainer = camp.trainers.find((item) => item.id === id);
      f.lessons[id] = Math.max(0, Math.min(d.count(trainer) + Number(button.dataset.step), lessonLimit(camp, trainer, f.chosen)));
    }
    renderCampForm();
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void sendCampForm();
  });
}

async function sendCampForm() {
  const f = campForm;
  const d = campFormDerived(f);
  if (!d.ready || f.sending) return;
  f.sending = true;
  f.error = "";
  renderCampForm();

  const answer = await api("POST", `/api/soustredeni/${encodeURIComponent(f.camp.id)}/prihlasky`, {
    accommodation: d.accommodation ?? "camp",
    arrival: f.arrival,
    club: f.club,
    consent: f.consent,
    days: d.days,
    departure: f.departure,
    diet: f.diet,
    email: f.email.trim(),
    firstName: f.firstName,
    health: f.health,
    isCouple: f.isCouple,
    lastName: f.lastName,
    lessons: Object.fromEntries((f.camp.trainers ?? []).map((trainer) => [trainer.id, d.count(trainer)])),
    meals: (f.camp.meals ?? []).map((meal) => meal.id).filter((id) => f.meals.has(id)),
    note: f.note,
    partnerName: f.partnerName,
    phone: f.phone,
  }).catch((error) => ({ body: { message: String(error) }, status: 0 }));

  f.sending = false;

  if (answer.status === 200 && answer.body?.token) {
    // A signed-in person finds it under their account.
    if (!isSignedIn()) rememberCampToken(answer.body.token);
    campForm = null;
    await loadCamps();
    render();
    void openCampPayment(answer.body.token);
    return;
  }

  f.error = answer.body?.message ?? "Přihlášku se nepodařilo odeslat.";
  const fresh = await api("GET", `/api/soustredeni/${encodeURIComponent(f.camp.id)}`).catch(() => null);
  if (fresh?.status === 200) f.camp = { ...fresh.body.camp, freePlaces: fresh.body.freePlaces };
  if (campForm === f && document.getElementById("camp-form")) renderCampForm();
}

// --- One's own registration ---

async function openCampPayment(token, message = "") {
  campForm = null;
  modal.innerHTML = `<div class="overlay"><div class="dialog" style="width:600px"><div class="header"><div class="grow"><h1 style="font-size:20px">Přihláška</h1><p>Načítám…</p></div></div></div></div>`;
  const answer = await api("GET", `/api/soustredeni/platba/${encodeURIComponent(token)}`).catch(() => null);

  if (answer?.status !== 200) {
    modal.innerHTML = `<div class="overlay"><div class="dialog" style="width:600px"><div class="header"><div class="grow"><h1 style="font-size:20px">Přihláška</h1></div></div>
      <div style="padding:18px 22px 20px"><div class="error">${esc(answer?.body?.message ?? "Přihlášku se nepodařilo načíst.")}</div>
      <div class="actions"><button type="button" class="btn" data-action="close">Zavřít</button></div></div></div></div>`;
    return;
  }

  const { camp, cancellation, lessonPlan, payment, registration } = answer.body;
  const fee = registration.cancelFee ?? 0;
  const cancelled = (() => {
    if (fee > 0) {
      const start = `Přihláška je zrušená, storno ${registration.cancelPercent ?? 0} % je ${czk(fee)}.`;
      return registration.paidAt ? `${start} Organizátor ti vrátí ${czk(registration.amount - fee)}.` : start;
    }
    if (registration.paidAt) return `Přihláška je zrušená, organizátor ti vrátí ${czk(registration.amount)}.`;
    if (registration.isAmountOpen && registration.cancelPercent > 0) {
      return `Přihláška je zrušená, storno je ${registration.cancelPercent} %. Částku s tebou domluví organizátor.`;
    }
    return "Přihláška je zrušená, nic neplatíš.";
  })();
  const copy = (label, value, copied = value) =>
    `<button type="button" class="copy-row" data-cx="copy" data-value="${esc(copied)}"><span>${esc(label)}</span><b>${esc(value)}</b><small>Kopírovat</small></button>`;
  const paymentCard = (title) =>
    payment
      ? `<div class="card pay"><div class="card-head"><b>${esc(title)}</b><span>${esc(czk(payment.amount))}</span></div>
          <div class="pay-grid">
            <img class="qr" alt="QR kód k platbě" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(payment.qrSvg)}">
            <div>
              ${copy("Částka", czk(payment.amount), String(payment.amount))}
              ${copy("Číslo účtu", payment.account)}
              ${copy("Variabilní symbol", payment.variableSymbol)}
              ${payment.message ? copy("Zpráva", payment.message) : ""}
              ${payment.payBy ? `<div class="copy-row"><span>Zaplať do</span><b>${esc(shortDay(payment.payBy))}</b></div>` : ""}
            </div>
          </div>
          <p class="small muted">Naskenuj QR kód v bankovní aplikaci v telefonu, nebo zadej platbu ručně.</p>
          ${payment.payNote ? `<p class="small muted">${esc(payment.payNote)}</p>` : ""}</div>`
      : "";

  const status = registration.cancelledAt
    ? `<div class="warn">${esc(cancelled)}</div>${paymentCard("Zaplať storno QR kódem")}`
    : registration.paidAt
      ? `<div class="notice">Platbu máme, děkujeme. Těšíme se na tebe!</div>`
      : payment
        ? paymentCard("Zaplať QR kódem")
        : registration.isAmountOpen
          ? `<div class="warn">Přijedeš s vlastním ubytováním. Částku s tebou domluví organizátor, QR kód k platbě se pak objeví tady.</div>`
          : `<div class="notice">Za soustředění se předem nic neplatí.</div>`;

  const arrival = [
    registration.arrival && registration.arrival !== "day" ? `příjezd: ${(campArrivals.find(([key]) => key === registration.arrival)?.[1] ?? "").toLocaleLowerCase("cs")}` : "",
    registration.departure && registration.departure !== "day" ? `odjezd: ${(campDepartures.find(([key]) => key === registration.departure)?.[1] ?? "").toLocaleLowerCase("cs")}` : "",
  ]
    .filter(Boolean)
    .join(", ");
  const name = registration.isCouple
    ? `${registration.firstName} ${registration.lastName} a ${registration.partnerName}`
    : `${registration.firstName} ${registration.lastName}`;
  const total = lessonsTotal(camp, registration.lessons ?? []);
  const cancelText = !cancellation
    ? ""
    : cancellation.fee > 0
      ? `Storno je dnes ${cancellation.percent} %, tedy ${czk(cancellation.fee)}.`
      : cancellation.percent > 0 && registration.isAmountOpen
        ? `Storno je dnes ${cancellation.percent} %, částku domluvíš s organizátorem.`
        : "Dnes je zrušení zdarma.";

  modal.innerHTML = `<div class="overlay"><div class="dialog" style="width:640px">
    <div class="header"><div class="grow"><h1 style="font-size:20px">${registration.cancelledAt ? "Přihláška je zrušená" : "Přihláška je odeslaná"}</h1>
      <p>${esc(camp.title)} · ${esc(campRange(camp))}</p></div></div>
    <div class="camp-form">
      ${message ? `<div class="error">${esc(message)}</div>` : ""}
      ${status}
      ${
        lessonPlan?.length
          ? `<div class="card"><div class="card-head"><b>Tvoje lekce</b></div><div class="facts">${lessonPlan
              .map((lesson) => `<span>${esc(shortDay(lesson.date))} · ${esc(lesson.start)}–${esc(lesson.end)}</span><b>${esc(lesson.trainer)}</b>`)
              .join("")}</div><p class="small muted">Časy se můžou ještě změnit, před soustředěním se sem podívej znovu.</p></div>`
          : ""
      }
      <div class="card"><div class="card-head"><b>Tvoje přihláška</b></div>
        <div class="facts">
          <span>Kdo</span><b>${esc(name)}</b>
          <span>Dny</span><b>${esc(registration.days.map(shortDay).join(", "))}</b>
          ${arrival ? `<span>Příjezd a odjezd</span><b>${esc(arrival)}</b>` : ""}
          ${camp.places > 0 || registration.accommodation === "own" ? `<span>Ubytování</span><b>${registration.accommodation === "own" ? "vlastní" : "v ceně"}</b>` : ""}
          ${camp.meals?.length ? `<span>Jídlo</span><b>${esc(registration.meals.length ? registration.meals.map((meal) => meal.name).join(", ") : "bez jídla")}</b>` : ""}
          ${(registration.lessons ?? []).map((lesson) => `<span>Lekce · ${esc(lesson.name)}</span><b>${lesson.count} × ${esc(money(lesson.price, lesson.currency))}</b>`).join("")}
          ${total ? `<span>Lekce celkem (na místě)</span><b>${esc(total)}</b>` : ""}
        </div>
        <p class="small muted">Potřebuješ něco změnit? Ozvi se organizátorovi.</p>
      </div>
      <div class="actions" style="justify-content:space-between">
        ${cancellation ? `<button type="button" class="btn danger" data-cx="cancel" data-token="${esc(token)}" data-fee="${cancellation.fee}" data-text="${esc(cancelText)}">Zrušit přihlášku</button>` : "<span></span>"}
        <button type="button" class="btn" data-action="close">Zavřít</button>
      </div>
    </div></div></div>`;
}

document.addEventListener("click", async (event) => {
  const target = event.target.closest("[data-cx]");
  if (!target) return;
  const action = target.dataset.cx;

  if (action === "register") {
    await openCampRegistration(target.dataset.id);
  } else if (action === "payment") {
    await openCampPayment(target.dataset.token);
  } else if (action === "timetable") {
    await openTimetable(target.dataset.id);
  } else if (action === "teaching") {
    await openTeaching(target.dataset.token);
  } else if (action === "copy") {
    try {
      await navigator.clipboard.writeText(target.dataset.value);
      target.querySelector("small").textContent = "Zkopírováno";
    } catch {
      target.querySelector("small").textContent = "Nejde zkopírovat";
    }
  } else if (action === "cancel") {
    if (!confirm(`Zrušit přihlášku? ${target.dataset.text} Obnovit ji pak může jen organizátor.`)) return;
    const answer = await api("POST", `/api/soustredeni/platba/${encodeURIComponent(target.dataset.token)}/zrusit`, {
      fee: Number(target.dataset.fee),
    }).catch(() => null);
    await openCampPayment(target.dataset.token, answer?.status === 200 ? "" : answer?.body?.message ?? "Přihlášku se nepodařilo zrušit.");
    await loadCamps();
    render();
  }
});
