import { NextRequest, NextResponse } from "next/server";
import { requireUserManager, requireUserViewer } from "@/lib/api-auth";
import { logAdminAction } from "@/lib/audit-log";
import { can } from "@/lib/permissions";
import { createNameLookup, getAdminRole, getPermissions, isMainAdmin, listAdminUsernames, normalizeUsername, sanitizeRole } from "@/lib/auth";
import {
  decideTrainerRequest,
  deleteAdminUser,
  getAdminUsers,
  getTrainerRequests,
  isEmailTaken,
  setClubMember,
  setUserEmail,
  setUserName,
  setUserPermissions,
  upsertAdminUserPassword,
  upsertAdminUserRole,
} from "@/lib/admin-users-db";
import { childrenAtCamps } from "@/lib/camp-guests-db";
import { getChildren, setChildren } from "@/lib/children-db";
import { isMailOn } from "@/lib/mail";
import { getPairing, setPartnership } from "@/lib/partners-db";
import { rolePermissions, sanitizePermissions } from "@/lib/permissions";
import { emailMessage, isEmail } from "@/lib/registration";
import { countUserDevices, sendToUsers } from "@/lib/push";
import { getTemporaryAccounts, temporaryUntil } from "@/lib/temporary-accounts-db";

export const dynamic = "force-dynamic";

const maxUsernameLength = 60;
const maxPasswordLength = 200;
const maxNameLength = 60;

// Who only sees the accounts gets them without e-mails.
export async function GET() {
  const auth = await requireUserViewer();

  if (auth.error) {
    return auth.error;
  }

  const canManage = can.manageUsers(auth.access);
  const temporary = getTemporaryAccounts();
  const users = (await getAdminUsers()).map((user) => ({
    ...user,
    // From a camp's registration: the last day before it is deleted.
    temporaryUntil: temporary.get(normalizeUsername(user.username)),
  }));
  const pairing = canManage ? getPairing() : undefined;
  const children = getChildren();

  return NextResponse.json(
    {
      canManage,
      // Only the main administrator sends a notification to one account.
      canNotify: isMainAdmin(auth.access),
      // How many phones each account is linked to (for the main administrator).
      ...(isMainAdmin(auth.access) && { devices: Object.fromEntries(countUserDevices()) }),
      mailOn: canManage && isMailOn(),
      trainerRequests: canManage ? getTrainerRequests() : [],
      users: pairing
        ? users.map((user) => {
            const pair = pairing.get(normalizeUsername(user.username));

            // Whose request still waits for the other one.
            return {
              ...user,
              children: children.get(normalizeUsername(user.username)) ?? [],
              partner: pair?.partner,
              partnerAsked: pair?.asked ?? [],
            };
          })
        : users.map((user) => ({ ...user, email: undefined })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

// { username, role, permissions } – the account's sections (role: the preset
// it is based on); or { username, trainerRequest: "approve" | "decline" }; or
// { username, clubMember: boolean } – the "TK Koškovi" label, on any account;
// or { username, partner } – the other account of the couple ("": apart);
// or { username, children: "Jana Malá, Petr Malý" } – whose lessons at the
// camps the parent's account shows too ("": nobody's).
// The main administrator's account and one's own stay as they are.
export async function PATCH(request: NextRequest) {
  const auth = await requireUserManager();

  if (auth.error) {
    return auth.error;
  }

  const actor = auth.access.username;
  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const username = typeof payload?.username === "string" ? payload.username.trim() : "";

  if (!username) {
    return NextResponse.json({ message: "Zadej uživatele." }, { status: 400 });
  }

  if (typeof payload?.email === "string") {
    const email = payload.email.trim().toLowerCase();

    if (email && !isEmail(email)) {
      return NextResponse.json({ message: emailMessage() }, { status: 400 });
    }

    if (email && isEmailTaken(email, username)) {
      return NextResponse.json({ message: "Tenhle e-mail už má jiný účet." }, { status: 409 });
    }

    if (!(await setUserEmail({ actor, email, username }))) {
      return NextResponse.json({ message: "Uživatel nenalezen." }, { status: 404 });
    }

    logAdminAction(actor, "account.update", username, { note: email ? `e-mail ${email}` : "bez e-mailu" });

    return NextResponse.json({ message: email ? `E-mail uživatele ${username} je uložený.` : `${username} už nemá e-mail.` });
  }

  if (typeof payload?.firstName === "string" || typeof payload?.lastName === "string") {
    const name = (field: string) =>
      typeof payload?.[field] === "string" ? (payload[field] as string).replace(/\s+/g, " ").trim() : "";
    const firstName = name("firstName");
    const lastName = name("lastName");

    if (firstName.length > maxNameLength || lastName.length > maxNameLength) {
      return NextResponse.json({ message: `Jméno i příjmení mohou mít nejvýš ${maxNameLength} znaků.` }, { status: 400 });
    }

    const previous = await setUserName({ actor, firstName, lastName, username });

    if (previous === null) {
      return NextResponse.json({ message: "Uživatel nenalezen." }, { status: 404 });
    }

    const current = [firstName, lastName].filter(Boolean).join(" ");

    logAdminAction(actor, "account.update", username, { note: `jméno ${previous || "nevyplněné"} → ${current || "nevyplněné"}` });

    return NextResponse.json({ message: current ? `${username}: jméno ${current} je uložené.` : `${username} už nemá vyplněné jméno.` });
  }

  if (typeof payload?.partner === "string") {
    const accounts = await getAdminUsers();
    const find = (name: string) => accounts.find((user) => normalizeUsername(user.username) === normalizeUsername(name))?.username;
    const wanted = payload.partner.trim();
    const one = find(username);
    const other = wanted ? find(wanted) : "";

    if (!one || other === undefined) {
      return NextResponse.json({ message: "Uživatel nenalezen." }, { status: 404 });
    }

    const result = setPartnership(one, other);

    if (result.error) {
      return NextResponse.json({ message: result.error }, { status: 409 });
    }

    logAdminAction(actor, "account.update", one, { note: result.message });

    // Both learn about it on their phones (when they have the app).
    if (other) {
      const names = createNameLookup();

      for (const [to, partner] of [[one, other], [other, one]]) {
        if (normalizeUsername(to) !== normalizeUsername(actor)) {
          void sendToUsers([to], {
            body: `Správce spojil tvůj účet s účtem ${names.fullName(partner)}. Lekce a tréninkový deník teď vidíte společně.`,
            tag: "partner",
            title: "Jste v páru",
            url: "/profil",
          }).catch(() => undefined);
        }
      }
    }

    return NextResponse.json({ message: result.message });
  }

  if (typeof payload?.children === "string") {
    const account = (await getAdminUsers()).find((user) => normalizeUsername(user.username) === normalizeUsername(username));
    const names = [...new Set(payload.children.split(/[,;\n]/).map((name) => name.replace(/\s+/g, " ").trim()))].filter(Boolean);

    if (!account) {
      return NextResponse.json({ message: "Uživatel nenalezen." }, { status: 404 });
    }

    // A surname alone would find anybody of that name.
    if (names.some((name) => !name.includes(" ") || name.length > maxNameLength * 2)) {
      return NextResponse.json({ message: "U každého dítěte napiš jméno i příjmení, víc dětí odděl čárkou." }, { status: 400 });
    }

    if (names.length > 8) {
      return NextResponse.json({ message: "K účtu jde přidat nejvýš 8 dětí." }, { status: 400 });
    }

    setChildren(account.username, names);
    logAdminAction(actor, "account.update", account.username, { note: names.length > 0 ? `děti: ${names.join(", ")}` : "bez dětí" });

    const parent = createNameLookup().fullName(account.username);
    const camps = childrenAtCamps(account.username);
    const found = camps.filter((camp) => camp.names.length > 0);

    return NextResponse.json({
      message:
        names.length === 0
          ? `${parent} už nevidí lekce žádného dítěte.`
          : `${parent} uvidí i lekce: ${names.join(", ")}. ${
              found.length > 0
                ? found.map((camp) => `${camp.title}: ${camp.names.join(", ")}.`).join(" ")
                : camps.length > 0
                  ? "V přihláškách na soustředění ale takové jméno zatím není, zkontroluj ho."
                  : ""
            }`.trim(),
    });
  }

  if (typeof payload?.clubMember === "boolean") {
    const wasTemporary = temporaryUntil(username) !== null;

    if (!(await setClubMember({ actor, clubMember: payload.clubMember, username }))) {
      return NextResponse.json({ message: "Uživatel nenalezen." }, { status: 404 });
    }

    logAdminAction(actor, "account.update", username, {
      note: payload.clubMember ? "označení TK Koškovi" : "bez označení TK Koškovi",
    });

    return NextResponse.json({
      message: payload.clubMember
        ? `${username} má označení TK Koškovi.${wasTemporary ? " Účet už není dočasný, zůstane." : ""}`
        : `${username} už nemá označení TK Koškovi.`,
    });
  }

  if (getAdminRole(username) === "admin" || normalizeUsername(username) === normalizeUsername(actor)) {
    return NextResponse.json({ message: "Práva hlavního správce ani svoje měnit nejde." }, { status: 400 });
  }

  if (payload?.trainerRequest === "approve" || payload?.trainerRequest === "decline") {
    const approve = payload.trainerRequest === "approve";
    const decided = await decideTrainerRequest({ actor, approve, username });

    if (!decided) {
      return NextResponse.json({ message: "Žádost už nečeká." }, { status: 404 });
    }

    // Tell the trainer on their phone (when they have the app).
    void sendToUsers([decided.username], {
      body: approve
        ? "Máš svůj kalendář lekcí: v záložce Lekce nastav časy výuky."
        : "Žádost o trenérský účet nebyla schválena. Účet ti zůstává jako tanečníkovi.",
      tag: "trainer-request",
      title: approve ? "Jsi trenér v TK Koškovi" : "Trenérský účet",
      url: "/lekce",
    }).catch(() => undefined);

    logAdminAction(actor, "account.update", decided.username, {
      note: approve ? "schválil trenérský účet" : "zamítl trenérský účet",
    });

    return NextResponse.json({
      message: approve ? `${decided.username} je teď trenér.` : `Žádost ${decided.username} je zamítnutá.`,
    });
  }

  const role = sanitizeRole(payload?.role);

  if (!role) {
    return NextResponse.json({ message: "Neplatná role." }, { status: 400 });
  }

  // An app that does not know a section yet leaves it out: it stays as it is
  // (unless the account gets another role).
  const fallback = getAdminRole(username) === role ? getPermissions(username) : rolePermissions(role);
  const permissions = sanitizePermissions(payload?.permissions, fallback);
  const previousRole = getAdminRole(username);
  const previous = getPermissions(username);
  const user = await setUserPermissions({ actor, permissions, role, username });
  const changes = (Object.keys(permissions) as Array<keyof typeof permissions>)
    .filter((key) => previous[key] !== permissions[key])
    .map((key) => `${key}: ${String(previous[key])} → ${String(permissions[key])}`);

  logAdminAction(actor, "account.update", username, {
    note: [previousRole !== role ? `role ${previousRole} → ${role}` : "", ...changes].filter(Boolean).join(", ") || "práva beze změny",
  });

  return NextResponse.json({
    message: user.isKept ? "Práva jsou uložená. Účet už není dočasný, zůstane." : "Práva jsou uložená.",
    user,
  });
}

export async function POST(request: NextRequest) {
  const auth = await requireUserManager();

  if (auth.error) {
    return auth.error;
  }

  const actor = auth.access.username;
  const payload = (await request.json()) as {
    password?: unknown;
    role?: unknown;
    username?: unknown;
  };
  const username =
    typeof payload.username === "string" ? payload.username.trim() : "";

  if (!username || username.length > maxUsernameLength) {
    return NextResponse.json(
      { message: "Zadej jméno uživatele (max. 60 znaků)." },
      { status: 400 },
    );
  }

  const role = payload.role === undefined ? undefined : sanitizeRole(payload.role);

  if (payload.role !== undefined && !role) {
    return NextResponse.json({ message: "Neplatná role." }, { status: 400 });
  }

  // Only the main administrator may touch their own account.
  if (getAdminRole(username) === "admin" && !isMainAdmin(auth.access)) {
    return NextResponse.json({ message: "Účet hlavního správce měnit nejde." }, { status: 403 });
  }

  if (role && normalizeUsername(username) === normalizeUsername(actor)) {
    return NextResponse.json(
      { message: "Hlavnímu správci nejde změnit roli." },
      { status: 400 },
    );
  }

  if (payload.password !== undefined) {
    if (
      typeof payload.password !== "string" ||
      payload.password.length < 8 ||
      payload.password.length > maxPasswordLength
    ) {
      return NextResponse.json(
        { message: "Heslo musí mít 8 až 200 znaků." },
        { status: 400 },
      );
    }

    const isNew = !listAdminUsernames().some((name) => normalizeUsername(name) === normalizeUsername(username));
    const user = await upsertAdminUserPassword({
      actor,
      password: payload.password,
      username,
    });

    if (role) {
      await upsertAdminUserRole({ actor, role, username });
    }

    logAdminAction(actor, isNew ? "account.create" : "account.password", username, role ? { note: `role ${role}` } : undefined);

    return NextResponse.json({ message: "Uživatel je uložený.", user });
  }

  if (role) {
    const user = await upsertAdminUserRole({ actor, role, username });

    logAdminAction(actor, "account.update", username, { note: `role ${role}` });

    return NextResponse.json({ message: "Role je uložená.", user });
  }

  return NextResponse.json({ message: "Není co uložit." }, { status: 400 });
}

export async function DELETE(request: NextRequest) {
  const auth = await requireUserManager();

  if (auth.error) {
    return auth.error;
  }

  const actor = auth.access.username;
  const payload = (await request.json()) as { username?: unknown };
  const username = typeof payload.username === "string" ? payload.username.trim() : "";

  if (!username) {
    return NextResponse.json({ message: "Zadej uživatele." }, { status: 400 });
  }

  if (getAdminRole(username) === "admin" || normalizeUsername(username) === normalizeUsername(actor)) {
    return NextResponse.json(
      { message: "Hlavního správce ani sebe smazat nejde." },
      { status: 400 },
    );
  }

  const removed = await deleteAdminUser({ actor, username });

  if (!removed) {
    return NextResponse.json({ message: "Uživatel nenalezen." }, { status: 404 });
  }

  logAdminAction(actor, "account.delete", username);

  return NextResponse.json({
    deleted: true,
    message: removed.isNameKept
      ? `Uživatel ${username} je smazaný. Přihlašovací jméno zůstává rezervované.`
      : `Uživatel ${username} je smazaný.`,
  });
}
