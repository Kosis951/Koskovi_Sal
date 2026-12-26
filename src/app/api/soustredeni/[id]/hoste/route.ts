import { NextRequest, NextResponse } from "next/server";
import { requireCampManager } from "@/lib/api-auth";
import { logAdminAction } from "@/lib/audit-log";
import { addCampGuest, deleteCampGuest, getCampGuests } from "@/lib/camp-guests-db";
import { getGuestLinks } from "@/lib/camp-plan-db";
import { getCamp } from "@/lib/camps-db";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

const missing = () => NextResponse.json({ message: "Soustředění nenalezeno." }, { status: 404 });

// The links of couples without an account to their lessons at this camp.
export async function GET(_request: NextRequest, context: RouteContext) {
  const auth = await requireCampManager();

  if (auth.error) {
    return auth.error;
  }

  const camp = getCamp((await context.params).id);

  return camp ? NextResponse.json({ guests: getGuestLinks(camp) }, { headers: { "Cache-Control": "no-store" } }) : missing();
}

// { names: [the partner's, the other partner's] } – one of them may be empty.
export async function POST(request: NextRequest, context: RouteContext) {
  const auth = await requireCampManager();

  if (auth.error) {
    return auth.error;
  }

  const camp = getCamp((await context.params).id);

  if (!camp) {
    return missing();
  }

  const payload = (await request.json().catch(() => null)) as { names?: unknown } | null;
  const names = (Array.isArray(payload?.names) ? payload.names : [])
    .slice(0, 2)
    .map((name) => (typeof name === "string" ? name.trim().replace(/\s+/g, " ").slice(0, 80) : ""))
    .filter((name) => /\p{L}/u.test(name));

  if (names.length === 0) {
    return NextResponse.json({ message: "Napiš jméno partnera nebo partnerky." }, { status: 400 });
  }

  const isSame = (other: string[]) => other.join("|").toLowerCase() === names.join("|").toLowerCase();
  const isNew = !getCampGuests(camp.id).some((guest) => isSame(guest.names));

  if (isNew) {
    addCampGuest(camp, names);
    logAdminAction(auth.access.username, "camp.guest", names.join(" a "), { note: camp.title });
  }

  const guests = getGuestLinks(camp);
  const made = guests.find((guest) => isSame(guest.names));

  return NextResponse.json({
    guests,
    message: !isNew
      ? `Odkaz pro ${names.join(" a ")} už je v seznamu.`
      : made?.lessons
        ? `Odkaz pro ${names.join(" a ")} je hotový, můžeš ho poslat.`
        : `Odkaz pro ${names.join(" a ")} je hotový, ale žádnou lekci neukáže. ${made?.note ?? ""}`.trim(),
  });
}

// { id } – the link stops working.
export async function DELETE(request: NextRequest, context: RouteContext) {
  const auth = await requireCampManager();

  if (auth.error) {
    return auth.error;
  }

  const camp = getCamp((await context.params).id);
  const payload = (await request.json().catch(() => null)) as { id?: unknown } | null;
  const guest = camp ? getCampGuests(camp.id).find((item) => item.token === payload?.id) : undefined;

  if (!camp || !guest) {
    return NextResponse.json({ message: "Tenhle odkaz už neplatí." }, { status: 404 });
  }

  deleteCampGuest(camp.id, guest.token);
  logAdminAction(auth.access.username, "camp.guest", guest.names.join(" a "), { note: `${camp.title}: odkaz smazaný` });

  return NextResponse.json({ guests: getGuestLinks(camp), message: `Odkaz pro ${guest.names.join(" a ")} přestal platit.` });
}
