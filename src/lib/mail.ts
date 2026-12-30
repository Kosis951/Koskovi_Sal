import { readFileSync } from "node:fs";
import path from "node:path";
import { logMail } from "@/lib/mail-log";

// E-mails through Resend (resend.com), from the club's domain. Without
// RESEND_API_KEY nothing is sent and the parts that need e-mail say so.

export function isMailOn() {
  return Boolean(process.env.RESEND_API_KEY);
}

// The web's public address, for links in the e-mails.
export function siteUrl(path: string) {
  return new URL(path, process.env.APP_URL || "https://sal.tkkoskovi.cz").toString();
}

const escape = (text: string) =>
  text.replace(/[&<>"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[character] ?? character);

// The club's wordmark (white) for the e-mails' header, attached inline so it
// shows even where pictures from the web are blocked.
let logo: string | null | undefined;

function logoBase64() {
  if (logo === undefined) {
    try {
      logo = readFileSync(path.join(process.cwd(), "public/brand/email-logo.png")).toString("base64");
    } catch {
      logo = null;
    }
  }

  return logo;
}

function refusal(status: number) {
  if (status === 400 || status === 422) {
    return "Resend mail nepřijal, nejspíš je v adrese překlep.";
  }

  if (status === 401 || status === 403) {
    return "Resend odmítl náš klíč nebo adresu odesílatele. Zkontroluj nastavení v Resendu.";
  }

  return status === 429
    ? "Resend hlásí vyčerpaný limit mailů."
    : `Resend mail nepřijal (chyba ${status}).`;
}

// An e-mail in the club's look: the header with the logo and the gradient,
// the text, a summary, a picture (QR code), one button and the footer.
// True when Resend took it.
export async function sendMail(input: {
  action?: { label: string; url: string };
  // Label and value rows (a summary).
  details?: Array<[string, string]>;
  // Small text above the subject in the header ("Přihláška na soustředění").
  eyebrow?: string;
  // A picture shown in the e-mail (and attached), e.g. a QR code.
  image?: { alt: string; base64: string; caption?: string; name: string };
  lines: string[];
  subject: string;
  to: string | string[];
}) {
  const key = process.env.RESEND_API_KEY;

  if (!key) {
    return false;
  }

  const details = input.details ?? [];
  const text = [
    ...input.lines,
    ...(details.length > 0 ? ["", ...details.map(([label, value]) => `${label}: ${value}`)] : []),
    ...(input.action ? ["", `${input.action.label}: ${input.action.url}`] : []),
    "",
    "TK Koškovi",
    "https://sal.tkkoskovi.cz",
  ].join("\n");
  const logoData = logoBase64();
  const font = "font-family:'BR Firma',Arial,Helvetica,sans-serif";
  const html = `<!doctype html>
<html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"><title>${escape(input.subject)}</title></head>
<body style="margin:0;padding:0;background:#f3f7fa">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escape(input.lines[1] ?? input.lines[0] ?? "")}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f3f7fa"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#ffffff;border:1px solid #dbe6ee;border-radius:16px;overflow:hidden;${font};color:#003758">
<tr><td style="background:#003758;background-image:linear-gradient(135deg,#003758 0%,#014d76 48%,#008fcc 100%);padding:24px 28px 22px">
${
  logoData
    ? `<img src="cid:logo" alt="TK Koškovi" width="189" height="32" style="display:block;width:189px;height:32px;border:0">`
    : `<div style="color:#ffffff;font-size:20px;font-weight:900;letter-spacing:.5px">TK KOŠKOVI</div>`
}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:16px"><tr>${[0, 1, 2, 3, 4, 5]
    .map((index) => `<td style="width:6px;height:14px;background:#afdff9;opacity:${1 - index * 0.14}"></td><td style="width:3px"></td>`)
    .join("")}</tr></table>
${input.eyebrow ? `<div style="margin-top:12px;color:#afdff9;font-size:12px;letter-spacing:1.6px;text-transform:uppercase;font-weight:bold">${escape(input.eyebrow)}</div>` : ""}
<div style="margin-top:4px;color:#ffffff;font-size:22px;font-weight:bold;line-height:1.3">${escape(input.subject)}</div>
</td></tr>
<tr><td style="padding:26px 28px 8px;font-size:15px;line-height:1.55">
${input.lines.map((line) => `<p style="margin:0 0 12px">${escape(line)}</p>`).join("\n")}
${
  details.length > 0
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;margin:14px 0 18px;background:#eef4f8;border-radius:12px">${details
        .map(
          ([label, value], index) =>
            `<tr><td style="padding:9px 12px 9px 16px;color:#4f6b7e;font-size:13px;vertical-align:top;${index ? "border-top:1px solid #dbe6ee;" : ""}">${escape(label)}</td><td style="padding:9px 16px 9px 0;font-weight:bold;font-size:14px;text-align:right;${index ? "border-top:1px solid #dbe6ee;" : ""}">${escape(value)}</td></tr>`,
        )
        .join("")}</table>`
    : ""
}
${
  input.image
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 18px;border:1px solid #8fcdef;background:#e2f3fd;border-radius:14px"><tr><td style="padding:14px"><img src="cid:obrazek" alt="${escape(input.image.alt)}" width="180" height="180" style="display:block;border:0;border-radius:8px"></td>${
        input.image.caption ? `<td style="padding:14px 18px 14px 4px;font-size:14px;line-height:1.5;color:#003758;vertical-align:middle">${escape(input.image.caption)}</td>` : ""
      }</tr></table>`
    : ""
}
${
  input.action
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 10px"><tr><td style="background:#008fcc;border-radius:999px"><a href="${escape(input.action.url)}" style="display:inline-block;padding:13px 24px;color:#ffffff;font-size:15px;font-weight:bold;text-decoration:none">${escape(input.action.label)}</a></td></tr></table>
<p style="margin:0 0 14px;font-size:12px;color:#8198a8">Když tlačítko nejde, zkopíruj si adresu: <a href="${escape(input.action.url)}" style="color:#008fcc">${escape(input.action.url)}</a></p>`
    : ""
}
</td></tr>
<tr><td style="padding:18px 28px 24px;border-top:1px solid #dbe6ee;font-size:12px;line-height:1.7;color:#8198a8">
<strong style="color:#003758">TK Koškovi</strong> · taneční klub<br>
<a href="https://sal.tkkoskovi.cz" style="color:#008fcc;text-decoration:none">sal.tkkoskovi.cz</a> ·
<a href="https://app.tkkoskovi.cz" style="color:#008fcc;text-decoration:none">Aplikace do telefonu</a> ·
<a href="https://app.tkkoskovi.cz/support" style="color:#008fcc;text-decoration:none">Podpora</a>
</td></tr>
</table>
</td></tr></table>
</body></html>`;
  const attachments = [
    ...(logoData ? [{ content: logoData, content_id: "logo", filename: "tk-koskovi.png" }] : []),
    ...(input.image ? [{ content: input.image.base64, content_id: "obrazek", filename: input.image.name }] : []),
  ];

  const logged = { recipient: Array.isArray(input.to) ? input.to.join(", ") : input.to, subject: input.subject };

  try {
    const response = await fetch("https://api.resend.com/emails", {
      body: JSON.stringify({
        from: process.env.MAIL_FROM || "TK Koškovi <aplikace@tkkoskovi.cz>",
        html,
        subject: input.subject,
        text,
        to: Array.isArray(input.to) ? input.to : [input.to],
        ...(attachments.length > 0 ? { attachments } : {}),
        ...(process.env.MAIL_REPLY_TO ? { reply_to: process.env.MAIL_REPLY_TO } : {}),
      }),
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      method: "POST",
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      console.error("Resend:", response.status, (await response.text()).slice(0, 300));
    }

    logMail(response.ok ? logged : { ...logged, reason: refusal(response.status) });

    return response.ok;
  } catch (error) {
    console.error("Resend:", error);
    logMail({ ...logged, reason: "Službu Resend se nepodařilo zastihnout, zkus to znovu." });
    return false;
  }
}
