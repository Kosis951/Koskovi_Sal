"use client";

import { Baby } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { AdminUser, SaveUser } from "@/components/admin/admin-users-table";
import { buttonSecondary } from "@/components/ui/styles";

// The parent's account also shows the lessons their children have at a camp.
export function UserChildren({ onSave, user }: { onSave: SaveUser; user: AdminUser }) {
  const saved = (user.children ?? []).join(", ");
  const [names, setNames] = useState(saved);
  const [isSaving, setIsSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setIsSaving(true);
    // The server says whether the names are among the registrations.
    await onSave({ children: names, username: user.username }, "", "PATCH");
    setIsSaving(false);
  }

  return (
    <form className="grid content-start gap-2 rounded-lg border border-line bg-surface p-3 md:col-span-2" onSubmit={(event) => void submit(event)}>
      <h3 className="flex items-center gap-2 text-sm font-bold">
        <Baby className="text-accent" size={16} />
        Děti
      </h3>
      <p className="text-xs text-ink-muted">
        Rodič uvidí v rozpisu soustředění i lekce svých dětí, druhý účet nepotřebuje. Jméno napiš tak, jak je v přihlášce.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="field-label min-w-56 flex-1">
          Jméno a příjmení dítěte (víc dětí odděl čárkou)
          <input
            autoComplete="off"
            className="field-input mt-1 min-h-10"
            maxLength={400}
            onChange={(event) => setNames(event.target.value)}
            placeholder="Jana Malá, Petr Malý"
            value={names}
          />
        </label>
        <button className={buttonSecondary} disabled={isSaving || names.trim() === saved} type="submit">
          Uložit děti
        </button>
      </div>
    </form>
  );
}
