// The apps' site (app.tkkoskovi.cz, on the NAS) looks like the web and is its
// "Aplikace" tab. Its header asks the web who is signed in (and signs out)
// with the web's cookie: the two share the site tkkoskovi.cz.
export const appSiteUrl = process.env.NEXT_PUBLIC_APP_SITE_URL || "https://app.tkkoskovi.cz";

// The camps' own site (on the NAS): the public camps and the registrations for
// them, mainly for people outside the club.
export const campsSiteUrl = process.env.NEXT_PUBLIC_CAMPS_SITE_URL || "https://soustredeni.tkkoskovi.cz";

// The iPhone app in the App Store.
export const appStoreUrl = "https://apps.apple.com/cz/app/id6839238048";

// CORS headers for a request from the apps' site, none for anyone else.
export function appSiteCors(request: Request): Record<string, string> {
  const origin = new URL(appSiteUrl).origin;

  return request.headers.get("origin") === origin
    ? { "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Origin": origin, Vary: "Origin" }
    : { Vary: "Origin" };
}
