import { personalIcs } from "@/lib/personal-calendar";

export const dynamic = "force-dynamic";

type Context = {
  params: Promise<{ token: string }>;
};

// The account's calendar to subscribe to (the secret link is in the calendar
// and in Účet).
export async function GET(_request: Request, context: Context) {
  const token = (await context.params).token.replace(/\.ics$/, "");
  const ics = /^[\w-]{10,64}$/.test(token) ? personalIcs(token) : null;

  if (!ics) {
    return new Response("Kalendář nenalezen.", { status: 404 });
  }

  return new Response(ics, {
    headers: {
      "Cache-Control": "no-store",
      "Content-Disposition": 'inline; filename="tk-koskovi.ics"',
      "Content-Type": "text/calendar; charset=utf-8",
    },
  });
}
