import { NextResponse, type NextRequest } from "next/server";
import { appSiteUrl, campsSiteUrl } from "@/lib/app-site";

// The camps' site shares the site tkkoskovi.cz with the web, so the web's
// cookie goes along: people signed in there see the same as on the web. Only
// for these two origins.
function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("origin") ?? "";
  const isOurs = [campsSiteUrl, appSiteUrl].some((url) => new URL(url).origin === origin);

  return isOurs
    ? {
        "Access-Control-Allow-Credentials": "true",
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
