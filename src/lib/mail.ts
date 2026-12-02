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

// A plain e-mail with one button; true when Resend took it.
export async function sendMail(input: { action?: { label: string; url: string }; lines: string[]; subject: string; to: string }) {
  const key = process.env.RESEND_API_KEY;

  if (!key) {
    return false;
  }

  const text = [...input.lines, ...(input.action ? ["", `${input.action.label}: ${input.action.url}`] : []), "", "TK Koškovi"].join("\n");
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#003758;max-width:520px">
${input.lines.map((line) => `<p style="margin:0 0 12px">${escape(line)}</p>`).join("\n")}
${
  input.action
    ? `<p style="margin:20px 0"><a href="${escape(input.action.url)}" style="background:#008fcc;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:bold">${escape(input.action.label)}</a></p>
<p style="margin:0 0 12px;font-size:13px;color:#4f6b7e">Když tlačítko nejde, zkopíruj si adresu: ${escape(input.action.url)}</p>`
    : ""
}
<p style="margin:20px 0 0;color:#4f6b7e">TK Koškovi</p></div>`;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      body: JSON.stringify({
        from: process.env.MAIL_FROM || "TK Koškovi <aplikace@tkkoskovi.cz>",
        html,
        subject: input.subject,
        text,
        to: [input.to],
        ...(process.env.MAIL_REPLY_TO ? { reply_to: process.env.MAIL_REPLY_TO } : {}),
      }),
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      method: "POST",
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      console.error("Resend:", response.status, (await response.text()).slice(0, 300));
    }

    return response.ok;
  } catch (error) {
    console.error("Resend:", error);
    return false;
  }
}
