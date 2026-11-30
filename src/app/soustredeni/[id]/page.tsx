import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { CampPage } from "@/components/camps/camp-page";
import { getUserProfile } from "@/lib/admin-users-db";
import { getAdminAccess } from "@/lib/auth";
import { isCampActive, isCampVisible } from "@/lib/camps";
import { campTodayKey, campViewer, getCamp, getFreePlaces, toPublicCamp } from "@/lib/camps-db";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Přihláška na soustředění | Koškovi" };

// A camp and the registration for it. Its managers see it before it is open.
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const access = getAdminAccess(await cookies());
  const camp = getCamp((await params).id);
  const viewer = campViewer(access);
  const isActive = Boolean(camp) && isCampActive(camp!, campTodayKey());

  if (!camp || !isCampVisible(camp, viewer, campTodayKey()) || (!isActive && !viewer.isManager)) {
    redirect("/soustredeni");
  }

  const profile = access ? getUserProfile(access.username) : null;

  return (
    <CampPage
      camp={toPublicCamp(camp, !viewer.isClubMember)}
      freePlaces={getFreePlaces(camp)}
      initialSession={access ? { permissions: access.permissions, role: access.role, username: access.username } : null}
      isPreview={!isActive}
      profile={{
        club: viewer.isClubMember ? "TK Koškovi" : "",
        email: profile?.email ?? "",
        firstName: profile?.firstName ?? "",
        lastName: profile?.lastName ?? "",
        partnerName: profile?.partnerName ?? "",
      }}
    />
  );
}
