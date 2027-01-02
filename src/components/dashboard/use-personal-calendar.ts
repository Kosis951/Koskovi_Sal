"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Attendance } from "@/lib/attendance-db";
import type { SharedEvent } from "@/lib/calendar-events-db";
import type { PersonalItem } from "@/lib/personal-calendar";

export type NewEvent = { dateFrom: string; dateTo: string; end: string; place: string; start: string; title: string };
export type EventChange = { eventId: number } | NewEvent;

type Personal = { canAdd: boolean; items: PersonalItem[]; url: string };
type Answers = { canAnswer: boolean; items: Record<string, Attendance> };

async function request<T>(url: string, method = "GET", body?: object) {
  try {
    const response = await fetch(url, {
      cache: "no-store",
      method,
      ...(body && { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }),
    });
    const data = (await response.json().catch(() => ({}))) as T & { message?: string };

    return { data, error: response.ok ? null : (data.message ?? "Nepovedlo se to. Zkus to znovu.") };
  } catch {
    return { data: null, error: "Nepovedlo se to, zkontroluj připojení." };
  }
}

// The days from `from` to `to`, both included.
function daysOf(from: string, to: string) {
  const days: string[] = [];

  for (const date = new Date(`${from}T12:00:00Z`); days.length < 62; date.setUTCDate(date.getUTCDate() + 1)) {
    const key = date.toISOString().slice(0, 10);

    if (key > to) {
      break;
    }

    days.push(key);
  }

  return days;
}

// What is the signed-in account's own in the hall's calendar, and who comes to
// the trainings. `username` null: nobody is signed in, nothing is read.
export function usePersonalCalendar(username: string | null) {
  // Kept with whose it is, so that signing out hides it at once.
  const [personal, setPersonal] = useState<(Personal & { username: string }) | null>(null);
  const [answers, setAnswers] = useState<(Answers & { username: string }) | null>(null);
  const [events, setEvents] = useState<SharedEvent[] | null>(null);

  const load = useCallback(async () => {
    if (!username) {
      return;
    }

    const [mine, attendance] = await Promise.all([request<Personal>("/api/kalendar"), request<Answers>("/api/dochazka")]);

    if (mine.data && !mine.error) {
      setPersonal({ ...mine.data, username });
    }

    if (attendance.data && !attendance.error) {
      setAnswers({ ...attendance.data, username });
    }
  }, [username]);

  useEffect(() => {
    const timeout = window.setTimeout(() => void load(), 0);
    const refresh = () => document.visibilityState === "visible" && void load();

    document.addEventListener("visibilitychange", refresh);

    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  const own = personal?.username === username ? personal : null;
  const byDay = useMemo(() => {
    const days = new Map<string, PersonalItem[]>();

    for (const item of own?.items ?? []) {
      for (const day of daysOf(item.dateFrom, item.dateTo)) {
        days.set(day, [...(days.get(day) ?? []), item]);
      }
    }

    return days;
  }, [own]);

  return {
    attendance: answers?.username === username ? answers : null,
    byDay,
    canAdd: own?.canAdd ?? false,
    // What the others added, for "Jdu taky".
    events,
    loadEvents: async () => setEvents((await request<{ events?: SharedEvent[] }>("/api/kalendar/akce")).data?.events ?? []),
    url: own?.url ?? null,

    // null, or what went wrong.
    async answer(bookingId: string, coming: boolean | null) {
      const { data, error } = await request<Answers>("/api/dochazka", "POST", { bookingId, coming });

      if (data && !error && username) {
        setAnswers({ ...data, username });
      }

      return error;
    },

    async changeEvent(method: "DELETE" | "POST", change: EventChange) {
      const { data, error } = await request<{ events?: SharedEvent[]; message?: string }>("/api/kalendar/akce", method, change);

      if (!error) {
        setEvents(data?.events ?? []);
        await load();
      }

      return { error, message: data?.message ?? "" };
    },
  };
}

export type PersonalCalendar = ReturnType<typeof usePersonalCalendar>;
