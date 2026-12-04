import type { Metadata } from "next";
import { cookies } from "next/headers";
import { LessonMarketPage } from "@/components/lessons/lesson-market-page";
import { getAdminAccess } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Burza lekcí | Koškovi" };

export default async function MarketPage() {
  const access = getAdminAccess(await cookies());
  return <LessonMarketPage key={access?.username} session={access
    ? { username: access.username, permissions: access.permissions, role: access.role }
    : null} />;
}
