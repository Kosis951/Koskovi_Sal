import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { appSiteCors } from "@/lib/app-site";
import { adminSessionCookie, getAdminAccess, getAdminSessionCookieOptions } from "@/lib/auth";
import { parseSubscription, setMarketBrowser } from "@/lib/push";

export async function POST(request: Request) {
  if (request.headers.get("content-type")?.startsWith("application/json")) {
    const body = await request.json().catch(() => null) as { subscription?: unknown } | null;
    const subscription = parseSubscription(body?.subscription);
    const access = subscription && getAdminAccess(await cookies());
    if (subscription && access) setMarketBrowser(subscription, access.username, false);
  }

  const response = NextResponse.json({ authenticated: false }, { headers: appSiteCors(request) });
  response.cookies.set(adminSessionCookie, "", {
    ...getAdminSessionCookieOptions(),
    maxAge: 0,
  });

  return response;
}
