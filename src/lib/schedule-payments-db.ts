import { getDb } from "@/lib/db";

// How many of somebody's lessons with a visiting trainer are paid. By the name
// in the schedule (nameKey) and a number, not by the time, so a lesson that
// moves stays paid.

export function getPaid(scheduleId: number) {
  return new Map(
    (getDb().prepare("SELECT name_key, paid FROM schedule_payments WHERE schedule_id = ?").all(scheduleId) as Array<{
      name_key: string;
      paid: number;
    }>).map((row) => [row.name_key, row.paid]),
  );
}

export function setPaid(scheduleId: number, nameKey: string, paid: number, actor: string) {
  if (paid <= 0) {
    getDb().prepare("DELETE FROM schedule_payments WHERE schedule_id = ? AND name_key = ?").run(scheduleId, nameKey);
    return;
  }

  getDb()
    .prepare("INSERT OR REPLACE INTO schedule_payments (schedule_id, name_key, paid, updated_at, updated_by) VALUES (?, ?, ?, ?, ?)")
    .run(scheduleId, nameKey, paid, new Date().toISOString(), actor);
}

// The price of one lesson in whole crowns; null: not set.
export function getLessonPrice(scheduleId: number) {
  const row = getDb().prepare("SELECT lesson_price FROM public_schedule WHERE id = ?").get(scheduleId) as
    | { lesson_price: number | null }
    | undefined;

  return row?.lesson_price ?? null;
}

export function setLessonPrice(scheduleId: number, price: number | null) {
  getDb().prepare("UPDATE public_schedule SET lesson_price = ? WHERE id = ?").run(price, scheduleId);
}

export function deletePaymentsOf(scheduleId: number) {
  getDb().prepare("DELETE FROM schedule_payments WHERE schedule_id = ?").run(scheduleId);
}
