import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { TrainerPlanPage } from "@/components/camps/trainer-plan-page";
import { getAdminAccess } from "@/lib/auth";
import { trainerDays } from "@/lib/camp-plan";
import { getCampPlan, getTrainerByLink } from "@/lib/camp-plan-db";
import { formatCampRange } from "@/lib/camps";
import { getRegistrations } from "@/lib/camps-db";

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
  const found = getTrainerByLink((await params).token);

  if (!found) {
    notFound();
  }

  const { camp, trainer } = found;
  const access = getAdminAccess(await cookies());
  const plan = getCampPlan(camp);
  const people = getRegistrations(camp.id).filter((registration) => !registration.cancelledAt);

  return (
    <TrainerPlanPage
      camp={{ place: camp.place, range: formatCampRange(camp), title: camp.title }}
      days={plan ? trainerDays(camp, people, plan, trainer.id) : []}
      initialSession={access ? { permissions: access.permissions, role: access.role, username: access.username } : null}
      trainer={trainer.name}
    />
  );
}
