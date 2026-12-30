"use client";

import { UserPlus } from "lucide-react";
import { useEffect, useState } from "react";
import { buttonSecondary, noticeTone } from "@/components/ui/styles";
import { lessonsText } from "@/lib/announcements";

type Interest = { id: string; lessons: number; people: number; title: string };

// Who gave "Mám zájem" under an announcement → names in the free times.
export function ScheduleInterest({ body, freeCount, onChange }: { body: string; freeCount: number; onChange: (body: string) => void }) {
  const [interests, setInterests] = useState<Interest[]>([]);
  const [picked, setPicked] = useState("");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [isWorking, setIsWorking] = useState(false);
  const interest = interests.find((item) => item.id === picked) ?? interests[0];

  useEffect(() => {
    let isOn = true;

    fetch("/api/rozpis/zajem", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : { interests: [] }))
      .then((data: { interests?: Interest[] }) => isOn && setInterests(data.interests ?? []))
      .catch(() => {});

    return () => {
      isOn = false;
    };
  }, []);

  if (!interest) {
    return null;
  }

  async function fill() {
    setIsWorking(true);

    try {
      const response = await fetch("/api/rozpis/zajem", {
        body: JSON.stringify({ body, id: interest.id }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      });
      const data = (await response.json().catch(() => ({}))) as { body?: string; message?: string };

      if (response.ok && data.body) {
        onChange(data.body);
      }

      setNotice({ ok: response.ok, text: data.message ?? "Nepovedlo se to. Zkus to znovu." });
    } catch {
      setNotice({ ok: false, text: "Nepovedlo se to, zkontroluj připojení." });
    } finally {
      setIsWorking(false);
    }
  }

  return (
    <fieldset className="grid gap-3 rounded-lg border border-line bg-subtle p-3" disabled={isWorking}>
      <legend className="sr-only">Doplnit zájemce</legend>
      <div>
        <p className="text-sm font-semibold text-ink">Doplnit zájemce</p>
        <p className="mt-0.5 text-xs text-ink-muted">
          Kdo dal pod oznámením Mám zájem, toho zapíšeme do volných časů. Když nestačí, dostane každý nejdřív jednu lekci. Lekce páru ve
          stejný den dáme za sebe.
        </p>
      </div>
      <label className="field-label">
        Zájem z oznámení
        <select className="field-input mt-1" onChange={(event) => setPicked(event.target.value)} value={interest.id}>
          {interests.map((item) => (
            <option key={item.id} value={item.id}>
              {item.title}
            </option>
          ))}
        </select>
        <span className="mt-1 block text-xs font-normal text-ink-soft">
          Zájemců (pár je jeden): {interest.people}, chtějí {lessonsText(interest.lessons)}. Volných časů v rozpisu: {freeCount}.
        </span>
      </label>
      {notice ? (
        <p className={`rounded-lg border px-3 py-2 text-xs font-semibold ${notice.ok ? noticeTone.success : noticeTone.warning}`} role="status">
          {notice.text}
        </p>
      ) : null}
      <button className={`${buttonSecondary} justify-self-start`} disabled={isWorking || freeCount === 0} onClick={() => void fill()} type="button">
        <UserPlus size={16} />
        {isWorking ? "Doplňuji…" : "Doplnit zájemce do rozpisu"}
      </button>
    </fieldset>
  );
}
