import type { Permissions } from "@/lib/permissions";

export type AdminRole = "admin" | "manager" | "trainer" | "viewer";

export type AdminSession = {
  authenticated: boolean;
  displayName?: string | null;
  // What the account may do (permissions.ts); checks use `can`.
  permissions?: Permissions | null;
  role?: AdminRole | null;
  // A trainer request from the registration still waits.
  trainerRequest?: "pending" | "declined" | null;
  username?: string | null;
};

// `remember`: "Zůstat přihlášen/a" – the login lasts a year instead of 8 hours.
export async function loginAdmin(username: string, password: string, remember = false) {
  const response = await fetch("/api/auth/login", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ password, remember, username }),
  });

  if (!response.ok) {
    const data = (await response.json()) as { message?: string };

    throw new Error(data.message ?? "Přihlášení se nepodařilo.");
  }

  return response;
}

export async function logoutAdmin() {
  const subscription = "serviceWorker" in navigator
    ? await navigator.serviceWorker.getRegistration()
      .then((registration) => registration?.pushManager?.getSubscription()).catch(() => null)
    : null;
  await fetch("/api/auth/logout", {
    method: "POST",
    ...(subscription && { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subscription }) }),
  });
}

export async function getAdminSession() {
  const response = await fetch("/api/auth/session", { cache: "no-store" });

  return (await response.json()) as AdminSession;
}
