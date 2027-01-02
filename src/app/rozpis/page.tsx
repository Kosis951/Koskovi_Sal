import type { Metadata } from "next";
import { cookies } from "next/headers";
import { PublicSchedulePage } from "@/components/schedule/public-schedule-page";
import { getAdminAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { lessonKey, parseSchedule } from "@/lib/public-schedule";
import { getPublicSchedules } from "@/lib/public-schedule-db";
import { myLessonKeys } from "@/lib/my-lessons";
import { getPendingLessonKeys } from "@/lib/schedule-requests-db";
import { signOffKeys, signupNames, visibleSchedule } from "@/lib/schedule-signup";
import { waitlistView } from "@/lib/schedule-waitlist";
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
  const all = getPublicSchedules().filter((schedule) => schedule.published || (canEdit && schedule.body));
  const schedules = all.map((schedule) => {
    // Hidden names do not leave the server.
    const visible = visibleSchedule(schedule, access?.username, canEdit);

    return {
      days: parseSchedule(visible.body, today),
      id: schedule.id,
      isDraft: !schedule.published,
      isMasked: visible.body !== schedule.body,
      signup: schedule.signup,
      signupLimit: schedule.signupLimit,
      title: schedule.title,
      waitlist: waitlistView(schedule, access?.username),
    };
  });
  const published = all.filter((schedule) => schedule.published);
  const publishedDays = published.flatMap((schedule) => parseSchedule(schedule.body, today));
  const shownKeys = new Set(
    schedules.flatMap((schedule) =>
      schedule.days.flatMap((day) =>
        day.rows.map((row) => lessonKey({ date: day.dateKey ?? "", lessonName: row.text, start: row.start ?? "" })),
      ),
    ),
  );

  return (
    <PublicSchedulePage
      canEdit={canEdit}
      initialSession={access ? { permissions: access.permissions, role: access.role, username: access.username } : null}
      initialSwaps={access && published.length > 0 ? getSwapsFor(access.username) : []}
      mineKeys={access ? myLessonKeys(access.username, publishedDays) : []}
      pendingKeys={published.length > 0 ? getPendingLessonKeys().filter((key) => shownKeys.has(key)) : []}
      schedules={schedules}
      signOffKeys={access ? signOffKeys(access.username, published) : []}
      signupNames={access && published.some((schedule) => schedule.signup) ? signupNames(access.username) : []}
    />
  );
}
