import type { Metadata } from "next";
import { NewPasswordPage } from "@/components/auth/password-reset-pages";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Nové heslo | Koškovi", referrer: "no-referrer" };

export default async function Page({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const { t } = await searchParams;

  return <NewPasswordPage token={t ?? ""} />;
}
