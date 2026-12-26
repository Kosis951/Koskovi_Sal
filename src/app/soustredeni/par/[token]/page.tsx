import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { CampTimetablePage } from "@/components/camps/camp-timetable-page";
import { getAdminAccess } from "@/lib/auth";
import { getGuestByLink } from "@/lib/camp-guests-db";
import { getTimetable } from "@/lib/camp-plan-db";
import { formatCampDay, sortedDays } from "@/lib/camps";
import { campTodayKey } from "@/lib/camps-db";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Tvoje lekce na soustředění | Koškovi",
  // Names of dancers, for the couple that got the link.
  referrer: "no-referrer",
  robots: { follow: false, index: false },
};

// The timetable of a camp for a couple without an account, with their lessons;
// its address is secret and stops working when the camp is over. The organizer
// sees here what the couple does.
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const found = getGuestByLink(token);

  if (!found) {
    notFound();
  }

  const { camp, guest } = found;
  const access = getAdminAccess(await cookies());
  // The app is only for phones here.
  const isPhone = /iPhone|iPad|Android/.test((await headers()).get("user-agent") ?? "");

  return (
    <CampTimetablePage
      guest={{
        // The apps know this address (Info.plist, AndroidManifest.xml).
        appLink: isPhone ? `tkkoskovi://par/${camp.id}/${token}` : null,
        name: guest.names.join(" a "),
        until: formatCampDay(sortedDays(camp).at(-1)?.date ?? ""),
      }}
      initialSession={access ? { permissions: access.permissions, role: access.role, username: access.username } : null}
      timetable={getTimetable(camp.id, { access: null, tokens: [token] })}
      today={campTodayKey()}
    />
  );
}
