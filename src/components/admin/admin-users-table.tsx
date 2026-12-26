"use client";

import { BellRing, Check, ChevronDown, GraduationCap, KeyRound, Mail, Pencil, Plus, ShieldCheck, Trash2, UserPlus, X } from "lucide-react";
import { useState } from "react";
import { sendJson, useAdminResource } from "@/components/admin/admin-data";
import { UserChildren } from "@/components/admin/user-children";
import { UserPartner } from "@/components/admin/user-partner";
import { Sheet } from "@/components/ui/sheet";
import {
  buttonDanger,
  buttonPrimary,
  buttonSecondary,
  chipClass,
  noticeTone,
} from "@/components/ui/styles";
import type { AdminRole } from "@/lib/admin-auth-client";
import {
  permissionSections,
  rolePermissions,
  type PermissionRole,
  type Permissions,
} from "@/lib/permissions";
import { formatCampDay } from "@/lib/camps";

type AssignableRole = Exclude<AdminRole, "admin">;
export type AdminUser = {
  // Whose lessons at the camps the parent's account shows too.
  children?: string[];
  // Labelled "TK Koškovi": a member of the club.
  clubMember: boolean;
  displayName?: string;
  email?: string;
  firstName?: string;
  isStored: boolean;
  lastName?: string;
  // The other account of the couple, and requests that still wait.
  partner?: { name: string; username: string };
  partnerAsked?: Array<{ name: string; username: string }>;
  permissions: Permissions;
  // The role whose preset the sections match; null: custom sections.
  preset: PermissionRole | null;
  role: AdminRole;
  // From a camp's registration: the last day before it is deleted.
  temporaryUntil?: string;
  trainerRequest?: "pending" | "declined";
  username: string;
};
type TrainerRequest = {
  email?: string;
  firstName?: string;
  lastName?: string;
  requestedAt?: string;
  username: string;
};
export type SaveUser = (
  body: Record<string, unknown>,
  successMessage: string,
  method?: "POST" | "PATCH" | "DELETE",
) => Promise<boolean>;

const noData = { canManage: false, canNotify: false, devices: {} as Record<string, number>, mailOn: false, trainerRequests: [] as TrainerRequest[], users: [] as AdminUser[] };

function pickUsers(data: unknown) {
  const value = data as Partial<typeof noData>;
  return { canManage: value.canManage ?? true, canNotify: value.canNotify ?? false, devices: value.devices ?? {}, mailOn: value.mailOn ?? false, trainerRequests: value.trainerRequests ?? [], users: value.users ?? [] };
}

// For searching without accents.
function fold(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .trim();
}

const requestDate = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", hour: "2-digit", minute: "2-digit", month: "numeric" });

const roleBadge: Record<AdminRole, { className: string; label: string }> = {
  admin: { className: "bg-event text-event-ink", label: "Hlavní správce" },
  manager: { className: "bg-training text-training-ink", label: "Správa sálu" },
  trainer: { className: "bg-free text-free-ink", label: "Trenér" },
  viewer: { className: "bg-subtle text-ink-muted", label: "Tanečník" },
};
const customBadge = { className: "bg-cleanup text-cleanup-ink", label: "Vlastní práva" };

export function AdminUsersTable({
  isCreateOpen,
  onCreateOpenChange,
}: {
  isCreateOpen: boolean;
  onCreateOpenChange: (open: boolean) => void;
}) {
  const { data, isLoading, reload } = useAdminResource("/api/admin-users", pickUsers, noData);
  const { canManage, canNotify, devices, mailOn, trainerRequests, users } = data;
  const [expanded, setExpanded] = useState("");
  const [result, setResult] = useState<{ message: string; ok: boolean } | null>(null);
  const [filter, setFilter] = useState<"all" | "club" | "noEmail" | "noSurname" | "others">("all");
  const [search, setSearch] = useState("");
  const query = fold(search);
  const found = users.filter(
    (user) =>
      !query ||
      fold([user.username, user.displayName, user.firstName, user.lastName, user.email].filter(Boolean).join(" ")).includes(query),
  );
  const inFilter = (user: AdminUser, value: typeof filter) =>
    value === "all" ||
    (value === "club"
      ? user.clubMember
      : value === "noEmail"
        ? !user.email && user.role !== "admin"
        : value === "noSurname"
          ? !user.lastName && user.role !== "admin"
          : !user.clubMember);
  const shown = found.filter((user) => inFilter(user, filter));

  const save: SaveUser = async (body, successMessage, method = "POST") => {
    const response = await sendJson("/api/admin-users", method, body);

    setResult({
      message: response.ok ? successMessage || (response.data.message ?? "Uloženo.") : response.data.message ?? "Uložení se nepovedlo.",
      ok: response.ok,
    });

    if (response.ok) {
      await reload();
    }

    return response.ok;
  };

  return (
    <div className="grid grid-cols-1 gap-3">
      {result ? (
        <p className={`rounded-lg border px-3 py-2 text-sm ${result.ok ? noticeTone.success : noticeTone.error}`}>
          {result.message}
        </p>
      ) : null}

      {trainerRequests.length > 0 ? (
        <section className="overflow-hidden rounded-xl border border-accent bg-surface ring-1 ring-accent">
          <h2 className="flex items-center gap-2 border-b border-line bg-subtle px-4 py-2.5 text-sm font-black">
            <GraduationCap size={16} />
            Žádosti o trenérský účet ({trainerRequests.length})
          </h2>
          <ul className="divide-y divide-line">
            {trainerRequests.map((request) => (
              <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3" key={request.username}>
                <div className="min-w-0">
                  <p className="font-semibold text-ink">
                    {[request.firstName, request.lastName].filter(Boolean).join(" ") || request.username}
                  </p>
                  <p className="text-xs text-ink-soft">
                    {request.username}
                    {request.email ? ` · ${request.email}` : ""}
                    {request.requestedAt ? ` · ${requestDate.format(new Date(request.requestedAt))}` : ""}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    className={buttonSecondary}
                    onClick={() =>
                      void save({ trainerRequest: "decline", username: request.username }, `Žádost ${request.username} je zamítnutá.`, "PATCH")
                    }
                    type="button"
                  >
                    <X size={15} />
                    Zamítnout
                  </button>
                  <button
                    className={buttonPrimary}
                    onClick={() =>
                      void save({ trainerRequest: "approve", username: request.username }, `${request.username} je teď trenér.`, "PATCH")
                    }
                    type="button"
                  >
                    <Check size={15} />
                    Schválit
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ["all", "Všichni"],
            ["club", "TK Koškovi"],
            ["others", "Bez označení"],
            ["noEmail", "Bez e-mailu"],
            ["noSurname", "Bez příjmení"],
          ] as const
        ).map(([value, label]) => (
          <button
            aria-pressed={filter === value}
            className={chipClass(filter === value)}
            key={value}
            onClick={() => setFilter(value)}
            type="button"
          >
            {label} ({found.filter((user) => inFilter(user, value)).length})
          </button>
        ))}
        <input
          aria-label="Hledat uživatele"
          className="field-input min-w-40 flex-1"
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Hledat jméno nebo e-mail"
          type="search"
          value={search}
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        <div className="hidden grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_40px] gap-3 border-b border-line bg-subtle px-4 py-2 pr-[8.5rem] text-xs font-semibold uppercase text-ink-muted md:grid">
          <span>Uživatel</span>
          <span>Práva</span>
          <span>Heslo</span>
          <span />
        </div>
        {isLoading ? <p className="px-4 py-6 text-sm text-ink-muted">Načítám…</p> : null}
        {!isLoading && shown.length === 0 ? (
          <p className="px-4 py-6 text-sm text-ink-muted">
            {filter === "others" && !query
              ? "Všichni mají označení TK Koškovi."
              : filter === "noEmail" && !query
                ? "Všichni mají vyplněný e-mail."
                : filter === "noSurname" && !query
                  ? "Všichni mají vyplněné příjmení."
                  : "Nikdo takový."}
          </p>
        ) : null}
        <ul className="divide-y divide-line">
          {shown.map((user) => (
            <UserRow
              canManage={canManage}
              canNotify={canNotify}
              devices={devices[user.username.trim().toLocaleLowerCase("cs-CZ")] ?? 0}
              isExpanded={expanded === user.username}
              mailOn={mailOn}
              key={user.username}
              onSave={save}
              onToggle={() =>
                setExpanded((current) => (current === user.username ? "" : user.username))
              }
              user={user}
              users={users}
            />
          ))}
        </ul>
      </div>
      {mailOn ? <TestMail /> : null}
      <p className="text-xs text-ink-soft">
        Každý účet má práva po sekcích: kalendář sálu, lekce, rozpis, uživatelé, přehled a historie.
        Předvolby: tanečník vidí vše a objednává lekce, trenér má vlastní kalendář lekcí a přidává své
        akce do sálu, správa sálu upravuje kalendář sálu i rozpis. Kalendář sálu a rozpis vidí i
        nepřihlášení, trenéry a jejich časy jen přihlášení. Označení TK Koškovi mají členové klubu –
        soustředění se dá zveřejnit nejdřív jen jim.
      </p>

      <Sheet onClose={() => onCreateOpenChange(false)} open={isCreateOpen} title="Nový uživatel">
        <NewUserForm
          onCreate={async (body) => {
            if (await save(body, `Uživatel ${String(body.username)} je vytvořený.`)) {
              onCreateOpenChange(false);
            }
          }}
        />
      </Sheet>
    </div>
  );
}

// Whether e-mails get out (Resend).
function TestMail() {
  const [to, setTo] = useState("");
  const [result, setResult] = useState<{ message: string; ok: boolean } | null>(null);

  return (
    <form
      className="flex flex-wrap items-end gap-2 rounded-xl border border-line bg-surface p-3"
      onSubmit={async (event) => {
        event.preventDefault();
        const response = await sendJson("/api/admin-users/zkusebni-email", "POST", { to });

        setResult({ message: response.data.message ?? "Nepovedlo se.", ok: response.ok });
      }}
    >
      <label className="field-label min-w-48 flex-1">
        Zkušební e-mail na adresu
        <input className="field-input mt-1 min-h-10" onChange={(event) => setTo(event.target.value)} required type="email" value={to} />
      </label>
      <button className={buttonSecondary} type="submit">
        <Mail size={15} />
        Poslat
      </button>
      {result ? <p className={`w-full rounded-lg border px-3 py-2 text-sm ${result.ok ? noticeTone.success : noticeTone.error}`}>{result.message}</p> : null}
    </form>
  );
}

function UserRow({
  canManage,
  canNotify,
  devices,
  isExpanded,
  mailOn,
  onSave,
  onToggle,
  user,
  users,
}: {
  canManage: boolean;
  canNotify: boolean;
  devices: number;
  isExpanded: boolean;
  mailOn: boolean;
  onSave: SaveUser;
  onToggle: () => void;
  user: AdminUser;
  users: AdminUser[];
}) {
  const badge = user.role === "admin" ? roleBadge.admin : user.preset ? roleBadge[user.preset] : customBadge;
  const fullName = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.displayName;

  return (
    <li>
      <div className="flex items-center">
        <button
          aria-expanded={isExpanded}
          className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-left transition hover:bg-subtle md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_40px]"
          onClick={onToggle}
          type="button"
        >
          <span className="flex min-w-0 items-center gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-semibold uppercase text-brand">
              {user.username.slice(0, 1)}
            </span>
            <span className="min-w-0">
              <span className="block truncate font-semibold text-ink">{user.username}</span>
              <span className="block truncate text-xs text-ink-soft">
                {fullName && fullName !== user.username ? `${fullName} · ` : ""}
                <span className="md:hidden">{badge.label}</span>
                {user.trainerRequest === "pending" ? " · žádá o trenéra" : ""}
              </span>
              {user.temporaryUntil ? (
                <span className="block text-xs font-semibold text-cleanup-ink">
                  dočasný, smaže se po {formatCampDay(user.temporaryUntil)}
                </span>
              ) : null}
              {user.partner ? <span className="block truncate text-xs text-ink-muted">v páru: {user.partner.name}</span> : null}
              {user.children?.length ? <span className="block truncate text-xs text-ink-muted">děti: {user.children.join(", ")}</span> : null}
              {user.role !== "admin" && canManage && !user.lastName ? (
                <span className="block text-xs font-semibold text-cleanup-ink">bez příjmení</span>
              ) : null}
              {user.role === "admin" || !canManage ? null : user.email ? (
                <span className="block truncate text-xs text-ink-muted">{user.email}</span>
              ) : (
                <span className="block text-xs font-semibold text-cleanup-ink">bez e-mailu</span>
              )}
            </span>
          </span>
          <span className="hidden md:block">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}>
              {badge.label}
            </span>
          </span>
          <span className="hidden truncate text-sm text-ink-muted md:block">
            {user.isStored ? "Nastavené ve správě" : "Z konfigurace serveru"}
          </span>
          <span className="flex justify-end text-ink-soft">
            {isExpanded ? <ChevronDown className="rotate-180" size={16} /> : <Pencil size={15} />}
          </span>
        </button>
        <button
          aria-label={`Označení TK Koškovi: ${user.username}`}
          aria-pressed={user.clubMember}
          disabled={!canManage}
          className={`mr-3 inline-flex h-8 shrink-0 items-center gap-1 rounded-full border px-2.5 text-xs font-semibold transition ${
            user.clubMember
              ? "border-accent bg-accent text-white"
              : "border-dashed border-line-strong text-ink-soft hover:border-accent hover:text-ink"
          }`}
          onClick={() =>
            void onSave(
              { clubMember: !user.clubMember, username: user.username },
              user.clubMember
                ? `${user.username} už nemá označení TK Koškovi.`
                : `${user.username} má označení TK Koškovi.`,
              "PATCH",
            )
          }
          title={user.clubMember ? "Člen TK Koškovi – klepnutím odebereš" : "Označit jako člena TK Koškovi"}
          type="button"
        >
          {user.clubMember ? <Check size={13} /> : <Plus size={13} />}
          TK<span className="hidden sm:inline">Koškovi</span>
        </button>
      </div>
      {isExpanded && canManage ? <UserEditor canNotify={canNotify} devices={devices} mailOn={mailOn} onSave={onSave} user={user} users={users} /> : null}
    </li>
  );
}

function UserEditor({
  canNotify,
  devices,
  mailOn,
  onSave,
  user,
  users,
}: {
  canNotify: boolean;
  devices: number;
  mailOn: boolean;
  onSave: SaveUser;
  user: AdminUser;
  users: AdminUser[];
}) {
  const isAdmin = user.role === "admin";
  const [email, setEmail] = useState(user.email ?? "");
  const [firstName, setFirstName] = useState(user.firstName ?? "");
  const [lastName, setLastName] = useState(user.lastName ?? "");
  const isNameChanged = firstName.trim() !== (user.firstName ?? "") || lastName.trim() !== (user.lastName ?? "");
  const [linkResult, setLinkResult] = useState<{ message: string; ok: boolean } | null>(null);
  const [role, setRole] = useState<AssignableRole>(isAdmin ? "manager" : (user.role as AssignableRole));
  const [permissions, setPermissions] = useState<Permissions>(user.permissions);
  const [password, setPassword] = useState("");
  const isChanged =
    role !== user.role || permissionSections.some((section) => permissions[section.key] !== user.permissions[section.key]);

  return (
    <div className="grid grid-cols-1 gap-4 border-t border-line bg-subtle px-4 py-4 md:grid-cols-2">
      <form
        className="grid content-start gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void onSave({ permissions, role, username: user.username }, `Práva uživatele ${user.username} jsou uložená.`, "PATCH");
        }}
      >
        {isAdmin ? (
          <p className="flex items-center gap-2 text-sm text-ink-muted">
            <ShieldCheck size={16} />
            Hlavní správce smí všechno, jeho práva měnit nejde.
          </p>
        ) : (
          <>
            <RoleSelect
              onChange={(next) => {
                setRole(next);
                // The preset fills in the sections; they can be changed after.
                setPermissions(rolePermissions(next));
              }}
              value={role}
            />
            <div className="grid gap-2 rounded-lg border border-line bg-surface p-3">
              {permissionSections.map((section) => (
                <label className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] items-center gap-3 text-sm" key={section.key}>
                  <span className="font-semibold text-ink">{section.label}</span>
                  <select
                    className="field-input min-h-9"
                    onChange={(event) => setPermissions((current) => ({ ...current, [section.key]: event.target.value }))}
                    value={permissions[section.key]}
                  >
                    {section.options.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <button className={buttonPrimary} disabled={!isChanged} type="submit">
              Uložit práva
            </button>
          </>
        )}
      </form>
      <form
        className="grid content-start gap-3"
        onSubmit={async (event) => {
          event.preventDefault();

          if (
            await onSave(
              { password, username: user.username },
              `Heslo pro ${user.username} je nastavené. Jeho přihlášená zařízení byla odhlášena.`,
            )
          ) {
            setPassword("");
          }
        }}
      >
        <label className="field-label">
          Nové heslo
          <input
            autoComplete="new-password"
            className="field-input mt-1 min-h-10"
            minLength={8}
            onChange={(event) => setPassword(event.target.value)}
            required
            type="password"
            value={password}
          />
        </label>
        <button className={buttonSecondary} type="submit">
          <KeyRound size={15} />
          Nastavit heslo
        </button>
      </form>
      <form
        className="grid content-start gap-3 md:col-span-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          const name = [firstName.trim(), lastName.trim()].filter(Boolean).join(" ");

          void onSave(
            { firstName: firstName.trim(), lastName: lastName.trim(), username: user.username },
            name ? `${user.username}: jméno ${name} je uložené.` : `${user.username} už nemá vyplněné jméno.`,
            "PATCH",
          );
        }}
      >
        <label className="field-label">
          Jméno
          <input
            autoComplete="off"
            className="field-input mt-1 min-h-10"
            maxLength={60}
            onChange={(event) => setFirstName(event.target.value)}
            value={firstName}
          />
        </label>
        <label className="field-label">
          Příjmení
          <input
            autoComplete="off"
            className="field-input mt-1 min-h-10"
            maxLength={60}
            onChange={(event) => setLastName(event.target.value)}
            value={lastName}
          />
        </label>
        <button className={buttonSecondary} disabled={!isNameChanged} type="submit">
          Uložit jméno
        </button>
        {user.displayName && !user.lastName ? (
          <p className="text-xs text-ink-soft md:col-span-3">Zobrazované jméno v profilu: {user.displayName}</p>
        ) : null}
      </form>
      <UserPartner onSave={onSave} user={user} users={users} />
      <UserChildren key={user.children?.join()} onSave={onSave} user={user} />
      {isAdmin ? null : (
        <form
          className="grid content-start gap-3 md:col-span-2 md:grid-cols-[minmax(0,1fr)_auto_auto] md:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            void onSave(
              { email: email.trim(), username: user.username },
              email.trim() ? `E-mail uživatele ${user.username} je uložený.` : `${user.username} už nemá e-mail.`,
              "PATCH",
            );
          }}
        >
          <label className="field-label">
            E-mail
            <input
              className="field-input mt-1 min-h-10"
              maxLength={120}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="jana@seznam.cz"
              type="email"
              value={email}
            />
          </label>
          <button className={buttonSecondary} disabled={email.trim() === (user.email ?? "")} type="submit">
            Uložit e-mail
          </button>
          <button
            className={buttonSecondary}
            disabled={!mailOn || !user.email}
            onClick={async () => {
              const response = await sendJson("/api/admin-users/odkaz", "POST", { username: user.username });

              setLinkResult({ message: response.data.message ?? "Nepovedlo se.", ok: response.ok });
            }}
            title={!mailOn ? "Posílání e-mailů není na serveru zapnuté" : !user.email ? "Účet nemá e-mail" : undefined}
            type="button"
          >
            <Mail size={15} />
            Poslat odkaz na nové heslo
          </button>
          {linkResult ? (
            <p className={`rounded-lg border px-3 py-2 text-sm md:col-span-3 ${linkResult.ok ? noticeTone.success : noticeTone.error}`}>
              {linkResult.message}
            </p>
          ) : !mailOn ? (
            <p className="text-xs text-ink-soft md:col-span-3">
              Odkaz na nové heslo e-mailem půjde poslat, až bude na serveru zapnuté posílání e-mailů (Resend).
            </p>
          ) : null}
        </form>
      )}
      {canNotify ? <SendNotification devices={devices} username={user.username} /> : null}
      {isAdmin ? null : (
        <div className="flex items-center justify-between gap-3 border-t border-line pt-3 md:col-span-2">
          <p className="text-xs text-ink-soft">
            Smazaný účet se hned odhlásí a už se nepřihlásí. Obnovit ho jde nastavením
            nového hesla přes „Nový uživatel“ se stejným jménem.
          </p>
          <button
            className={`${buttonDanger} shrink-0`}
            onClick={() => {
              if (window.confirm(`Opravdu smazat uživatele „${user.username}“?`)) {
                void onSave(
                  { username: user.username },
                  `Uživatel ${user.username} je smazaný.`,
                  "DELETE",
                );
              }
            }}
            type="button"
          >
            <Trash2 size={15} />
            Smazat uživatele
          </button>
        </div>
      )}
    </div>
  );
}

// A notification to this one account's phones (its iPhone or Android app).
function SendNotification({ devices, username }: { devices: number; username: string }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [result, setResult] = useState<{ message: string; ok: boolean } | null>(null);

  return (
    <form
      className="grid content-start gap-3 border-t border-line pt-3 md:col-span-2"
      onSubmit={async (event) => {
        event.preventDefault();
        setIsSending(true);
        const response = await sendJson("/api/admin-users/upozorneni", "POST", { body, title, username });

        setIsSending(false);
        setResult({ message: response.data.message ?? "Nepovedlo se.", ok: response.ok });

        if (response.ok) {
          setBody("");
        }
      }}
    >
      <p className="flex items-center gap-2 text-sm font-semibold text-ink">
        <BellRing size={16} />
        Poslat upozornění jen tomuto účtu
      </p>
      <label className="field-label">
        Nadpis
        <input
          className="field-input mt-1 min-h-10"
          maxLength={80}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="TK Koškovi"
          value={title}
        />
      </label>
      <label className="field-label">
        Text
        <textarea
          className="field-input mt-1 min-h-20"
          maxLength={300}
          onChange={(event) => setBody(event.target.value)}
          required
          value={body}
        />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className={`text-xs ${devices > 0 ? "text-ink-soft" : "font-semibold text-cleanup-ink"}`}>
          {devices > 0
            ? `Připojené telefony: ${devices}. Přijde do aplikace, kde je účet přihlášený.`
            : "Zatím žádný připojený telefon: připojí se, až otevře aplikaci přihlášený/á s povolenými upozorněními."}
        </p>
        <button className={buttonSecondary} disabled={isSending || !body.trim()} type="submit">
          <BellRing size={15} />
          {isSending ? "Posílám…" : "Poslat upozornění"}
        </button>
      </div>
      {result ? (
        <p className={`rounded-lg border px-3 py-2 text-sm ${result.ok ? noticeTone.success : noticeTone.error}`}>{result.message}</p>
      ) : null}
    </form>
  );
}

function NewUserForm({ onCreate }: { onCreate: (body: Record<string, unknown>) => Promise<void> }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<AssignableRole>("manager");
  const [isSaving, setIsSaving] = useState(false);

  return (
    <form
      className="grid grid-cols-1 gap-3"
      onSubmit={async (event) => {
        event.preventDefault();
        setIsSaving(true);

        try {
          await onCreate({ password, role, username });
        } finally {
          setIsSaving(false);
        }
      }}
    >
      <label className="field-label">
        Jméno uživatele
        <input
          autoComplete="off"
          autoFocus
          className="field-input mt-1"
          maxLength={60}
          onChange={(event) => setUsername(event.target.value)}
          required
          value={username}
        />
      </label>
      <label className="field-label">
        Heslo
        <input
          autoComplete="new-password"
          className="field-input mt-1"
          minLength={8}
          onChange={(event) => setPassword(event.target.value)}
          required
          type="password"
          value={password}
        />
        <span className="mt-1 block text-xs font-normal text-ink-soft">Alespoň 8 znaků.</span>
      </label>
      <RoleSelect onChange={setRole} value={role} />
      <button className={`${buttonPrimary} h-11`} disabled={isSaving} type="submit">
        <UserPlus size={16} />
        {isSaving ? "Ukládám…" : "Vytvořit uživatele"}
      </button>
    </form>
  );
}

function RoleSelect({
  onChange,
  value,
}: {
  onChange: (role: AssignableRole) => void;
  value: AssignableRole;
}) {
  return (
    <label className="field-label">
      Předvolba
      <select
        className="field-input mt-1 min-h-10"
        onChange={(event) => onChange(event.target.value as AssignableRole)}
        value={value}
      >
        <option value="viewer">Tanečník</option>
        <option value="trainer">Trenér (vlastní kalendář lekcí)</option>
        <option value="manager">Správa sálu</option>
      </select>
    </label>
  );
}
