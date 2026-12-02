import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { deleteEntry, findCouple, getDiary, parseEntry, updateEntry } from "@/lib/diary-db";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

const missing = () => NextResponse.json({ message: "Záznam nenalezen." }, { status: 404 });

// { par?, entry } – a change; who made it stays with the entry.
export async function PUT(request: NextRequest, context: RouteContext) {
  const auth = await requireSession();

  if (auth.error) {
    return auth.error;
  }

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const found = findCouple(auth.access.username, typeof payload?.par === "string" ? payload.par : null);
  const entry = parseEntry(payload?.entry);

  if (!found) {
    return missing();
  }

  if (typeof entry === "string") {
    return NextResponse.json({ message: entry }, { status: 400 });
  }

  return updateEntry(found.couple, Number((await context.params).id), auth.access.username, entry)
    ? NextResponse.json({ message: "Uloženo.", ...(await getDiary(auth.access.username, found)) })
    : missing();
}

// ?par=key
export async function DELETE(request: NextRequest, context: RouteContext) {
  const auth = await requireSession();

  if (auth.error) {
    return auth.error;
  }

  const found = findCouple(auth.access.username, request.nextUrl.searchParams.get("par"));

  if (!found) {
    return missing();
  }

  return deleteEntry(found.couple, Number((await context.params).id), auth.access.username, found.isMember)
    ? NextResponse.json({ message: "Záznam je smazaný.", ...(await getDiary(auth.access.username, found)) })
    : NextResponse.json({ message: "Smazat jde jen vlastní záznam." }, { status: 403 });
}
