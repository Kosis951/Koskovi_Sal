import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ProfilePage } from "@/components/profile/profile-page";
import { getUserProfile } from "@/lib/admin-users-db";
import { getAdminAccess } from "@/lib/auth";
import { getCompetitionMe } from "@/lib/csts";
import { temporaryUntil } from "@/lib/temporary-accounts-db";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Můj profil | Koškovi" };

// ?zprava=<id> opens the chat about a problem or idea.
export default async function ProfileRoute({ searchParams }: { searchParams: Promise<{ zprava?: string | string[] }> }) {
  const access = getAdminAccess(await cookies());
  const { zprava } = await searchParams;

  return (
    <ProfilePage
      csts={access ? getCompetitionMe(access.username) : null}
      initialProfile={access ? getUserProfile(access.username) : {}}
      openFeedback={typeof zprava === "string" ? zprava : null}
      temporaryUntil={temporaryUntil(access?.username)}
      initialSession={access ? { permissions: access.permissions, role: access.role, username: access.username } : null}
    />
  );
}
