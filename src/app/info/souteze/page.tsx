import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { CompetitionsPage } from "@/components/info/competitions-page";
import { getAdminAccess } from "@/lib/auth";
import { getWeekendCompetitions } from "@/lib/csts";
import { can } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Soutěže | Koškovi" };

// Info → Soutěže. People here only for a camp have the camps alone.
export default async function Page() {
  const access = getAdminAccess(await cookies());

  if (!can.seeNews(access)) {
    redirect("/info");
  }

  return (
    <CompetitionsPage
      data={getWeekendCompetitions(access?.username, new Date(), can.watchCouples(access))}
      initialSession={access ? { permissions: access.permissions, role: access.role, username: access.username } : null}
    />
  );
}
