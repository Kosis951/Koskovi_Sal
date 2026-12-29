import SwiftUI

struct LessonsScreen: View {
    @Environment(SessionModel.self) private var session
    @Environment(\.refreshApp) private var refreshApp
    @State private var trainers: [TrainerInfo] = []
    @State private var selected: String?
    @State private var calendar: TrainerCalendar?
    @State private var isLoading = false
    @State private var error: String?
    @State private var notice: String?
    @State private var requestSlot: LessonSlot?
    @State private var isAddingGuest = false
    // A free slot tapped in the week calendar (the lesson is written there).
    @State private var guestSlot: LessonBlock?
    // A lesson tapped in the week calendar: confirm, decline or cancel it.
    @State private var blockAction: LessonBlock?
    // Requests the trainer unticked "move it" for: confirmed at their time.
    @State private var keepTimes: Set<String> = []
    @State private var isSigningIn = false
    @AppStorage("lessons.trainer") private var lastTrainer = ""
    @AppStorage("lessons.trainerView") private var trainerView = "calendar"

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    if !session.isSignedIn {
                        SignInPrompt(
                            icon: "figure.dance",
                            title: "Lekce u trenérů",
                            text: "Přihlas se a uvidíš volné termíny svého trenéra, objednáš lekci a budeš mít přehled o svých lekcích."
                        ) { isSigningIn = true }
                    } else if trainers.isEmpty && !isLoading {
                        if let error {
                            ErrorBanner(text: error)
                        }
                        EmptyCard(icon: "person.2.slash", title: "Žádný trenér", text: "Zatím tu žádný trenér nemá kalendář lekcí.")
                    } else {
                        content
                    }
                }
                .tourTarget(.lessons)
                .padding(.horizontal, 16)
                .padding(.vertical, 14)
            }
            .pageBackground()
            .safeAreaInset(edge: .top, spacing: 0) {
                VStack(spacing: 0) {
                    BrandHeader(title: "Lekce", subtitle: calendar?.trainerName) {
                        if trainers.count > 1 {
                            Menu {
                                Picker("Trenér", selection: Binding(get: { selected ?? "" }, set: { choose($0) })) {
                                    ForEach(trainers) { Text($0.name).tag($0.trainer) }
                                }
                            } label: {
                                Image(systemName: "person.2.fill")
                                    .font(.headline)
                                    .foregroundStyle(.white)
                                    .frame(width: 38, height: 38)
                                    .background(Circle().fill(.white.opacity(0.16)))
                            }
                            .accessibilityLabel("Vybrat trenéra")
                        }
                    }
                    LessonsSwitcher()
                }
            }
            .toolbar(.hidden, for: .navigationBar)
            .tourOverlay(.lessons)
            .task(id: session.isSignedIn) { await loadTrainers() }
            .onChange(of: AppNavigation.shared.pendingTrainer) {
                if let trainer = pendingTrainer() { choose(trainer) }
            }
            // The guide shows made-up lessons, then the real again.
            .onChange(of: TourModel.shared.isActive) {
                if !TourModel.shared.isActive {
                    trainers = []
                    calendar = nil
                }
                Task { await loadTrainers() }
            }
            .refreshable {
                async let lessons: Void = loadCalendar()
                async let app: Void = refreshApp()
                _ = await (lessons, app)
            }
            .sheet(item: $requestSlot) { slot in
                LessonRequestView(slot: slot, calendar: calendar, partner: calendar?.viewerPartner ?? "") { message in
                    notice = message
                    Task { await loadCalendar() }
                }
            }
            .sheet(isPresented: $isAddingGuest) {
                if let calendar {
                    GuestLessonView(calendar: calendar, slot: guestSlot) { message in
                        notice = message
                        Task { await loadCalendar() }
                    }
                }
            }
            .confirmationDialog(
                blockAction.map { "\($0.label) · \(Dates.dayTitle($0.date)) \($0.start)–\($0.end)" } ?? "",
                isPresented: Binding(get: { blockAction != nil }, set: { if !$0 { blockAction = nil } }),
                titleVisibility: .visible,
                presenting: blockAction
            ) { block in
                if let lesson = block.lesson {
                    if lesson.status == "pending" {
                        Button("Potvrdit lekci") { change(lesson, "confirm") }
                        if let shift = lesson.shiftTo {
                            Button("Potvrdit bez posunu na \(shift.start)") { change(lesson, "confirm", keepTime: true) }
                        }
                        Button("Odmítnout", role: .destructive) { change(lesson, "decline") }
                    } else if lesson.status == "confirmed" {
                        Button("Zrušit lekci", role: .destructive) { change(lesson, "cancel") }
                    }
                }
                Button("Zavřít", role: .cancel) {}
            }
            .fullScreenCover(isPresented: $isSigningIn) {
                LoginView()
            }
        }
    }

    @ViewBuilder
    private var content: some View {
        if let notice {
            NoticeBanner(text: notice)
        }
        if let error {
            ErrorBanner(text: error)
        }

        if let calendar {
            if calendar.canManage {
                trainerContent(calendar)
                // An administrator managing someone else's calendar may also
                // sign up for a lesson there, like a dancer.
                if calendar.isOwnCalendar == false {
                    dancerContent(calendar)
                }
            } else {
                dancerContent(calendar)
            }
        } else if isLoading {
            ProgressView().frame(maxWidth: .infinity).padding(.vertical, 40)
        }
    }

    @ViewBuilder
    private func dancerContent(_ calendar: TrainerCalendar) -> some View {
        SectionTitle(text: "Moje lekce", systemImage: "calendar.badge.checkmark")
        if calendar.mine.isEmpty {
            EmptyCard(icon: "calendar.badge.plus", title: "Zatím žádná lekce", text: "Vyber si volný termín níže.")
        }
        ForEach(calendar.mine) { lesson in
            LessonCard(lesson: lesson, showName: false, onMove: { change(lesson, $0) }) {
                change(lesson, "cancel")
            }
        }

        SectionTitle(text: "Volné termíny", systemImage: "clock.badge.checkmark")
            .padding(.top, 6)
        let freeDays = Dictionary(grouping: calendar.slots.filter { $0.state == "free" }, by: \.date)

        if freeDays.isEmpty {
            EmptyCard(icon: "hourglass", title: "Teď nic volného", text: "Trenér zatím nemá volný termín. Zkus to později.")
        }

        ForEach(freeDays.keys.sorted(), id: \.self) { day in
            VStack(alignment: .leading, spacing: 10) {
                Text(Dates.dayTitle(day).capitalized(with: Dates.czech))
                    .font(.headline)
                    .foregroundStyle(Theme.ink)
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 98), spacing: 8)], spacing: 8) {
                    ForEach(freeDays[day] ?? [], id: \.self) { slot in
                        Button {
                            requestSlot = slot
                        } label: {
                            HStack(spacing: 4) {
                                if slot.shiftTo != nil {
                                    Image(systemName: "exclamationmark.circle.fill")
                                        .font(.caption.weight(.bold))
                                        .foregroundStyle(Theme.busy.ink)
                                        .accessibilityLabel("Před tímto časem je volno")
                                }
                                Text("\(slot.start)–\(slot.end)")
                                    .font(.subheadline.weight(.semibold).monospacedDigit())
                            }
                                .foregroundStyle(Theme.free.ink)
                                .frame(maxWidth: .infinity, minHeight: 40)
                                .background(RoundedRectangle(cornerRadius: 12).fill(Theme.free.background))
                                .overlay(RoundedRectangle(cornerRadius: 12).stroke(Theme.free.line, lineWidth: 1))
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            .card()
        }
    }

    @ViewBuilder
    private func trainerContent(_ calendar: TrainerCalendar) -> some View {
        Button {
            guestSlot = nil
            isAddingGuest = true
        } label: {
            Label("Zapsat lekci", systemImage: "plus")
        }
        .buttonStyle(PrimaryButtonStyle())

        if !calendar.requests.isEmpty {
            SectionTitle(text: "Žádosti o lekci (\(calendar.requests.count))", systemImage: "tray.full")
            ForEach(calendar.requests) { lesson in
                VStack(alignment: .leading, spacing: 10) {
                    LessonSummary(lesson: lesson, showName: true)
                    if let shift = lesson.shiftTo {
                        Toggle(isOn: Binding(
                            get: { !keepTimes.contains(lesson.id) },
                            set: { move in
                                if move { keepTimes.remove(lesson.id) } else { keepTimes.insert(lesson.id) }
                            }
                        )) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Posunout na \(shift.start)–\(shift.end), pokud se dřívější čas nezaplní")
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(Theme.ink)
                                Text("Když vypneš, lekce zůstane v tomhle čase a tanečník to uvidí.")
                                    .font(.caption)
                                    .foregroundStyle(Theme.inkMuted)
                            }
                        }
                        .tint(Theme.accent)
                    }
                    HStack(spacing: 10) {
                        Button("Odmítnout") { change(lesson, "decline") }
                            .buttonStyle(SecondaryButtonStyle())
                        Button("Potvrdit") { change(lesson, "confirm", keepTime: lesson.shiftTo != nil && keepTimes.contains(lesson.id)) }
                            .buttonStyle(PrimaryButtonStyle())
                    }
                }
                .card()
            }
        }

        SectionTitle(text: trainerView == "calendar" ? "Kalendář lekcí" : "Potvrzené lekce", systemImage: "calendar")
        ChoicePills(options: [("calendar", "Kalendář"), ("list", "Seznam")], selection: $trainerView)
        if trainerView == "calendar" {
            LessonsWeekView(blocks: calendar.weekBlocks) { block in
                if block.state == "free" {
                    guestSlot = block
                    isAddingGuest = true
                } else {
                    blockAction = block
                }
            }
            FieldNote(text: "Ťukni na volný čas a zapíšeš do něj lekci, na lekci a potvrdíš ji nebo zrušíš.")
        } else {
            if calendar.lessons.isEmpty {
                EmptyCard(icon: "calendar", title: "Žádné potvrzené lekce", text: "Až někdo lekci objedná a ty ji potvrdíš, bude tady.")
            }
            ForEach(calendar.lessons) { lesson in
                LessonCard(lesson: lesson, showName: true) {
                    change(lesson, "cancel")
                }
            }
        }

        // When the trainer teaches; dancers then see the free slots.
        NavigationLink {
            TrainerWindowsView(trainer: calendar.trainer, windows: calendar.windows ?? []) {
                Task { await loadCalendar() }
            }
        } label: {
            HStack(spacing: 12) {
                Image(systemName: "clock.badge.checkmark").font(.title2).foregroundStyle(Theme.accent)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Časy výuky").font(.subheadline.weight(.bold)).foregroundStyle(Theme.ink)
                    Text("\(calendar.windows?.count ?? 0) nabídek · kdy učíš a jak dlouhé jsou lekce")
                        .font(.caption)
                        .foregroundStyle(Theme.inkMuted)
                }
                Spacer()
                Image(systemName: "chevron.right").font(.caption.weight(.bold)).foregroundStyle(Theme.inkSoft)
            }
            .card(padding: 14)
        }
        .buttonStyle(.plain)
    }

    private func choose(_ trainer: String) {
        selected = trainer
        lastTrainer = trainer
        Task { await loadCalendar() }
    }

    // Whose lessons an announcement asks for; it waits until the trainers load.
    private func pendingTrainer() -> String? {
        guard let wanted = AppNavigation.shared.pendingTrainer, !trainers.isEmpty else { return nil }
        AppNavigation.shared.pendingTrainer = nil
        return trainers.first { $0.trainer == wanted }?.trainer
    }

    private func loadTrainers() async {
        guard session.isSignedIn else {
            trainers = []
            calendar = nil
            return
        }

        isLoading = true
        defer { isLoading = false }

        do {
            if Demo.isOn || TourModel.shared.isActive {
                trainers = Demo.trainers
            } else {
                trainers = try await API.get("/api/lessons", as: TrainersResponse.self).trainers
            }
            if let trainer = pendingTrainer() { lastTrainer = trainer }
            selected = trainers.first { $0.trainer == lastTrainer }?.trainer ?? trainers.first?.trainer
            error = nil
            await loadCalendar()
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func loadCalendar() async {
        guard let selected else { return }

        do {
            if Demo.isOn || TourModel.shared.isActive {
                calendar = Demo.trainerCalendar
            } else {
                calendar = try await API.get("/api/lessons/\(API.segment(selected))", as: TrainerCalendar.self)
            }
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func change(_ lesson: TrainerLesson, _ action: String, keepTime: Bool = false) {
        guard let trainer = calendar?.trainer else { return }

        Task {
            do {
                let response = try await API.send(
                    "PATCH",
                    "/api/lessons/\(API.segment(trainer))/\(API.segment(lesson.id))",
                    body: ["action": action, "keepTime": keepTime],
                    as: MessageResponse.self
                )
                notice = response.message
                error = nil
            } catch {
                self.error = error.localizedDescription
            }
            await loadCalendar()
        }
    }
}

// Shown instead of content that needs an account.
struct SignInPrompt: View {
    let icon: String
    let title: String
    let text: String
    let onSignIn: () -> Void

    var body: some View {
        VStack(spacing: 14) {
            Image(systemName: icon)
                .font(.system(size: 40, weight: .semibold))
                .foregroundStyle(Theme.accent)
                .frame(width: 84, height: 84)
                .background(Circle().fill(Theme.subtle))
            Text(title)
                .font(.title2.weight(.heavy))
                .foregroundStyle(Theme.ink)
            Text(text)
                .font(.callout)
                .foregroundStyle(Theme.inkMuted)
                .multilineTextAlignment(.center)
            Button("Přihlásit se", action: onSignIn)
                .buttonStyle(PrimaryButtonStyle())
                .padding(.top, 4)
            Text("Nemáš účet? Založíš si ho v přihlášení.")
                .font(.footnote)
                .foregroundStyle(Theme.inkSoft)
        }
        .padding(.vertical, 10)
        .card(padding: 22)
    }
}

struct EmptyCard: View {
    let icon: String
    let title: String
    let text: String

    var body: some View {
        HStack(spacing: 14) {
            Image(systemName: icon)
                .font(.title2)
                .foregroundStyle(Theme.inkSoft)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.subheadline.weight(.bold)).foregroundStyle(Theme.ink)
                Text(text).font(.footnote).foregroundStyle(Theme.inkMuted)
            }
            Spacer(minLength: 0)
        }
        .card()
    }
}

struct LessonSummary: View {
    let lesson: TrainerLesson
    let showName: Bool

    private var statusStyle: KindStyle {
        switch lesson.status {
        case "confirmed": return Theme.training
        case "pending": return Theme.cleanup
        default: return Theme.closed
        }
    }

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            VStack(spacing: 2) {
                Text(Dates.shortWeekday(lesson.date)).font(.caption.weight(.bold))
                Text(Dates.dayNumber(lesson.date)).font(.title3.weight(.heavy))
            }
            .foregroundStyle(Theme.accent)
            .frame(width: 48, height: 54)
            .background(RoundedRectangle(cornerRadius: 12).fill(Theme.subtle))

            VStack(alignment: .leading, spacing: 4) {
                Text("\(lesson.start)–\(lesson.end)")
                    .font(.headline.monospacedDigit())
                    .foregroundStyle(Theme.ink)
                if showName {
                    Text(lesson.requester).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.ink)
                } else if let partner = lesson.partner, !partner.isEmpty {
                    Text("s partnerem/kou \(partner)").font(.subheadline).foregroundStyle(Theme.inkMuted)
                }
                if let note = lesson.note, !note.isEmpty {
                    Text(note).font(.footnote).foregroundStyle(Theme.inkMuted)
                }
            }
            Spacer(minLength: 4)
            Badge(text: lesson.statusLabel, style: statusStyle)
        }
    }
}

struct LessonCard: View {
    let lesson: TrainerLesson
    let showName: Bool
    // "accept-move" / "decline-move": the dancer's answer to a move.
    var onMove: ((String) -> Void)? = nil
    let onCancel: () -> Void
    @State private var isConfirming = false

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            LessonSummary(lesson: lesson, showName: showName)
            if let text = lesson.moveText(isTrainer: showName) {
                Label(text, systemImage: "exclamationmark.circle.fill")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(Theme.cleanup.ink)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 8)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(RoundedRectangle(cornerRadius: 10).fill(Theme.cleanup.background))
            }
            if let onMove, lesson.isAskingMove {
                HStack(spacing: 10) {
                    Button("Potvrdit posun") { onMove("accept-move") }
                        .buttonStyle(PrimaryButtonStyle())
                    Button("Nechci") { onMove("decline-move") }
                        .buttonStyle(SecondaryButtonStyle())
                }
            }
            HStack(spacing: 10) {
                if showName, let phone = lesson.phone, !phone.isEmpty, let url = whatsappURL(phone: phone) {
                    Link(destination: url) {
                        Label("WhatsApp", systemImage: "message.fill")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(.white)
                            .frame(maxWidth: .infinity, minHeight: 40)
                            .background(Capsule().fill(Color(red: 0.15, green: 0.68, blue: 0.38)))
                    }
                }
                Button("Zrušit lekci") { isConfirming = true }
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(Theme.busy.ink)
                    .frame(maxWidth: .infinity, minHeight: 40)
                    .background(Capsule().fill(Theme.busy.background))
            }
        }
        .card()
        .alert("Zrušit lekci \(Dates.dayTitle(lesson.date)) \(lesson.start)?", isPresented: $isConfirming) {
            Button("Zpět", role: .cancel) {}
            Button("Zrušit lekci", role: .destructive, action: onCancel)
        }
    }

    private func whatsappURL(phone: String) -> URL? {
        let text = "Ahoj, připomínám lekci \(Dates.dayTitle(lesson.date)) \(lesson.start)–\(lesson.end)."
        var components = URLComponents(string: "https://wa.me/\(phone.filter(\.isNumber))")
        components?.queryItems = [URLQueryItem(name: "text", value: text)]
        return components?.url
    }
}

extension LessonSlot: Identifiable {
    var id: String { "\(date)-\(start)" }
}

struct LessonRequestView: View {
    let slot: LessonSlot
    let calendar: TrainerCalendar?
    let onDone: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var partner: String
    @State private var note = ""
    @State private var isSending = false
    @State private var error: String?

    init(slot: LessonSlot, calendar: TrainerCalendar?, partner: String, onDone: @escaping (String) -> Void) {
        self.slot = slot
        self.calendar = calendar
        self.onDone = onDone
        _partner = State(initialValue: partner)
    }

    var body: some View {
        BrandSheet(
            title: "Objednat lekci",
            subtitle: calendar?.trainerName,
            primaryTitle: "Objednat lekci",
            isWorking: isSending,
            onPrimary: { Task { await send() } }
        ) {
            VStack(alignment: .leading, spacing: 6) {
                Badge(text: "Volný termín", style: Theme.free)
                Text("\(slot.start)–\(slot.end)").font(.largeTitle.weight(.heavy).monospacedDigit())
                Text(Dates.dayTitle(slot.date).capitalized(with: Dates.czech))
                    .font(.subheadline.weight(.semibold))
            }
            .foregroundStyle(Theme.free.ink)
            .padding(18)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(Theme.free.background))
            .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(Theme.free.line, lineWidth: 1))

            if let shift = slot.shiftTo {
                Label(
                    "Před tímto časem je ještě volno. Lekce se obsazují od začátku, takže pokud se dřívější čas nezaplní, posune se tvoje lekce 24 h předem na \(shift.start)–\(shift.end) a dostaneš hodinu na potvrzení.",
                    systemImage: "exclamationmark.circle.fill"
                )
                .font(.footnote.weight(.semibold))
                .foregroundStyle(Theme.cleanup.ink)
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(RoundedRectangle(cornerRadius: 12).fill(Theme.cleanup.background))
            }

            VStack(spacing: 14) {
                FieldBox(label: "Partner/ka (prázdné = sólo)") {
                    TextField("jméno", text: $partner)
                }
                NoteField(label: "Poznámka pro trenéra", placeholder: "na čem chcete pracovat", text: $note)
            }
            .card()

            FieldNote(text: "Lekce platí, až ji trenér potvrdí.")

            if let error {
                ErrorBanner(text: error)
            }
        }
        .presentationDetents([.large])
    }

    private func send() async {
        guard let trainer = calendar?.trainer else { return }

        isSending = true
        defer { isSending = false }

        do {
            let response = try await API.send(
                "POST",
                "/api/lessons/\(API.segment(trainer))",
                body: [
                    "date": slot.date,
                    "end": slot.end,
                    "note": note.trimmingCharacters(in: .whitespacesAndNewlines),
                    "partner": partner.trimmingCharacters(in: .whitespaces),
                    "start": slot.start,
                ],
                as: MessageResponse.self
            )
            onDone(response.message ?? "Žádost je odeslaná.")
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

// The trainer writes a lesson in for somebody without an account (as on the
// web: any free time, confirmed right away).
struct GuestLessonView: View {
    let calendar: TrainerCalendar
    // A free slot picked in the week calendar fills in the day and time.
    var slot: LessonBlock? = nil
    let onDone: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var guest = ""
    @State private var partner = ""
    @State private var phone = ""
    @State private var note = ""
    @State private var day = Date()
    @State private var start = "17:00"
    @State private var end = "17:45"
    @State private var isSaving = false
    @State private var error: String?

    var body: some View {
        BrandSheet(
            title: "Zapsat lekci",
            subtitle: "Pro hosta bez účtu",
            primaryTitle: "Zapsat lekci",
            primaryDisabled: guest.trimmingCharacters(in: .whitespaces).isEmpty,
            isWorking: isSaving,
            onPrimary: { Task { await save() } }
        ) {
            VStack(spacing: 14) {
                FieldBox(label: "Jméno") {
                    TextField("kdo přijde", text: $guest)
                }
                FieldBox(label: "Partner/ka (nepovinné)") {
                    TextField("jméno", text: $partner)
                }
                FieldBox(label: "Telefon (nepovinné)") {
                    TextField("pro WhatsApp", text: $phone)
                        .keyboardType(.phonePad)
                }
            }
            .card()

            VStack(spacing: 14) {
                DateField(label: "Den", date: $day, from: Date())
                HStack(spacing: 12) {
                    TimeField(label: "Od", selection: $start)
                    TimeField(label: "Do", selection: $end)
                }
                NoteField(label: "Poznámka", placeholder: "nepovinné", text: $note)
            }
            .card()

            if let error {
                ErrorBanner(text: error)
            }
        }
        .onAppear {
            if let slot {
                day = Dates.date(slot.date) ?? day
                start = slot.start
                end = slot.end
            }
        }
        .onChange(of: start) {
            if end <= start {
                end = Dates.time(min(Dates.minutes(start) + 45, 24 * 60 - 15))
            }
        }
    }

    private func save() async {
        guard start < end else {
            error = "Konec musí být později než začátek."
            return
        }

        isSaving = true
        defer { isSaving = false }

        do {
            let response = try await API.send(
                "POST",
                "/api/lessons/\(API.segment(calendar.trainer))",
                body: [
                    "date": Dates.key(day),
                    "end": end,
                    "guest": guest.trimmingCharacters(in: .whitespaces),
                    "note": note.trimmingCharacters(in: .whitespacesAndNewlines),
                    "partner": partner.trimmingCharacters(in: .whitespaces),
                    "phone": phone.trimmingCharacters(in: .whitespaces),
                    "start": start,
                ],
                as: MessageResponse.self
            )
            onDone(response.message ?? "Lekce je zapsaná.")
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}
