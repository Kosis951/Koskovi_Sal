import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { CampTimetablePage } from "@/components/camps/camp-timetable-page";
import { getAdminAccess } from "@/lib/auth";
import { getTimetable, getTimetableSheets } from "@/lib/camp-plan-db";
import { campTodayKey } from "@/lib/camps-db";

export const dynamic = "force-dynamic";

// Names of people: not for search engines.
export const metadata: Metadata = { robots: { follow: false, index: false }, title: "Rozpis soustředění | Koškovi" };

// The timetable of a camp, for everybody once it is published; the names of the
// others only from its first day.
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = getAdminAccess(await cookies());
  const timetable = getTimetable(id, { access });

  if (!timetable) {
    notFound();
  }

  return (
    <CampTimetablePage
      initialSession={access ? { permissions: access.permissions, role: access.role, username: access.username } : null}
      sheets={getTimetableSheets(id, { access })}
      timetable={timetable}
      today={campTodayKey()}
    />
  );
}
