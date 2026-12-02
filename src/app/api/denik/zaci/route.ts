import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { campTodayKey } from "@/lib/camps-db";
import { diaryStats } from "@/lib/diary";
import { getEntries, getStudents } from "@/lib/diary-db";

export const dynamic = "force-dynamic";

// The couples who let the trainer see their diary, with the last four weeks.
export async function GET() {
  const auth = await requireSession();

  if (auth.error) {
    return auth.error;
  }

  const today = campTodayKey();

  return NextResponse.json(
    {
      students: getStudents(auth.access.username).map((couple) => {
        const entries = getEntries(couple);
        const { averageIntensity, lat, minutes, stt, units } = diaryStats(entries, today);

        return {
          key: couple.key,
          last: entries.find((entry) => entry.kind !== "plan")?.date ?? null,
          name: couple.name,
          stats: { averageIntensity, lat, minutes, stt, units },
        };
      }),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
