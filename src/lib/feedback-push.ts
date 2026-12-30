import { getAdminUsers } from "@/lib/admin-users-db";
import { normalizeUsername } from "@/lib/auth";
import type { Feedback } from "@/lib/feedback-db";
import { sendToUsers } from "@/lib/push";

const excerpt = (text: string) => text.replace(/\s+/g, " ").slice(0, 140);

// To the phones of whoever manages the accounts, except the one who wrote it.
export async function notifyFeedbackStaff(id: string, title: string, author: string, message: string, except?: string) {
  const users = await getAdminUsers();
  const skipped = except === undefined ? null : normalizeUsername(except);

  await sendToUsers(
    users
      .filter((user) => user.permissions.users === "manage" && normalizeUsername(user.username) !== skipped)
      .map((user) => user.username),
    { body: `${author}: ${excerpt(message)}`, tag: `feedback-${id}`, title, url: `/admin/napady?zprava=${id}` },
  );
}

// To the phones of the ticket's sender.
export async function notifyFeedbackSender(item: Feedback, title: string, body: string) {
  if (item.username) {
    await sendToUsers([item.username], {
      body: excerpt(body),
      tag: `feedback-${item.id}`,
      title,
      url: `/profil?zprava=${item.id}`,
    });
  }
}
