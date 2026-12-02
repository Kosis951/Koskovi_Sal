import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { addEntry, findCouple, getDiary, parseEntry } from "@/lib/diary-db";

export const dynamic = "force-dynamic";

const noCouple = () =>
  NextResponse.json(
    { message: "Deník je společný pro pár. Nejdřív se v Účtu propoj s partnerem nebo partnerkou." },
    { status: 404 },
  );

// ?par=key – the couple's diary (without: the own one), with what was trained,
// the lessons and camps, the trainers who see it.
export async function GET(request: NextRequest) {
  const auth = await requireSession();

  if (auth.error) {
    return auth.error;
  }

  const found = findCouple(auth.access.username, request.nextUrl.searchParams.get("par"));

  if (!found) {
    return noCouple();
  }

  return NextResponse.json(await getDiary(auth.access.username, found), { headers: { "Cache-Control": "no-store" } });
}

// { par?, entry } – the couple or their trainers.
export async function POST(request: NextRequest) {
  const auth = await requireSession();

  if (auth.error) {
    return auth.error;
  }

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const found = findCouple(auth.access.username, typeof payload?.par === "string" ? payload.par : null);

  if (!found) {
    return noCouple();
  }

  const entry = parseEntry(payload?.entry);

  if (typeof entry === "string") {
    return NextResponse.json({ message: entry }, { status: 400 });
  }

  if (addEntry(found.couple, auth.access.username, entry) === null) {
    return NextResponse.json({ message: "Tahle lekce už v deníku je." }, { status: 409 });
  }

  return NextResponse.json({ message: "Zapsáno do deníku.", ...(await getDiary(auth.access.username, found)) });
}
