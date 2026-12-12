import { NextRequest, NextResponse } from "next/server";
import { readAuditLog } from "@/lib/audit-log";
import { requireStatsViewer } from "@/lib/api-auth";

// ?vse=1: everything the administrators did (the web). Without it only the
// hall's changes, which the iOS and Android apps know how to show and undo.
export async function GET(request: NextRequest) {
  const auth = await requireStatsViewer();

  if (auth.error) {
    return auth.error;
  }

  const { role, username } = auth.access;

  // The others see only their own deleted events (to undo them).
  if (role !== "admin") {
    return NextResponse.json({
      entries: await readAuditLog(100, { action: "booking.delete", actor: username }),
    });
  }

  return NextResponse.json({
    entries:
      request.nextUrl.searchParams.get("vse") === "1"
        ? await readAuditLog(300)
        : await readAuditLog(100, { prefix: "booking." }),
  });
}
