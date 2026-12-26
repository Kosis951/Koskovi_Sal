import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getUserProfile } from "@/lib/admin-users-db";
import { readStoredAdminUsersSync, normalizeUsername } from "@/lib/auth";
import { appSiteCors } from "@/lib/app-site";
import { temporaryUntil } from "@/lib/temporary-accounts-db";
import {
  adminSessionCookie,
  createNameLookup,
  getAdminAccess,
  getAdminSessionCookieOptions,
  isClubMember,
  rememberedSessionMaxAgeSeconds,
  renewAdminSession,
} from "@/lib/auth";

export async function GET(request: Request) {
  const cookieStore = await cookies();
  const access = getAdminAccess(cookieStore);

  const response = NextResponse.json(
    {
      authenticated: Boolean(access),
      // Labelled as a member of the club.
      clubMember: isClubMember(access?.username),
      // Profile name to show instead of the login.
      displayName: access ? createNameLookup().name(access.username) : null,
      // What the account may do, section by section (permissions.ts).
      permissions: access?.permissions ?? null,
      role: access?.role ?? null,
      trainerRequest: access ? trainerRequestOf(access.username) : null,
      // How the dancer is written in the visiting trainer's schedule.
      scheduleName: access ? getUserProfile(access.username).scheduleName ?? null : null,
      // From a camp's registration: the last day before it is deleted.
      temporaryUntil: temporaryUntil(access?.username),
      username: access?.username ?? null,
    },
    { headers: { ...appSiteCors(request), "Cache-Control": "no-store" } },
  );

  // A remembered login gets a fresh year while it is used.
  const renewed = renewAdminSession(cookieStore.get(adminSessionCookie)?.value);

  if (renewed) {
    response.cookies.set(adminSessionCookie, renewed, getAdminSessionCookieOptions(rememberedSessionMaxAgeSeconds));
  }

  return response;
}

function trainerRequestOf(username: string) {
  const key = normalizeUsername(username);
  return readStoredAdminUsersSync().find((user) => normalizeUsername(user.username) === key)?.trainerRequest ?? null;
}
