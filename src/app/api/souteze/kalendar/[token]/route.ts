import { getCalendarIcs } from "@/lib/csts";

export const dynamic = "force-dynamic";

type Context = {
  params: Promise<{ token: string }>;
};

// The account's competitions as a calendar to subscribe to (the secret link
// is in Info → Soutěže).
export async function GET(_request: Request, context: Context) {
  const { token } = await context.params;
  const ics = /^[\w-]{10,64}$/.test(token.replace(/\.ics$/, "")) ? getCalendarIcs(token.replace(/\.ics$/, "")) : null;

  if (!ics) {
    return new Response("Kalendář nenalezen.", { status: 404 });
  }

  return new Response(ics, {
    headers: {
      "Cache-Control": "no-store",
      "Content-Disposition": 'inline; filename="souteze.ics"',
      "Content-Type": "text/calendar; charset=utf-8",
    },
  });
}
