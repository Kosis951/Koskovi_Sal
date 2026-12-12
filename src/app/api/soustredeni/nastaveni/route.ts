import { NextRequest, NextResponse } from "next/server";
import { requireCampManager } from "@/lib/api-auth";
import { logAdminAction } from "@/lib/audit-log";
import { getDefaultAccount, saveDefaultAccount } from "@/lib/camps-db";

export const dynamic = "force-dynamic";

// { account } – the one all camps share, unless they have their own.
export async function PUT(request: NextRequest) {
  const auth = await requireCampManager();

  if (auth.error) {
    return auth.error;
  }

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const previous = getDefaultAccount();
  const problem = saveDefaultAccount(payload?.account);

  if (problem) {
    return NextResponse.json({ message: problem }, { status: 400 });
  }

  if (getDefaultAccount() !== previous) {
    logAdminAction(auth.access.username, "camp.account", "Společný účet soustředění", {
      note: `${previous || "žádný"} → ${getDefaultAccount() || "žádný"}`,
    });
  }

  return NextResponse.json({ message: "Číslo účtu pro soustředění je uložené." });
}
