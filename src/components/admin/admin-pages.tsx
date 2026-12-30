"use client";

import { Plus, UserPlus } from "lucide-react";
import { useState } from "react";
import { AdminBookingsList } from "@/components/admin/admin-bookings-list";
import { AdminCamps } from "@/components/admin/admin-camps";
import { AdminFeedback } from "@/components/admin/admin-feedback";
import { AdminMails } from "@/components/admin/admin-mails";
import { AdminHistory } from "@/components/admin/admin-history";
import { AdminHolidays } from "@/components/admin/admin-holidays";
import { AdminLayout } from "@/components/admin/admin-layout";
import { AdminOverview } from "@/components/admin/admin-overview";
import { AdminSchedule } from "@/components/admin/admin-schedule";
import { AdminTrainings } from "@/components/admin/admin-trainings";
import { AdminUsersTable } from "@/components/admin/admin-users-table";
import { buttonPrimary } from "@/components/ui/styles";

export function AdminOverviewPage() {
  return (
    <AdminLayout
      description="Co se děje v sále tento týden a co čeká na vyřízení."
      section="overview"
      title="Přehled"
    >
      <AdminOverview />
    </AdminLayout>
  );
}

export function AdminBookingsPage() {
  return (
    <AdminLayout
      description="Všechny naplánované akce a tréninky. Kliknutím na řádek je upravíš."
      section="bookings"
      title="Akce"
    >
      <AdminBookingsList />
    </AdminLayout>
  );
}

export function AdminTrainingsPage() {
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  return (
    <AdminLayout
      actions={
        <button className={buttonPrimary} onClick={() => setIsCreateOpen(true)} type="button">
          <Plus size={16} />
          Nový trénink
        </button>
      }
      description="Tréninky, které se opakují každý týden. Úprava tréninku platí pro všechny budoucí týdny, úprava nejbližšího termínu jen pro ten jeden den."
      section="trainings"
      title="Pravidelné tréninky"
    >
      <AdminTrainings isCreateOpen={isCreateOpen} onCreateOpenChange={setIsCreateOpen} />
    </AdminLayout>
  );
}

export function AdminHolidaysPage() {
  return (
    <AdminLayout
      description="V zadaném období se pravidelné tréninky nevytvoří. Ručně přidané akce zůstanou."
      section="holidays"
      title="Prázdniny a volno"
    >
      <AdminHolidays />
    </AdminLayout>
  );
}

export function AdminSchedulePage() {
  return (
    <AdminLayout
      description="Veřejné rozpisy lekcí externích trenérů, každý trenér má svůj. Po zveřejnění je na stránce Externí trenér uvidí všichni, i bez přihlášení."
      section="schedule"
      title="Rozpisy externích trenérů"
    >
      <AdminSchedule />
    </AdminLayout>
  );
}

export function AdminCampsPage() {
  return (
    <AdminLayout
      description="Soustředění, jejich dny, trenéři a cena – a přihlášky, které na ně lidé poslali."
      section="camps"
      title="Soustředění"
    >
      <AdminCamps />
    </AdminLayout>
  );
}

export function AdminFeedbackPage({ open }: { open: string | null }) {
  return (
    <AdminLayout
      description="Co lidé poslali otazníkem v profilu na webu nebo v aplikaci. Nastav prioritu a odepiš jim v chatu."
      section="feedback"
      title="Problémy a nápady"
    >
      <AdminFeedback open={open} />
    </AdminLayout>
  );
}

export function AdminMailsPage() {
  return (
    <AdminLayout
      description="Co aplikace komu poslala za poslední měsíc a co se neodeslalo i s důvodem."
      section="mails"
      title="Maily"
    >
      <AdminMails />
    </AdminLayout>
  );
}

export function AdminHistoryPage() {
  return (
    <AdminLayout
      description="Kdo co ve správě změnil: sál, účty, soustředění i oznámení. Smazané akce a úpravy v sálu jde vrátit."
      section="history"
      title="Historie změn"
    >
      <AdminHistory />
    </AdminLayout>
  );
}

export function AdminUsersPage() {
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  return (
    <AdminLayout
      actions={
        <button className={buttonPrimary} onClick={() => setIsCreateOpen(true)} type="button">
          <UserPlus size={16} />
          Nový uživatel
        </button>
      }
      description="Kdo se může přihlásit a co smí v jednotlivých sekcích – a žádosti o trenérský účet."
      section="users"
      title="Uživatelé"
    >
      <AdminUsersTable isCreateOpen={isCreateOpen} onCreateOpenChange={setIsCreateOpen} />
    </AdminLayout>
  );
}
