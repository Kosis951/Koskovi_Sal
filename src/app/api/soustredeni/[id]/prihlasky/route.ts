import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { getUserProfile, updateUserProfile } from "@/lib/admin-users-db";
import { requireCampManager } from "@/lib/api-auth";
import { getAdminAccess } from "@/lib/auth";
import { isCampActive, isCampVisible, pricedCamp } from "@/lib/camps";
import { withViewers } from "@/lib/camp-guests-db";
import { sendRegistrationMail } from "@/lib/camp-mail";
import { addRegistration, campTodayKey, campViewer, getCamp, getRegistrations, parseRegistration, withClub } from "@/lib/camps-db";
import { campsSitePreflight, withCampsSite } from "@/lib/camps-site";
import { getClientIp } from "@/lib/login-rate-limit";
import { isRateLimited } from "@/lib/simple-rate-limit";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

// Who is registered, for those who manage the camps.
export async function GET(_request: NextRequest, context: RouteContext) {
  const auth = await requireCampManager();

  if (auth.error) {
    return auth.error;
  }

  const { id } = await context.params;

  return NextResponse.json(
    { registrations: withViewers(id, withClub(getRegistrations(id))) },
    { headers: { "Cache-Control": "no-store" } },
  );
}

// Registers for a camp (no account needed): { firstName, lastName, email,
// phone?, club?, isCouple, partnerName?, days, lessons: { trainerId: count },
// meals?: [mealId] (all), accommodation?: "camp" | "own", note?, consent }. Answers with the secret address of the payment.
async function register(request: NextRequest, context: RouteContext) {
  if (isRateLimited(`camp:${getClientIp(request.headers)}`, 12, 60 * 60 * 1000)) {
    return NextResponse.json({ message: "Příliš mnoho přihlášek, zkus to později." }, { status: 429 });
  }

  const camp = getCamp((await context.params).id);
  const access = getAdminAccess(await cookies());

  if (!camp || !isCampActive(camp, campTodayKey())) {
    return NextResponse.json({ message: "Přihlášky na tohle soustředění nejsou spuštěné." }, { status: 409 });
  }

  const viewer = campViewer(access);

  if (!isCampVisible(camp, viewer, campTodayKey())) {
    return NextResponse.json(
      {
        message: access
          ? "Přihlášky jsou teď jen pro členy TK Koškovi."
          : "Přihlášky jsou teď jen pro přihlášené. Přihlas se a zkus to znovu.",
      },
      { status: access ? 403 : 401 },
    );
  }

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;

  // A field people do not see; only robots fill it in.
  if (typeof payload?.website === "string" && payload.website) {
    return NextResponse.json({ message: "Přihlášku se nepodařilo odeslat." }, { status: 400 });
  }

  const isExternal = !viewer.isClubMember;
  const priced = pricedCamp(camp, isExternal);
  const input = parseRegistration(priced, payload);

  if (typeof input === "string") {
    return NextResponse.json({ message: input }, { status: 400 });
  }

  const added = addRegistration(priced, input, isExternal, access?.username);

  if (added === "full") {
    return NextResponse.json(
      {
        message:
          input.accommodation === "own"
            ? "S vlastním ubytováním se teď přihlásit nejde."
            : camp.ownAccommodation === "never"
              ? "Soustředění je na tyhle dny už plné."
              : "Místa s ubytováním jsou na tyhle dny už plná. Přihlásit se můžeš s vlastním ubytováním.",
        reason: "full",
      },
      { status: 409 },
    );
  }

  if (added === "twice") {
    return NextResponse.json(
      { message: "S tímhle jménem a e-mailem už přihláška existuje. Když ji chceš změnit, ozvi se organizátorovi." },
      { status: 409 },
    );
  }

  // An account without a name gets it from here, so that its lessons can be
  // found in the visiting trainer's schedule (a filled in name stays).
  if (access) {
    const profile = getUserProfile(access.username);

    if (!profile.firstName && !profile.lastName) {
      await updateUserProfile(access.username, { ...profile, firstName: input.firstName, lastName: input.lastName });
    }
  }

  // What was sent and how to pay, by e-mail (the answer does not wait).
  void sendRegistrationMail(added.token).catch((error) => console.error("E-mail přihlášky:", error));

  return NextResponse.json({ message: "Přihláška je odeslaná.", token: added.token });
}

export const POST = withCampsSite(register);
export const OPTIONS = campsSitePreflight;
