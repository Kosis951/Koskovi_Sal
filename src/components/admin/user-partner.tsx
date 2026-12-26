"use client";

import { UsersRound } from "lucide-react";
import { useState } from "react";
import type { AdminUser, SaveUser } from "@/components/admin/admin-users-table";
import { buttonSecondary } from "@/components/ui/styles";

const fold = (text: string) => text.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase().trim();
const nameOf = (user: AdminUser) => [user.firstName, user.lastName].filter(Boolean).join(" ") || user.displayName || user.username;

// The administrator puts the account together with its partner's, without
// their request and confirmation.
export function UserPartner({ onSave, user, users }: { onSave: SaveUser; user: AdminUser; users: AdminUser[] }) {
  const [query, setQuery] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const words = fold(query).split(/\s+/).filter(Boolean);
  const asked = new Set(user.partnerAsked?.map((person) => person.username));
  // Before anything is typed: those with a request that nobody confirmed.
  const found = users
    .filter((other) => other.username !== user.username)
    .filter((other) =>
      words.length === 0
        ? asked.has(other.username)
        : words.every((word) => fold(`${nameOf(other)} ${other.username}`).split(/[\s-]+/).some((part) => part.startsWith(word))),
    )
    .sort((left, right) => (left.lastName ?? "").localeCompare(right.lastName ?? "", "cs") || nameOf(left).localeCompare(nameOf(right), "cs"))
    .slice(0, 8);

  async function pair(partner: string, message: string) {
    setIsSaving(true);
    await onSave({ partner, username: user.username }, message, "PATCH");
    setIsSaving(false);
    setQuery("");
  }

  return (
    <section className="grid content-start gap-2 rounded-lg border border-line bg-surface p-3 md:col-span-2">
      <h3 className="flex items-center gap-2 text-sm font-bold">
        <UsersRound className="text-accent" size={16} />
        Partner / partnerka
      </h3>
      {user.partner ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm">
            V páru: <strong>{user.partner.name}</strong>
          </p>
          <button
            className={buttonSecondary}
            disabled={isSaving}
            onClick={() => {
              const partner = user.partner?.name ?? "";

              if (window.confirm(`Rozpojit ${nameOf(user)} a ${partner}? Přestanou vidět lekce toho druhého a společný deník, dokud je znovu nespojíš.`)) {
                void pair("", `${nameOf(user)} a ${partner} už nejsou v páru.`);
              }
            }}
            type="button"
          >
            Rozpojit
          </button>
        </div>
      ) : (
        <>
          <input
            aria-label="Najít partnera"
            autoComplete="off"
            className="field-input min-h-10"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Jméno nebo příjmení partnera"
            value={query}
          />
          {found.length > 0 ? (
            <ul className="divide-y divide-line rounded-lg border border-line">
              {found.map((other) => (
                <li className="flex items-center justify-between gap-3 px-3 py-2" key={other.username}>
                  <span className="min-w-0 text-sm">
                    <span className="block font-semibold">{nameOf(other)}</span>
                    <span className="block text-xs text-ink-muted">
                      {other.partner
                        ? `už je v páru: ${other.partner.name}`
                        : asked.has(other.username)
                          ? "žádost čeká na potvrzení"
                          : other.username}
                    </span>
                  </span>
                  {other.partner ? null : (
                    <button
                      className={buttonSecondary}
                      disabled={isSaving}
                      onClick={() => void pair(other.username, `${nameOf(user)} a ${nameOf(other)} jsou teď v páru.`)}
                      type="button"
                    >
                      Spárovat
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : words.length > 0 ? (
            <p className="text-sm text-ink-muted">Takový účet tu není.</p>
          ) : null}
          <p className="text-xs text-ink-soft">
            Spojí se hned, nikdo nic nepotvrzuje. Oba pak vidí lekce toho druhého a mají společný tréninkový deník.
          </p>
        </>
      )}
    </section>
  );
}
