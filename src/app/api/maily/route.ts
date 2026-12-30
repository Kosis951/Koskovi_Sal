import { NextResponse } from "next/server";
import { requireUserManager } from "@/lib/api-auth";
import { getMailLog } from "@/lib/mail-log";

export const dynamic = "force-dynamic";

// E-mails of the last month, sent or not – whoever manages the accounts.
export async function GET() {
  const auth = await requireUserManager();

  if (auth.error) {
    return auth.error;
  }

  return NextResponse.json({ mails: getMailLog() }, { headers: { "Cache-Control": "no-store" } });
}
