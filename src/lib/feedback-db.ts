import { randomUUID } from "node:crypto";
import { normalizeUsername } from "@/lib/auth";
import { getDb } from "@/lib/db";

// Problems and ideas people send from the web or the apps (the "?" in the
// profile / Účet). Each is a ticket: whoever manages the accounts gives it a
// priority in Správa and writes with its sender in a chat. Those sent without
// an account have no chat, only the contact.

export type FeedbackKind = "idea" | "problem";
export const feedbackPriorities = ["high", "normal", "low"] as const;
export type FeedbackPriority = (typeof feedbackPriorities)[number];

export type Feedback = {
  authorName?: string;
  // Open and the last word is the sender's.
  awaitsReply: boolean;
  contact?: string;
  createdAt: string;
  doneAt?: string;
  doneBy?: string;
  id: string;
  kind: FeedbackKind;
  // The last message, or when it was sent.
  lastAt: string;
  message: string;
  // How many messages the chat has (without the first one).
  messageCount: number;
  // "web" | "ios" | "android" with the app's version ("ios 1.4 (52)").
  platform?: string;
  // Only for the managers.
  priority: FeedbackPriority;
  status: "done" | "new";
  // Something the managers have not opened yet.
  unread: boolean;
  username?: string;
};

// What its sender sees: no priority.
export type MyFeedback = Pick<
  Feedback,
  "createdAt" | "id" | "kind" | "lastAt" | "message" | "messageCount" | "status" | "unread"
>;

export type FeedbackMessage = {
  authorName: string;
  createdAt: string;
  fromStaff: boolean;
  id: string;
  message: string;
  // Written by the account that reads it.
  mine: boolean;
};

type FeedbackRow = {
  author_name: string | null;
  contact: string | null;
  created_at: string;
  done_at: string | null;
  done_by: string | null;
  id: string;
  kind: FeedbackKind;
  last_staff_at: string | null;
  last_user_at: string | null;
  message: string;
  message_count: number;
  platform: string | null;
  priority: FeedbackPriority;
  staff_read_at: string | null;
  status: "done" | "new";
  user_read_at: string | null;
  username: string | null;
};

const selectFeedback = `
  SELECT feedback.*,
    (SELECT COUNT(*) FROM feedback_messages WHERE feedback_id = feedback.id) AS message_count,
    (SELECT MAX(created_at) FROM feedback_messages WHERE feedback_id = feedback.id AND from_staff = 1) AS last_staff_at,
    (SELECT MAX(created_at) FROM feedback_messages WHERE feedback_id = feedback.id AND from_staff = 0) AS last_user_at
  FROM feedback`;

function toFeedback(row: FeedbackRow): Feedback {
  const lastUserAt = row.last_user_at ?? row.created_at;
  const lastStaffAt = row.last_staff_at ?? "";

  return {
    authorName: row.author_name ?? undefined,
    awaitsReply: row.status === "new" && lastUserAt > lastStaffAt,
    contact: row.contact ?? undefined,
    createdAt: row.created_at,
    doneAt: row.done_at ?? undefined,
    doneBy: row.done_by ?? undefined,
    id: row.id,
    kind: row.kind,
    lastAt: lastUserAt > lastStaffAt ? lastUserAt : lastStaffAt,
    message: row.message,
    messageCount: row.message_count,
    platform: row.platform ?? undefined,
    priority: row.priority,
    status: row.status,
    unread: lastUserAt > (row.staff_read_at ?? ""),
    username: row.username ?? undefined,
  };
}

const priorityOrder = (item: Feedback) => feedbackPriorities.indexOf(item.priority);

// Open ones first by their priority, then the latest word; the done ones by
// the latest word alone.
export function getFeedback(): Feedback[] {
  const rows = getDb()
    .prepare(`${selectFeedback} ORDER BY status = 'done', created_at DESC LIMIT 500`)
    .all() as FeedbackRow[];

  return rows.map(toFeedback).sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === "done" ? 1 : -1;
    }

    return (a.status === "new" ? priorityOrder(a) - priorityOrder(b) : 0) || b.lastAt.localeCompare(a.lastAt);
  });
}

export function findFeedback(id: string): Feedback | null {
  const row = getDb().prepare(`${selectFeedback} WHERE id = ?`).get(id) as FeedbackRow | undefined;

  return row ? toFeedback(row) : null;
}

export function isFeedbackOwner(item: Pick<Feedback, "username">, username: string) {
  return item.username !== undefined && normalizeUsername(item.username) === normalizeUsername(username);
}

// The tickets an account sent, open ones first.
export function getMyFeedback(username: string): MyFeedback[] {
  const rows = getDb().prepare(`${selectFeedback} WHERE username IS NOT NULL`).all() as FeedbackRow[];

  return rows
    .filter((row) => isFeedbackOwner({ username: row.username ?? undefined }, username))
    .map((row) => ({ ...toFeedback(row), unread: (row.last_staff_at ?? "") > (row.user_read_at ?? "") }))
    .sort((a, b) => (a.status === b.status ? b.lastAt.localeCompare(a.lastAt) : a.status === "done" ? 1 : -1))
    .map(({ createdAt, id, kind, lastAt, message, messageCount, status, unread }) => ({
      createdAt,
      id,
      kind,
      lastAt,
      message,
      messageCount,
      status,
      unread,
    }));
}

export function countUnreadFeedback() {
  return getFeedback().filter((item) => item.unread).length;
}

export function getFeedbackMessages(id: string, reader: string): FeedbackMessage[] {
  const rows = getDb()
    .prepare("SELECT * FROM feedback_messages WHERE feedback_id = ? ORDER BY created_at, rowid")
    .all(id) as Array<{
    author: string;
    author_name: string;
    created_at: string;
    from_staff: number;
    id: string;
    message: string;
  }>;

  return rows.map((row) => ({
    authorName: row.author_name,
    createdAt: row.created_at,
    fromStaff: row.from_staff === 1,
    id: row.id,
    message: row.message,
    mine: row.author === normalizeUsername(reader),
  }));
}

export function markFeedbackRead(id: string, side: "staff" | "user") {
  getDb()
    .prepare(`UPDATE feedback SET ${side === "staff" ? "staff_read_at" : "user_read_at"} = ? WHERE id = ?`)
    .run(new Date().toISOString(), id);
}

// A message of the sender opens a done ticket again.
export function addFeedbackMessage(input: {
  author: string;
  authorName: string;
  feedbackId: string;
  fromStaff: boolean;
  message: string;
}) {
  const db = getDb();

  db.transaction(() => {
    db.prepare(
      `INSERT INTO feedback_messages (id, feedback_id, author, author_name, from_staff, message, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      randomUUID(),
      input.feedbackId,
      normalizeUsername(input.author),
      input.authorName,
      input.fromStaff ? 1 : 0,
      input.message,
      new Date().toISOString(),
    );
    markFeedbackRead(input.feedbackId, input.fromStaff ? "staff" : "user");

    if (!input.fromStaff) {
      db.prepare("UPDATE feedback SET status = 'new', done_at = NULL, done_by = NULL WHERE id = ?").run(input.feedbackId);
    }
  })();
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

export function setFeedbackPriority(id: string, priority: FeedbackPriority) {
  return getDb().prepare("UPDATE feedback SET priority = ? WHERE id = ?").run(priority, id).changes > 0;
}

export function deleteFeedback(id: string) {
  return getDb().prepare("DELETE FROM feedback WHERE id = ?").run(id).changes > 0;
}
