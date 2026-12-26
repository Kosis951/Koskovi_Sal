import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { TrainerPlanPage } from "@/components/camps/trainer-plan-page";
import { getAdminAccess } from "@/lib/auth";
import { getTrainerSchedule } from "@/lib/camp-plan-db";
import { formatCampDay } from "@/lib/camps";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Lekce na soustředění | Koškovi",
  // Names of dancers, for the trainer who got the link.
  referrer: "no-referrer",
  robots: { follow: false, index: false },
};

// One trainer's lessons at a camp, without signing in; its address is secret.
// Always the timetable saved last, also before people see it.
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const schedule = getTrainerSchedule(token);

  if (!schedule) {
    notFound();
  }

  const { camp, days, trainer } = schedule;
  const access = getAdminAccess(await cookies());
  // The app is only for phones here.
  const isPhone = /iPhone|iPad|Android/.test((await headers()).get("user-agent") ?? "");

  return (
    <TrainerPlanPage
      // The apps know this address (Info.plist, AndroidManifest.xml).
      appLink={isPhone ? `tkkoskovi://trener/${token}` : null}
      camp={{
        place: camp.place,
        range: camp.from === camp.to ? formatCampDay(camp.from) : `${formatCampDay(camp.from)} – ${formatCampDay(camp.to)}`,
        title: camp.title,
      }}
      days={days}
      initialSession={access ? { permissions: access.permissions, role: access.role, username: access.username } : null}
      trainer={trainer}
    />
  );
}
