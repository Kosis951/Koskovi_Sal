import type { Metadata } from "next";
import { cookies } from "next/headers";
import { InfoPage } from "@/components/info/info-page";
import { announcementKinds } from "@/lib/announcements";
import { getInfoOverview } from "@/lib/announcements-db";
import { getAdminAccess } from "@/lib/auth";
import { getTeaching, getTimetables } from "@/lib/camp-plan-db";
import { competitionsSummary, getWeekendCompetitions } from "@/lib/csts";
import { can } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return { title: can.seeNews(getAdminAccess(await cookies())) ? "Info | Koškovi" : "Soustředění | Koškovi" };
}

// What goes on in the club. `?nove=schedule` opens a new announcement of that
// kind (from Správa → Rozpis), for those who may add one.
export default async function Page({ searchParams }: { searchParams: Promise<{ nove?: string }> }) {
  const access = getAdminAccess(await cookies());
  const canEdit = can.editNews(access);
  const { nove } = await searchParams;
  // People here only for a camp see the camps alone.
  const competitions = can.seeNews(access) ? getWeekendCompetitions(access?.username, new Date(), can.watchCouples(access)) : null;

  return (
    <InfoPage
      competitions={competitions && { closing: competitions.closingText, summary: competitionsSummary(competitions) }}
      initialSession={access ? { permissions: access.permissions, role: access.role, username: access.username } : null}
      newKind={canEdit ? announcementKinds.find((kind) => kind.value === nove)?.value : undefined}
      overview={await getInfoOverview(access)}
      teaching={access ? getTeaching(access.username) : []}
      timetables={getTimetables()}
    />
  );
}
