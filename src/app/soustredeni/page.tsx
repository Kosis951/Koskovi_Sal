import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { CampList } from "@/components/camps/camp-list";
import { getAdminAccess } from "@/lib/auth";
import { getTeaching, getTimetables } from "@/lib/camp-plan-db";
import { campViewer, getActiveCamps, getMyCamps } from "@/lib/camps-db";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Soustředění | Koškovi" };

// The camps people can register for; the only one opens right away.
export default async function Page() {
  const access = getAdminAccess(await cookies());
  const camps = getActiveCamps(campViewer(access));

  const mine = access ? getMyCamps(access.username) : [];
  const hiddenMine = access ? getMyCamps(access.username, true) : [];
  const teaching = access ? getTeaching(access.username) : [];
  const timetables = getTimetables();

  if (camps.length === 1 && mine.length === 0 && teaching.length === 0 && timetables.length === 0) {
    redirect(`/soustredeni/${camps[0].id}`);
  }

  return (
    <CampList
      camps={camps}
      mine={mine}
      teaching={teaching}
      hiddenMine={hiddenMine}
      timetables={timetables}
      initialSession={access ? { permissions: access.permissions, role: access.role, username: access.username } : null}
    />
  );
}
