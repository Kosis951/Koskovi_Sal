// The apps' site (app.tkkoskovi.cz, on the NAS) looks like the web and is its
// "Aplikace" tab. Its header asks the web who is signed in (and signs out)
// with the web's cookie: the two share the site tkkoskovi.cz.
export const appSiteUrl = process.env.NEXT_PUBLIC_APP_SITE_URL || "https://app.tkkoskovi.cz";

// The camps' own site (on the NAS): the public camps and the registrations for
// them, mainly for people outside the club.
export const campsSiteUrl = process.env.NEXT_PUBLIC_CAMPS_SITE_URL || "https://soustredeni.tkkoskovi.cz";

// The iPhone app in the App Store.
export const appStoreUrl = "https://apps.apple.com/cz/app/id6839238048";

// The Android app on Google Play.
export const playStoreUrl = "https://play.google.com/store/apps/details?id=cz.tkkoskovi.sal";

// CORS headers for a request from our other sites, none for anyone else.
export function appSiteCors(request: Request): Record<string, string> {
  const origin = request.headers.get("origin") ?? "";

  return [appSiteUrl, campsSiteUrl].some((url) => new URL(url).origin === origin)
    ? { "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Origin": origin, Vary: "Origin" }
    : { Vary: "Origin" };
}
