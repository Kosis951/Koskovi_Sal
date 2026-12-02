import type { Metadata } from "next";
import { cookies } from "next/headers";
import { PublicSchedulePage } from "@/components/schedule/public-schedule-page";
import { getAdminAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { parseSchedule } from "@/lib/public-schedule";
import { getPublicSchedules } from "@/lib/public-schedule-db";
import { myLessonKeys } from "@/lib/my-lessons";
import { getPendingLessonKeys } from "@/lib/schedule-requests-db";
import { getSwapsFor } from "@/lib/schedule-swaps-db";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Rozpis lekcí | Koškovi",
  // Names of dancers: for the club, not for search engines.
  robots: { follow: false, index: false },
};

const pragueDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" });

// Public schedules of visiting trainers. Hall managers also see the
// unpublished drafts here.
export default async function RozpisPage() {
  const access = getAdminAccess(await cookies());
  const canEdit = can.editSchedule(access);
  const today = pragueDate.format(new Date());
  const schedules = getPublicSchedules()
    .filter((schedule) => schedule.published || (canEdit && schedule.body))
    .map((schedule) => ({
      days: parseSchedule(schedule.body, today),
      id: schedule.id,
      isDraft: !schedule.published,
      title: schedule.title,
    }));
  const published = schedules.filter((schedule) => !schedule.isDraft);
  const publishedDays = published.flatMap((schedule) => schedule.days);

  return (
    <PublicSchedulePage
      canEdit={canEdit}
      initialSession={access ? { permissions: access.permissions, role: access.role, username: access.username } : null}
      initialSwaps={access && published.length > 0 ? getSwapsFor(access.username) : []}
      mineKeys={access ? myLessonKeys(access.username, publishedDays) : []}
      pendingKeys={published.length > 0 ? getPendingLessonKeys() : []}
      schedules={schedules}
    />
  );
}
