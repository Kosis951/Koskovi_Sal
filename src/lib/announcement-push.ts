import { announcementHref, type Announcement } from "@/lib/announcements";
import { sendToTopic } from "@/lib/push";

const maxPushBodyLength = 180;

export const pushLimitMessage = "Za poslední hodinu už šlo moc upozornění.";

// Sends an announcement to the phones (when it is added, or again later as a
// reminder), to whom it is for. Sending takes a while; it runs on its own.
export function notifyAnnouncement(announcement: Announcement) {
  const body =
    announcement.body.length > maxPushBodyLength
      ? `${announcement.body.slice(0, maxPushBodyLength - 1).trimEnd()}…`
      : announcement.body;

  void sendToTopic(
    "news",
    {
      body: announcement.poll
        ? `${body ? `${body}\n` : ""}Hlasuj v Info: ${announcement.poll.options.join(" / ")}`
        : body || "Podrobnosti najdeš v Info.",
      tag: `news-${announcement.id}`,
      title: announcement.title,
      // A vote is answered in Info, a link's button is there too.
      url: announcement.poll || announcement.link ? "/info" : announcementHref(announcement.kind),
    },
    { clubOnly: announcement.audience === "club", membersOnly: announcement.audience !== "all" },
  ).catch((error) => console.error("[push] oznámení se nepodařilo rozeslat:", error));
}
