"use client";

import {
  CalendarDays,
  ClipboardList,
  History,
  LayoutDashboard,
  Lightbulb,
  Mail,
  Palmtree,
  Repeat,
  Tent,
  ShieldAlert,
  Users,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { LoginForm } from "@/components/dashboard/login-form";
import { AppHeader } from "@/components/ui/app-header";
import { NavDropdown } from "@/components/ui/nav-dropdown";
import { PasswordChangeForm } from "@/components/ui/password-change-form";
import { Sheet } from "@/components/ui/sheet";
import {
  getAdminSession,
  loginAdmin,
  logoutAdmin,
  type AdminRole,
} from "@/lib/admin-auth-client";
import { can, type Permissions } from "@/lib/permissions";

export type AdminSection =
  | "overview"
  | "bookings"
  | "trainings"
  | "holidays"
  | "schedule"
  | "camps"
  | "users"
  | "feedback"
  | "mails"
  | "history";

type AdminAccess = { permissions: Permissions; role: AdminRole; username: string };

// Which sections of Správa an account sees (permissions.ts).
const sectionAllowed: Record<AdminSection, (access: AdminAccess) => boolean> = {
  bookings: can.manageHall,
  camps: can.manageCamps,
  feedback: can.manageUsers,
  history: can.seeStats,
  holidays: can.manageHall,
  mails: can.manageUsers,
  overview: can.seeStats,
  schedule: can.editSchedule,
  trainings: can.manageHall,
  users: can.seeUsers,
};

const AdminAccessContext = createContext<AdminAccess | null>(null);

export function useAdminAccess() {
  const access = useContext(AdminAccessContext);

  if (!access) {
    throw new Error("useAdminAccess must be used inside AdminLayout.");
  }

  return access;
}

const navItems: Array<{
  href: string;
  icon: LucideIcon;
  label: string;
  section: AdminSection;
}> = [
  { href: "/admin", icon: LayoutDashboard, label: "Přehled", section: "overview" },
  { href: "/admin/akce", icon: CalendarDays, label: "Akce", section: "bookings" },
  { href: "/admin/treninky", icon: Repeat, label: "Tréninky", section: "trainings" },
  { href: "/admin/prazdniny", icon: Palmtree, label: "Prázdniny", section: "holidays" },
  { href: "/admin/rozpis", icon: ClipboardList, label: "Rozpis", section: "schedule" },
  { href: "/admin/soustredeni", icon: Tent, label: "Soustředění", section: "camps" },
  { href: "/admin/users", icon: Users, label: "Uživatelé", section: "users" },
  { href: "/admin/napady", icon: Lightbulb, label: "Nápady", section: "feedback" },
  { href: "/admin/maily", icon: Mail, label: "Maily", section: "mails" },
  { href: "/admin/historie", icon: History, label: "Historie", section: "history" },
];

// Shell of every administration page: header, section navigation and the
// login / permission gate. Pages render inside once access is confirmed.
export function AdminLayout({
  actions,
  children,
  description,
  section,
  title,
}: {
  actions?: ReactNode;
  children: ReactNode;
  description?: string;
  section: AdminSection;
  title: string;
}) {
  const [access, setAccess] = useState<AdminAccess | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isPasswordOpen, setIsPasswordOpen] = useState(false);

  const loadSession = useCallback(async () => {
    const session = await getAdminSession();

    setAccess(
      session.authenticated && session.username && session.role && session.permissions
        ? { permissions: session.permissions, role: session.role, username: session.username }
        : null,
    );
    setIsLoading(false);
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      void loadSession();
    }, 0);

    return () => window.clearTimeout(timeout);
  }, [loadSession]);

  async function login(username: string, password: string, remember: boolean) {
    try {
      await loginAdmin(username, password, remember);
    } catch (error) {
      return error instanceof Error ? error.message : "Přihlášení se nepodařilo.";
    }

    await loadSession();

    return null;
  }

  async function logout() {
    await logoutAdmin();
    setAccess(null);
  }

  const canManage = can.administer(access);
  const hasAccess = Boolean(access) && sectionAllowed[section](access!);
  const visibleNavItems = access ? navItems.filter((item) => sectionAllowed[item.section](access)) : [];
  // Where an account without this section goes instead.
  const firstAllowed = visibleNavItems[0]?.href;

  return (
    <div className="min-h-screen bg-page text-ink">
      <AppHeader
        activeTab="admin"
        onChangePassword={() => setIsPasswordOpen(true)}
        onLogout={logout}
        session={access}
      />

      {isLoading ? (
        <div className="mx-auto max-w-md px-4 py-16 text-center text-ink-muted">Načítám…</div>
      ) : !access ? (
        <div className="mx-auto max-w-sm px-4 py-12">
          <div className="rounded-xl border border-line bg-surface p-5">
            <h1 className="text-xl font-black">Přihlášení do správy</h1>
            <p className="mb-4 mt-1 text-sm text-ink-muted">
              Správa je dostupná jen přihlášeným správcům sálu.
            </p>
            <LoginForm onLogin={login} />
          </div>
        </div>
      ) : !hasAccess ? (
        <div className="mx-auto max-w-md px-4 py-12">
          <div className="rounded-xl border border-line bg-surface p-6 text-center">
            <ShieldAlert className="mx-auto text-ink-muted" size={28} />
            <h1 className="mt-3 text-xl font-black">Sem nemáš přístup</h1>
            <p className="mt-1 text-sm text-ink-muted">
              {canManage
                ? "Tahle sekce pro tvůj účet není. O přístup požádej hlavního správce."
                : `Účet ${access.username} do správy nemá přístup.`}
            </p>
            <Link
              className="mt-5 inline-flex h-10 items-center justify-center rounded-md bg-brand px-4 text-sm font-semibold text-on-brand transition hover:bg-brand-hover"
              href={canManage && firstAllowed ? firstAllowed : "/"}
            >
              {canManage && firstAllowed ? "Do správy" : "Zpět na kalendář"}
            </Link>
          </div>
        </div>
      ) : (
        <div className="mx-auto grid max-w-[1400px] grid-cols-1 gap-4 px-4 py-4 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-6 lg:px-6 lg:py-6">
          {/* Below 1024px the sections are a dropdown, next to it a sidebar. */}
          <NavDropdown
            className="lg:hidden"
            items={visibleNavItems.map(({ href, icon, label, section: itemSection }) => ({
              active: itemSection === section,
              href,
              icon,
              label,
            }))}
            tone="surface"
          />
          <nav className="flex flex-col gap-1 max-lg:hidden lg:sticky lg:top-[calc(var(--app-header-h)+1rem)] lg:self-start">
            {visibleNavItems.map(({ href, icon: Icon, label, section: itemSection }) => {
              const isActive = itemSection === section;

              return (
                <Link
                  aria-current={isActive ? "page" : undefined}
                  className={`inline-flex h-10 shrink-0 items-center gap-2.5 rounded-lg px-3 text-sm font-semibold transition ${
                    isActive
                      ? "bg-brand text-on-brand"
                      : "text-ink-muted hover:bg-subtle hover:text-ink"
                  }`}
                  href={href}
                  key={href}
                >
                  <Icon size={17} />
                  {label}
                </Link>
              );
            })}
          </nav>

          <main className="min-w-0">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="text-2xl font-black text-ink">{title}</h1>
                {description ? (
                  <p className="mt-1 max-w-2xl text-sm text-ink-muted">{description}</p>
                ) : null}
              </div>
              {actions}
            </div>
            <AdminAccessContext.Provider value={access}>{children}</AdminAccessContext.Provider>
          </main>
        </div>
      )}

      <Sheet
        onClose={() => setIsPasswordOpen(false)}
        open={isPasswordOpen}
        title="Změna hesla"
      >
        <PasswordChangeForm />
      </Sheet>
    </div>
  );
}
