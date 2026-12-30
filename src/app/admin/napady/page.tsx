import { AdminFeedbackPage } from "@/components/admin/admin-pages";

// ?zprava=<id> opens the ticket's chat.
export default async function Page({ searchParams }: { searchParams: Promise<{ zprava?: string | string[] }> }) {
  const { zprava } = await searchParams;

  return <AdminFeedbackPage open={typeof zprava === "string" ? zprava : null} />;
}
