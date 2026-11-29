import { ChevronLeft } from "lucide-react";
import Link from "next/link";

// Camps have their own pages, opened from Info.
export function BackToInfo() {
  return (
    <Link className="inline-flex w-fit items-center gap-1 text-sm font-semibold text-accent hover:underline" href="/info">
      <ChevronLeft size={17} />
      Info a plánované akce
    </Link>
  );
}
