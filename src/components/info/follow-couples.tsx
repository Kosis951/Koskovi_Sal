"use client";

import { Bell, BellOff, Star, User, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { Fragment, useState } from "react";
import { isSolo } from "@/lib/competition-text";
import type { WeekendEvent } from "@/lib/csts";

// The club's couples at a competition; signed in, a bell at each turns on
// the notification of its results (to the phones with the app).
export function FollowCouples({
  canFollow,
  event,
  favourites,
}: {
  canFollow: boolean;
  event: WeekendEvent;
  // Couples the account keeps an eye on (a star).
  favourites: number[];
}) {
  const router = useRouter();
  const [following, setFollowing] = useState(event.following);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(next: number[]) {
    const previous = following;
    setFollowing(next);
    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/souteze/sledovat", {
        body: JSON.stringify({ competitorIds: next, eventId: event.id }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      });
      const data = (await response.json().catch(() => null)) as { following?: number[]; message?: string } | null;

      if (!response.ok) {
        throw new Error(data?.message ?? "Nepodařilo se uložit.");
      }

      setFollowing(data?.following ?? next);
    } catch (caught) {
      setFollowing(previous);
      setError(caught instanceof Error ? caught.message : "Nepodařilo se uložit.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleFavourite(competitorId: number, favourite: boolean) {
    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/souteze/oblibene", {
        body: JSON.stringify({ competitorId, favourite }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      });
      const data = (await response.json().catch(() => null)) as { message?: string } | null;

      if (!response.ok) {
        throw new Error(data?.message ?? "Nepodařilo se uložit.");
      }

      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Nepodařilo se uložit.");
    } finally {
      setBusy(false);
    }
  }

  const allIds = event.couples.map((couple) => couple.id);
  // Couples first, then the soloists; headings only when there are both.
  const solos = event.couples.filter(isSolo);
  const pairs = event.couples.filter((couple) => !isSolo(couple));
  const mixed = solos.length > 0 && pairs.length > 0;
  const all = allIds.length > 0 && allIds.every((id) => following.includes(id));

  return (
    <>
      {canFollow && event.couples.length > 1 ? (
        <li className="flex items-center justify-between gap-3 px-3.5 py-2">
          <span className="text-xs text-ink-muted">
            {following.length > 0 ? `Upozornění: ${following.length} z ${event.couples.length}` : "Upozornění na výsledky si zapni zvonečkem"}
          </span>
          <button
            className="text-xs font-semibold text-accent disabled:opacity-50"
            disabled={busy}
            onClick={() => void save(all ? [] : allIds)}
            type="button"
          >
            {all ? "Vypnout u všech" : "Zapnout u všech"}
          </button>
        </li>
      ) : null}
      {[...pairs, ...solos].map((couple, index) => {
        const on = following.includes(couple.id);
        const solo = isSolo(couple);
        const heading = !mixed ? "" : index === 0 ? `Páry (${pairs.length})` : index === pairs.length ? `Sólo (${solos.length})` : "";
        const Icon = solo ? User : Users;

        return (
          <Fragment key={couple.id}>
          {heading ? <li className="bg-subtle px-3.5 py-1.5 text-xs font-bold text-ink-muted">{heading}</li> : null}
          <li className="flex items-center gap-3 px-3.5 py-2.5">
            <Icon className="shrink-0 text-ink-soft" size={16} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-ink">{couple.names || "Bez jména"}</span>
              <span className="block text-xs text-ink-muted">{couple.categories.join(" · ")}</span>
            </span>
            {canFollow ? (
              <button
                aria-label={`${favourites.includes(couple.id) ? "Odebrat z oblíbených" : "Přidat do oblíbených"}: ${couple.names}`}
                aria-pressed={favourites.includes(couple.id)}
                className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition disabled:opacity-50 ${
                  favourites.includes(couple.id) ? "text-accent" : "text-ink-soft hover:bg-subtle hover:text-ink"
                }`}
                disabled={busy}
                onClick={() => void toggleFavourite(couple.id, !favourites.includes(couple.id))}
                title={`${solo ? "Oblíbené sólo" : "Oblíbený pár"}: upozornění ze všech jeho soutěží`}
                type="button"
              >
                <Star fill={favourites.includes(couple.id) ? "currentColor" : "none"} size={16} />
              </button>
            ) : null}
            {canFollow ? (
              <button
                aria-label={`${on ? "Vypnout" : "Zapnout"} upozornění na výsledky: ${couple.names}`}
                aria-pressed={on}
                className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition disabled:opacity-50 ${
                  on ? "bg-brand-gradient text-white" : "text-ink-soft hover:bg-subtle hover:text-ink"
                }`}
                disabled={busy}
                onClick={() => void save(on ? following.filter((id) => id !== couple.id) : [...following, couple.id])}
                type="button"
              >
                {on ? <Bell size={16} /> : <BellOff size={16} />}
              </button>
            ) : null}
          </li>
          </Fragment>
        );
      })}
      {error ? <li className="px-3.5 py-2 text-xs font-semibold text-busy-ink">{error}</li> : null}
    </>
  );
}
