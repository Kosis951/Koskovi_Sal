import { NextResponse, type NextRequest } from "next/server";
import { appSiteUrl } from "@/lib/app-site";

// The camps' own site (soustredeni.tkkoskovi.cz, on the NAS): the public camps
// and the registrations for them, mainly for people outside the club. It reads
// the web's data without any cookie, so it is always "nobody signed in".
export const campsSiteUrl = process.env.NEXT_PUBLIC_CAMPS_SITE_URL || "https://soustredeni.tkkoskovi.cz";

function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("origin") ?? "";
  const isOurs = [campsSiteUrl, appSiteUrl].some((url) => new URL(url).origin === origin);

  return isOurs
    ? {
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Max-Age": "600",
        Vary: "Origin",
      }
    : { Vary: "Origin" };
}

// The handler's answer, readable on the camps' site.
export function withCampsSite<Context>(handler: (request: NextRequest, context: Context) => Promise<NextResponse>) {
  return async (request: NextRequest, context: Context) => {
    const response = await handler(request, context);

    for (const [name, value] of Object.entries(corsHeaders(request))) {
      response.headers.set(name, value);
    }

    return response;
  };
}

export function campsSitePreflight(request: NextRequest) {
  return new NextResponse(null, { headers: corsHeaders(request), status: 204 });
}
