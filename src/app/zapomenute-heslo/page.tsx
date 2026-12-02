import type { Metadata } from "next";
import { ForgotPasswordPage } from "@/components/auth/password-reset-pages";

export const metadata: Metadata = { title: "Zapomenuté heslo | Koškovi" };

export default function Page() {
  return <ForgotPasswordPage />;
}
