import QRCode from "qrcode";
import { readStoredAdminUsersSync, normalizeUsername } from "@/lib/auth";
import { paymentOf } from "@/lib/camp-payment";
import { arrivalText, formatCampDay, formatCampRange, formatCzk, lessonsTotal } from "@/lib/camps";
import { getRegistrationByToken } from "@/lib/camps-db";
import { isMailOn, sendMail, siteUrl } from "@/lib/mail";
import { temporaryUntil } from "@/lib/temporary-accounts-db";

// After a registration: what was sent and how to pay, to the e-mail in the
// registration and to the account's e-mail (when it is another one).
export async function sendRegistrationMail(token: string) {
  const found = getRegistrationByToken(token);

  if (!found || !isMailOn()) {
    return;
  }

  const { camp, registration } = found;
  const account = registration.username
    ? readStoredAdminUsersSync().find((user) => !user.deleted && normalizeUsername(user.username) === normalizeUsername(registration.username ?? ""))
    : undefined;
  const to = [...new Set([registration.email, account?.email].filter((email): email is string => Boolean(email)).map((email) => email.toLowerCase()))];

  if (to.length === 0) {
    return;
  }

  const payment = await paymentOf(camp, registration);
  // The account chosen in the registration.
  const isTemporary = temporaryUntil(registration.username) !== null;
  const lessons = lessonsTotal(registration.lessons, camp.eurRate);
  const details: Array<[string, string]> = [
    ["Kdo", registration.isCouple ? `${registration.firstName} ${registration.lastName} a ${registration.partnerName}` : `${registration.firstName} ${registration.lastName}`],
    ["Soustředění", `${camp.title}, ${formatCampRange(camp)}${camp.place ? `, ${camp.place}` : ""}`],
    ["Dny", registration.days.map((date) => formatCampDay(date)).join(", ")],
    ...(arrivalText(registration) ? [["Příjezd a odjezd", arrivalText(registration)] as [string, string]] : []),
    ["Ubytování", registration.accommodation === "own" ? "vlastní" : "v ceně"],
    ...(camp.meals.length > 0 ? [["Jídlo", registration.meals.map((meal) => meal.name).join(", ") || "bez jídla"] as [string, string]] : []),
    ...registration.lessons.map((lesson) => [`Lekce · ${lesson.name}`, `${lesson.count}×`] as [string, string]),
    ...(lessons ? [["Lekce celkem (platí se na místě)", lessons] as [string, string]] : []),
    ["Cena soustředění", registration.isAmountOpen ? "doplní organizátor" : formatCzk(registration.amount)],
    ...(payment
      ? ([
          ["Číslo účtu", payment.account],
          ["Variabilní symbol", payment.variableSymbol],
          ...(payment.payBy ? [["Zaplatit do", formatCampDay(payment.payBy)]] : []),
        ] as Array<[string, string]>)
      : []),
  ];
  const qr = payment
    ? (await QRCode.toBuffer(payment.qrText, { color: { dark: "#003758", light: "#ffffff" }, errorCorrectionLevel: "M", margin: 2, width: 280 })).toString("base64")
    : undefined;

  await sendMail({
    action: { label: "Otevřít přihlášku", url: siteUrl(`/soustredeni/platba/${token}`) },
    details,
    eyebrow: "Přihláška na soustředění",
    image: qr
      ? { alt: "QR kód pro platbu", base64: qr, caption: `Naskenuj v bankovní aplikaci, platba ${formatCzk(payment?.amount ?? 0)} se vyplní sama.`, name: "qr-platba.png" }
      : undefined,
    lines: [
      `Ahoj ${registration.firstName},`,
      `děkujeme za přihlášku na ${camp.title}. Tady je, co jsi poslal/a${payment ? ", a jak zaplatit" : ""}.`,
      ...(payment
        ? [`Zaplatit můžeš QR kódem v příloze nebo převodem.${camp.payNote ? ` ${camp.payNote}` : ""}`]
        : registration.isAmountOpen
          ? ["Částku ti doplní organizátor, pak se u přihlášky objeví QR kód."]
          : []),
      ...(isTemporary
        ? [
            `Rozpis a svoje lekce uvidíš v aplikaci TK Koškovi nebo na webu. Přihlašovací jméno je ${account?.username ?? registration.username}, heslo máš z přihlášky. Po skončení soustředění se účet sám smaže.`,
          ]
        : []),
      `Přihlášku najdeš i v aplikaci v ${isTemporary ? "záložce Soustředění" : "Info → Moje přihlášky"}. Potřebuješ něco změnit? Ozvi se organizátorovi.`,
    ],
    subject: camp.title,
    to,
  });
}
