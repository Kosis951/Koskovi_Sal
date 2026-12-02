import { isRecurringBookingId } from "@/components/booking-dashboard-utils";
import type { BookingActions } from "@/components/dashboard/use-booking-actions";
import { chipClass } from "@/components/ui/styles";
import type { Booking, HallEventType } from "@/lib/schedule";

const kinds: Array<{ label: string; value: HallEventType }> = [
  { label: "Seminář", value: "seminar" },
  { label: "Soustředění", value: "soustredeni" },
  { label: "Obsazeno", value: "obsazeno" },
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

export function bookingEventType(booking: Booking): HallEventType {
  return booking.status === "maintenance" ? "obsazeno" : booking.eventType === "soustredeni" ? "soustredeni" : "seminar";
}

// What the booking is; "Obsazeno" also cancels the trainings at that time.
export function BookingKindPicker({ actions, booking }: { actions: BookingActions; booking: Booking }) {
  const current = bookingEventType(booking);
  const isBusy = actions.pendingId.kind === booking.id;

  return (
    <fieldset>
      <legend className="field-label mb-1">Co se koná</legend>
      <div className="flex flex-wrap gap-1.5">
        {kinds.map((kind) => (
          <button
            aria-pressed={current === kind.value}
            className={chipClass(current === kind.value)}
            disabled={isBusy || current === kind.value}
            key={kind.value}
            onClick={() => {
              if (
                kind.value !== "obsazeno" ||
                window.confirm("Obsazeno zruší pravidelné tréninky, které v tu dobu jsou. Pokračovat?")
              ) {
                void actions.updateKind(booking.id, kind.value);
              }
            }}
            type="button"
          >
            {kind.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
