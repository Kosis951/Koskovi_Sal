import { normalizeUsername } from "@/lib/auth";
import { getDb } from "@/lib/db";

// A parent's account also shows the lessons their children have at the camps
// (camp-guests-db.ts); the children need no account. Only the administrator
// sets it: before a camp starts nobody is to look at other people's lessons.

// Account (normalized login name) → the children's names.
export function getChildren() {
  const children = new Map<string, string[]>();

  for (const { account, name } of getDb().prepare("SELECT account, name FROM account_children ORDER BY rowid").all() as Array<{
    account: string;
    name: string;
  }>) {
    children.set(account, [...(children.get(account) ?? []), name]);
  }

  return children;
}

export function setChildren(username: string, names: string[]) {
  const db = getDb();
  const account = normalizeUsername(username);

  db.transaction(() => {
    db.prepare("DELETE FROM account_children WHERE account = ?").run(account);

    for (const name of names) {
      db.prepare("INSERT OR IGNORE INTO account_children (account, name) VALUES (?, ?)").run(account, name);
    }
  })();
}
