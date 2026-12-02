import type { Metadata } from "next";
import { cookies } from "next/headers";
import { DiaryPage } from "@/components/diary/diary-page";
import { getAdminAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Tréninkový deník | Koškovi" };

// The couple's training diary; ?par= a student's (for their trainer).
export default async function Page({ searchParams }: { searchParams: Promise<{ par?: string }> }) {
  const access = getAdminAccess(await cookies());
  const { par } = await searchParams;

  return (
    <DiaryPage
      coupleKey={par ?? null}
      initialSession={access ? { permissions: access.permissions, role: access.role, username: access.username } : null}
      isTrainer={can.haveLessonCalendar(access)}
    />
  );
}
