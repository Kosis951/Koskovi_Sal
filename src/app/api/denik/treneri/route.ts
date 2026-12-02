import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { findCouple, getDiary, setChosenTrainers } from "@/lib/diary-db";

export const dynamic = "force-dynamic";

// { trainers: [username] } – the couple chooses who sees their diary.
export async function PUT(request: NextRequest) {
  const auth = await requireSession();

  if (auth.error) {
    return auth.error;
  }

  const found = findCouple(auth.access.username, null);

  if (!found) {
    return NextResponse.json({ message: "Nejdřív se propoj s partnerem nebo partnerkou." }, { status: 404 });
  }

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const wanted = Array.isArray(payload?.trainers) ? payload.trainers.filter((item): item is string => typeof item === "string") : [];

  await setChosenTrainers(found.couple, wanted.slice(0, 20));

  return NextResponse.json({ message: "Uloženo.", ...(await getDiary(auth.access.username, found)) });
}
