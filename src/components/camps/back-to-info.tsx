import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import type { HeaderSession } from "@/components/ui/app-header";
import { can } from "@/lib/permissions";

// Camps have their own pages, opened from Info.
export function BackToInfo({ session }: { session?: HeaderSession }) {
  return (
    <Link className="inline-flex w-fit items-center gap-1 text-sm font-semibold text-accent hover:underline" href="/info">
      <ChevronLeft size={17} />
      {can.seeNews(session) ? "Info a plánované akce" : "Soustředění"}
    </Link>
  );
}
