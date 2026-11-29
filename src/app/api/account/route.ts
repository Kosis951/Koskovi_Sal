import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { deleteAdminUser } from "@/lib/admin-users-db";
import {
  adminSessionCookie,
  getAdminRole,
  getAdminSessionCookieOptions,
  verifyAdminPassword,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

// DELETE { password } – the signed-in person deletes their own account (the
// App Store requires it for apps with sign-up), with everything that belongs
// to it (deleteAdminUser). Confirmed lessons to come stay with the trainer.
export async function DELETE(request: NextRequest) {
  const auth = await requireSession();

  if (auth.error) {
    return auth.error;
  }

  const username = auth.access.username;
  const payload = (await request.json().catch(() => null)) as { password?: unknown } | null;

  if (getAdminRole(username) === "admin") {
    return NextResponse.json({ message: "Účet hlavního správce smazat nejde." }, { status: 400 });
  }

  if (typeof payload?.password !== "string" || !(await verifyAdminPassword(username, payload.password))) {
    return NextResponse.json({ message: "Heslo není správné." }, { status: 403 });
  }

  if (!(await deleteAdminUser({ actor: username, username }))) {
    return NextResponse.json({ message: "Účet nenalezen." }, { status: 404 });
  }

  const response = NextResponse.json({ deleted: true, message: "Účet je smazaný." });
  response.cookies.set(adminSessionCookie, "", { ...getAdminSessionCookieOptions(), maxAge: 0 });
  return response;
}
