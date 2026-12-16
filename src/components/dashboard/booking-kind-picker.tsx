import { isRecurringBookingId } from "@/components/booking-dashboard-utils";
import type { BookingActions } from "@/components/dashboard/use-booking-actions";
import { chipClass } from "@/components/ui/styles";
import { isClubEvent, type Booking, type HallEventType } from "@/lib/schedule";

type KindChoice = "obsazeno" | "zavreno" | "custom";

const kinds: Array<{ label: string; value: KindChoice }> = [
  { label: "Obsazeno", value: "obsazeno" },
  { label: "Zavřeno", value: "zavreno" },
  { label: "Vlastní", value: "custom" },
];

// Whether a booking's type and day can change here: not a regular training,
// a lesson, or a block of the visiting trainer's schedule (set in Rozpis).
export function isMovableBooking(booking: Booking | undefined): booking is Booking {
  return Boolean(
    booking &&
      !isRecurringBookingId(booking.id) &&
      !booking.id.startsWith("rozpis-") &&
      booking.bookingKind !== "individual-lesson",
  );
}

// What the booking is now: closed ("Obsazeno", "Zavřeno"), a club event (older
// seminars and camps too) or any other.
export function bookingEventType(booking: Booking): HallEventType {
  if (booking.status === "maintenance") {
    return booking.eventType === "zavreno" ? "zavreno" : "obsazeno";
  }

  return isClubEvent(booking.eventType) ? "akce" : "vlastni";
}

// What the booking is; "Obsazeno" and "Zavřeno" also cancel the trainings at
// that time, a custom event can be a club event.
export function BookingKindPicker({ actions, booking }: { actions: BookingActions; booking: Booking }) {
  const current = bookingEventType(booking);
  const currentChoice: KindChoice = current === "obsazeno" || current === "zavreno" ? current : "custom";
  const isBusy = actions.pendingId.kind === booking.id;

  function change(eventType: HallEventType) {
    if (
      booking.status === "maintenance" ||
      (eventType !== "obsazeno" && eventType !== "zavreno") ||
      window.confirm("Pravidelné tréninky, které v tu dobu jsou, odpadnou. Pokračovat?")
    ) {
      void actions.updateKind(booking.id, eventType);
    }
  }

  return (
    <fieldset>
      <legend className="field-label mb-1">Co se koná</legend>
      <div className="flex flex-wrap gap-1.5">
        {kinds.map((kind) => (
          <button
            aria-pressed={currentChoice === kind.value}
            className={chipClass(currentChoice === kind.value)}
            disabled={isBusy || currentChoice === kind.value}
            key={kind.value}
            onClick={() => change(kind.value === "custom" ? "vlastni" : kind.value)}
            type="button"
          >
            {kind.label}
          </button>
        ))}
      </div>
      {currentChoice === "custom" ? (
        <label className="mt-2 flex items-center gap-2 text-sm font-semibold text-ink">
          <input
            checked={current === "akce"}
            className="h-4 w-4 accent-[var(--k-brand)]"
            disabled={isBusy}
            onChange={(event) => change(event.target.checked ? "akce" : "vlastni")}
            type="checkbox"
          />
          Klubová akce (ukáže se i v Infu)
        </label>
      ) : null}
    </fieldset>
  );
}
