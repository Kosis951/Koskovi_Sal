import SwiftUI

// Every quarter of an hour from 6:00 to 23:45.
let quarterHours = stride(from: 6 * 60, through: 24 * 60 - 15, by: 15).map(Dates.time)

struct BookingDetailView: View {
    let booking: Booking
    let model: HallModel
    let canEdit: Bool
    let onNotice: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var isConfirmingDelete = false
    @State private var isEditing = false
    @State private var isWorking = false
    @State private var error: String?

    private var style: KindStyle { Theme.style(for: booking) }

    private var hasEnded: Bool {
        booking.date < Dates.todayKey() || (booking.date == Dates.todayKey() && booking.end <= Dates.nowTime())
    }

    var body: some View {
        BrandSheet(title: booking.title, subtitle: booking.kindLabel) {
            VStack(alignment: .leading, spacing: 8) {
                Badge(text: booking.kindLabel, style: style)
                Text("\(booking.start)–\(booking.end)")
                    .font(.largeTitle.weight(.heavy).monospacedDigit())
                Text(Dates.dayTitle(booking.date).capitalized(with: Dates.czech))
                    .font(.subheadline.weight(.semibold))
                    .opacity(0.85)
            }
            .foregroundStyle(style.ink)
            .padding(18)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(style.background))
            .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(style.line, lineWidth: 1))

            if booking.isTraining {
                TrainingAttendanceCard(booking: booking, hasEnded: hasEnded)
            }

            let rows = detailRows

            if !rows.isEmpty {
                VStack(alignment: .leading, spacing: 12) {
                    ForEach(rows) { row in
                        DetailRow(icon: row.icon, label: row.label, value: row.value)
                    }
                }
                .card()
            }

            if let error {
                ErrorBanner(text: error)
            }

            if booking.waitsForCleanup && hasEnded {
                Button {
                    Task { await clean() }
                } label: {
                    Label("Uklidil jsem sál", systemImage: "checkmark")
                }
                .buttonStyle(PrimaryButtonStyle())
                .disabled(isWorking)
            }

            if canEdit {
                VStack(spacing: 10) {
                    if !booking.isTraining {
                        Button {
                            isEditing = true
                        } label: {
                            Label("Upravit název a čas", systemImage: "pencil")
                        }
                        .buttonStyle(SecondaryButtonStyle())
                    }

                    DangerButton(title: booking.isTraining ? "Zrušit tento trénink" : "Smazat akci") {
                        isConfirmingDelete = true
                    }
                    .disabled(isWorking)
                }
            }
        }
        .presentationDetents([.medium, .large])
        .alert(
            booking.isTraining ? "Zrušit trénink \(booking.title)?" : "Smazat \(booking.title)?",
            isPresented: $isConfirmingDelete
        ) {
            Button("Zpět", role: .cancel) {}
            Button(booking.isTraining ? "Zrušit trénink" : "Smazat", role: .destructive) {
                Task { await delete() }
            }
        }
        .sheet(isPresented: $isEditing) {
            EditBookingView(booking: booking, model: model) {
                onNotice("Akce je upravená.")
                dismiss()
            }
        }
    }

    private var detailRows: [InfoRow] {
        var rows: [InfoRow] = []

        if let organizer = booking.organizer, !organizer.isEmpty, organizer != booking.title {
            rows.append(InfoRow(icon: "person.2", label: "Pořádá", value: organizer))
        }
        if let trainer = booking.trainer, !trainer.isEmpty {
            rows.append(InfoRow(icon: "figure.dance", label: "Trenér", value: trainer))
        }
        if booking.cleanupRequired == true {
            rows.append(InfoRow(icon: "sparkles", label: "Úklid", value: booking.cleanedAt == nil ? "Čeká na úklid" : "Uklizeno"))
        }
        if let note = booking.note, !note.isEmpty {
            rows.append(InfoRow(icon: "text.alignleft", label: "Poznámka", value: note))
        }
        if booking.isTraining {
            rows.append(InfoRow(icon: "repeat", label: "Pravidelný trénink", value: "Každý týden ve stejný čas"))
        }

        return rows
    }

    private func delete() async {
        isWorking = true
        defer { isWorking = false }

        do {
            try await model.delete(booking)
            onNotice(booking.isTraining ? "Trénink je zrušený." : "Akce je smazaná.")
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func clean() async {
        isWorking = true
        defer { isWorking = false }

        do {
            let message = try await model.markCleaned(booking)
            onNotice(message)
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

// One line of a detail card.
struct InfoRow: Identifiable {
    let icon: String
    let label: String
    let value: String

    var id: String { label }
}

struct DetailRow: View {
    let icon: String
    let label: String
    let value: String

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: icon)
                .foregroundStyle(Theme.accent)
                .frame(width: 22)
            VStack(alignment: .leading, spacing: 2) {
                Text(label).font(.caption.weight(.semibold)).foregroundStyle(Theme.inkMuted)
                Text(value).font(.body).foregroundStyle(Theme.ink)
            }
            Spacer(minLength: 0)
        }
    }
}

// A cancelled regular training; hall managers can bring it back.
struct CancellationDetailView: View {
    let notice: CancellationNotice
    let model: HallModel
    let canReinstate: Bool
    @Environment(\.dismiss) private var dismiss
    @State private var isWorking = false
    @State private var error: String?

    var body: some View {
        BrandSheet(
            title: notice.title,
            subtitle: "Trénink zrušen",
            primaryTitle: canReinstate ? "Obnovit trénink" : nil,
            isWorking: isWorking,
            onPrimary: { Task { await reinstate() } }
        ) {
            VStack(alignment: .leading, spacing: 8) {
                Badge(text: "Zrušeno", style: Theme.closed)
                Text("\(notice.start)–\(notice.end)")
                    .font(.largeTitle.weight(.heavy).monospacedDigit())
                    .strikethrough()
                Text(Dates.dayTitle(notice.date).capitalized(with: Dates.czech))
                    .font(.subheadline.weight(.semibold))
            }
            .foregroundStyle(Theme.closed.ink)
            .padding(18)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(Theme.closed.background))

            if let error {
                ErrorBanner(text: error)
            }
        }
        .presentationDetents([.medium])
    }

    private func reinstate() async {
        isWorking = true
        defer { isWorking = false }

        do {
            try await model.reinstate(notice)
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

struct EditBookingView: View {
    let booking: Booking
    let model: HallModel
    let onSaved: () -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var title: String
    @State private var start: String
    @State private var end: String
    @State private var choice: String
    @State private var isClub: Bool
    @State private var day: Date
    @State private var isSaving = false
    @State private var error: String?

    private var eventType: String { BookingType.eventType(choice: choice, isClub: isClub) }

    // Type and day: not for a regular training, a lesson or the visiting
    // trainer's block (that one follows the schedule).
    private var canMove: Bool {
        !booking.isTraining && !booking.id.hasPrefix("rozpis-") && booking.bookingKind != "individual-lesson"
    }

    init(booking: Booking, model: HallModel, onSaved: @escaping () -> Void) {
        self.booking = booking
        self.model = model
        self.onSaved = onSaved
        _title = State(initialValue: booking.title)
        _start = State(initialValue: booking.start)
        _end = State(initialValue: booking.end)
        let kind = BookingType.of(booking)
        _choice = State(initialValue: BookingType.choice(of: kind))
        _isClub = State(initialValue: kind == "akce")
        _day = State(initialValue: Dates.date(booking.date) ?? Date())
    }

    var body: some View {
        BrandSheet(
            title: "Upravit akci",
            subtitle: Dates.dayTitle(booking.date),
            primaryTitle: "Uložit",
            primaryDisabled: title.trimmingCharacters(in: .whitespaces).isEmpty,
            isWorking: isSaving,
            onPrimary: { Task { await save() } }
        ) {
            VStack(spacing: 14) {
                FieldBox(label: "Název") {
                    TextField("Název akce", text: $title)
                }
                if canMove {
                    ChoicePills(options: BookingType.choices, selection: $choice)
                    if choice == "custom" {
                        ToggleCard(title: "Klubová akce", detail: "Ukáže se i v Infu v Plánovaných akcích.", isOn: $isClub)
                    } else if !booking.isBusy {
                        FieldNote(text: "Pravidelné tréninky v té době odpadnou.")
                    }
                    DateField(label: "Den", date: $day)
                }
                HStack(spacing: 12) {
                    TimeField(label: "Od", selection: $start, options: timeChoices(including: booking.start))
                    TimeField(label: "Do", selection: $end, options: timeChoices(including: booking.end))
                }
            }
            .card()

            if let error {
                ErrorBanner(text: error)
            }
        }
        .presentationDetents([.medium, .large])
    }

    private func timeChoices(including time: String) -> [String] {
        quarterHours.contains(time) ? quarterHours : (quarterHours + [time]).sorted()
    }

    private func save() async {
        guard start < end else {
            error = "Konec musí být později než začátek."
            return
        }

        isSaving = true
        defer { isSaving = false }

        do {
            let newTitle = title.trimmingCharacters(in: .whitespaces)

            if newTitle != booking.title {
                try await model.rename(booking, to: newTitle)
            }
            if canMove, eventType != BookingType.of(booking) {
                try await model.setKind(booking, to: eventType)
            }
            let date = canMove ? Dates.key(day) : booking.date
            if start != booking.start || end != booking.end || date != booking.date {
                try await model.move(booking, start: start, end: end, date: date)
            }
            dismiss()
            onSaved()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

struct AddBookingView: View {
    let model: HallModel
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var choice = "obsazeno"
    @State private var isClub = false
    @State private var day: Date
    @State private var start = "17:00"
    @State private var end = "18:00"
    @State private var note = ""
    @State private var cleanup = false
    @State private var isSaving = false
    @State private var error: String?

    init(model: HallModel, date: String) {
        self.model = model
        _day = State(initialValue: Dates.date(date) ?? Date())
    }

    var body: some View {
        BrandSheet(
            title: "Nová akce",
            subtitle: "Obsazenost sálu",
            primaryTitle: "Přidat akci",
            primaryDisabled: choice == "custom" && name.trimmingCharacters(in: .whitespaces).isEmpty,
            isWorking: isSaving,
            onPrimary: { Task { await save() } }
        ) {
            VStack(spacing: 14) {
                ChoicePills(options: BookingType.choices, selection: $choice)
                if choice == "custom" {
                    FieldBox(label: "Název akce") {
                        TextField("např. Workshop salsy", text: $name)
                            .textInputAutocapitalization(.sentences)
                    }
                    ToggleCard(
                        title: "Klubová akce",
                        detail: "Ukáže se i v Infu v Plánovaných akcích a v kalendáři bude označená.",
                        isOn: $isClub
                    )
                } else {
                    FieldBox(label: "Důvod (nepovinné)") {
                        TextField(choice == "zavreno" ? "např. Svátek" : "např. Oprava podlahy", text: $name)
                            .textInputAutocapitalization(.sentences)
                    }
                    FieldNote(text: "Pravidelné tréninky v té době odpadnou.")
                }
            }
            .card()

            VStack(spacing: 14) {
                DateField(label: "Den", date: $day)
                HStack(spacing: 12) {
                    TimeField(label: "Od", selection: $start, options: timeChoices(start))
                    TimeField(label: "Do", selection: $end, options: timeChoices(end))
                }
                // The whole day the hall is open.
                if let hours = model.hours(on: Dates.key(day)) {
                    Button {
                        start = hours.start
                        end = hours.end
                    } label: {
                        Label("Celý den podle otevírací doby (\(hours.start)–\(hours.end))", systemImage: "sun.max")
                            .font(.subheadline.weight(.semibold))
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            .card()

            VStack(spacing: 14) {
                NoteField(label: "Poznámka", placeholder: "nepovinné", text: $note)
                ToggleCard(title: "Po akci je potřeba uklidit", detail: "Sál se ukáže jako „čeká na úklid“.", isOn: $cleanup)
            }
            .card()

            if let error {
                ErrorBanner(text: error)
            }
        }
        .onChange(of: start) {
            if end <= start {
                end = Dates.time(min(Dates.minutes(start) + 60, 24 * 60 - 15))
            }
        }
    }

    // The quarter hours, and a time from the opening hours that is not one.
    private func timeChoices(_ time: String) -> [String] {
        quarterHours.contains(time) ? quarterHours : (quarterHours + [time]).sorted()
    }

    private func save() async {
        guard start < end else {
            error = "Konec musí být později než začátek."
            return
        }

        isSaving = true
        defer { isSaving = false }

        let eventType = BookingType.eventType(choice: choice, isClub: isClub)
        let trimmed = name.trimmingCharacters(in: .whitespaces)

        do {
            try await model.addBooking(
                // "Obsazeno" / "Zavřeno" without a reason is called so.
                name: trimmed.isEmpty ? BookingType.label(of: eventType) : trimmed,
                date: Dates.key(day),
                start: start,
                end: end,
                eventType: eventType,
                note: note.trimmingCharacters(in: .whitespacesAndNewlines),
                cleanup: cleanup
            )
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

// What a hall booking is: "Obsazeno" and "Zavřeno" close the hall (the
// trainings at that time are cancelled), a custom event can be a club event
// ("akce", in Info's planned events too). Older seminars and camps count as
// club events.
enum BookingType {
    static let choices = [("obsazeno", "Obsazeno"), ("zavreno", "Zavřeno"), ("custom", "Vlastní")]

    static func of(_ booking: Booking) -> String {
        if booking.isBusy { return booking.eventType == "zavreno" ? "zavreno" : "obsazeno" }
        return ["akce", "seminar", "soustredeni"].contains(booking.eventType ?? "") ? "akce" : "vlastni"
    }

    static func choice(of eventType: String) -> String {
        eventType == "obsazeno" || eventType == "zavreno" ? eventType : "custom"
    }

    static func eventType(choice: String, isClub: Bool) -> String {
        choice == "custom" ? (isClub ? "akce" : "vlastni") : choice
    }

    static func label(of eventType: String) -> String {
        switch eventType {
        case "zavreno": return "Zavřeno"
        case "obsazeno": return "Obsazeno"
        case "akce": return "Klubová akce"
        default: return "Akce"
        }
    }
}
