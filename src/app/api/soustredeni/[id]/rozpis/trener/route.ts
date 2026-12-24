import { NextRequest, NextResponse } from "next/server";
import { requireCampManager } from "@/lib/api-auth";
import { logAdminAction } from "@/lib/audit-log";
import { getTeacherAccounts, getTrainerAccounts, setTrainerAccount } from "@/lib/camp-plan-db";
import { getCamp } from "@/lib/camps-db";

export const dynamic = "force-dynamic";

// { trainerId, username } – whose account shows this trainer's lessons ("":
// nobody's, only the link).
export async function PUT(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireCampManager();

  if (auth.error) {
    return auth.error;
  }

  const camp = getCamp((await context.params).id);
  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const trainer = camp?.trainers.find((item) => item.id === payload?.trainerId);

  if (!camp || !trainer) {
    return NextResponse.json({ message: "Trenér na soustředění není. Nejdřív soustředění ulož." }, { status: 404 });
  }

  const wanted = typeof payload?.username === "string" ? payload.username : "";
  const account = wanted ? (await getTeacherAccounts()).find((item) => item.trainer === wanted) : undefined;

  if (wanted && !account) {
    return NextResponse.json({ message: "Takový účet trenéra není." }, { status: 400 });
  }

  setTrainerAccount(camp, trainer.id, account?.trainer ?? null);
  logAdminAction(auth.access.username, "camp.trainer", trainer.name, {
    note: `${camp.title}: ${account ? `rozpis v účtu ${account.name}` : "bez účtu"}`,
  });

  return NextResponse.json({
    accounts: getTrainerAccounts(camp),
    message: account
      ? `${trainer.name} má svůj rozpis v aplikaci i na webu pod účtem ${account.name}.`
      : `${trainer.name} má rozpis jen přes odkaz.`,
  });
}
