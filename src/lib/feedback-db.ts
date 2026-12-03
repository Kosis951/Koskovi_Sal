import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/db";

// Problems and ideas people send from the web or the apps (the "?" in the
// profile / Účet). Whoever manages the accounts reads them in Správa.

export type FeedbackKind = "idea" | "problem";

export type Feedback = {
  authorName?: string;
  contact?: string;
  createdAt: string;
  doneAt?: string;
  doneBy?: string;
  id: string;
  kind: FeedbackKind;
  message: string;
  // "web" | "ios" | "android" with the app's version ("ios 1.4 (52)").
  platform?: string;
  status: "done" | "new";
  username?: string;
};

type FeedbackRow = {
  author_name: string | null;
  contact: string | null;
  created_at: string;
  done_at: string | null;
  done_by: string | null;
  id: string;
  kind: FeedbackKind;
  message: string;
  platform: string | null;
  status: "done" | "new";
  username: string | null;
};

// New ones first, then the most recently done.
export function getFeedback(): Feedback[] {
  const rows = getDb()
    .prepare("SELECT * FROM feedback ORDER BY status = 'done', created_at DESC LIMIT 200")
    .all() as FeedbackRow[];

  return rows.map((row) => ({
    authorName: row.author_name ?? undefined,
    contact: row.contact ?? undefined,
    createdAt: row.created_at,
    doneAt: row.done_at ?? undefined,
    doneBy: row.done_by ?? undefined,
    id: row.id,
    kind: row.kind,
    message: row.message,
    platform: row.platform ?? undefined,
    status: row.status,
    username: row.username ?? undefined,
  }));
}

export function addFeedback(input: {
  authorName?: string;
  contact?: string;
  kind: FeedbackKind;
  message: string;
  platform?: string;
  username?: string;
}) {
  const id = randomUUID();

  getDb()
    .prepare(
      `INSERT INTO feedback (id, kind, message, username, author_name, contact, platform, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'new', ?)`,
    )
    .run(
      id,
      input.kind,
      input.message,
      input.username ?? null,
      input.authorName ?? null,
      input.contact ?? null,
      input.platform ?? null,
      new Date().toISOString(),
    );

  return id;
}

export function setFeedbackStatus(id: string, status: "done" | "new", actor: string) {
  const done = status === "done";

  return (
    getDb()
      .prepare("UPDATE feedback SET status = ?, done_at = ?, done_by = ? WHERE id = ?")
      .run(status, done ? new Date().toISOString() : null, done ? actor : null, id).changes > 0
  );
}

export function deleteFeedback(id: string) {
  return getDb().prepare("DELETE FROM feedback WHERE id = ?").run(id).changes > 0;
}
