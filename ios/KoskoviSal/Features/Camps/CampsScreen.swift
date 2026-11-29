import SwiftUI

// Lekce → Soustředění: one's own registrations and the camps to register for.
struct CampsScreen: View {
    @Environment(SessionModel.self) private var session
    @Environment(\.refreshApp) private var refreshApp
    @State private var registering: Camp?
    @State private var sentToken: String?
    @State private var paying: CampToken?
    private var model: CampModel { CampModel.shared }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    if let error = model.error {
                        ErrorBanner(text: error)
                    }

                    if !model.mine.isEmpty {
                        SectionTitle(text: "Moje přihlášky", systemImage: "checkmark.seal")
                        ForEach(model.mine) { item in
                            Button { paying = CampToken(id: item.token) } label: { MyCampRow(item: item) }
                                .buttonStyle(.plain)
                        }
                    }

                    if !model.camps.isEmpty {
                        SectionTitle(text: "Otevřené přihlášky", systemImage: "tent")
                            .padding(.top, model.mine.isEmpty ? 0 : 6)
                        ForEach(model.camps) { camp in
                            CampCard(camp: camp) { registering = camp }
                        }
                    } else if model.mine.isEmpty {
                        EmptyCard(
                            icon: "tent",
                            title: "Teď se nikam přihlásit nejde",
                            text: "Až spustíme přihlášky na další soustředění, najdeš je tady."
                        )
                    }

                    if !session.isSignedIn {
                        FieldNote(text: "Některá soustředění jsou nejdřív jen pro členy TK Koškovi nebo pro přihlášené. Přihlásíš se v Účtu.")
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 14)
            }
            .pageBackground()
            .safeAreaInset(edge: .top, spacing: 0) {
                VStack(spacing: 0) {
                    BrandHeader(title: "Lekce", subtitle: "Soustředění")
                    LessonsSwitcher()
                }
            }
            .toolbar(.hidden, for: .navigationBar)
            .refreshable {
                async let camps: Void = model.load()
                async let app: Void = refreshApp()
                _ = await (camps, app)
            }
            .task {
                await model.load()
                openPending()
                if Demo.opens == "register" { registering = model.camps.first }
                if Demo.opens == "payment" { paying = CampToken(id: "ukazka") }
            }
            .onChange(of: AppNavigation.shared.pendingCamp) { openPending() }
            .sheet(item: $registering, onDismiss: {
                if let token = sentToken {
                    sentToken = nil
                    paying = CampToken(id: token)
                }
            }) { camp in
                CampRegisterView(camp: camp) { sentToken = $0 }
            }
            .sheet(item: $paying) { token in
                CampPaymentView(token: token.id)
            }
        }
    }

    // A camp opened from Info.
    private func openPending() {
        guard let id = AppNavigation.shared.pendingCamp else { return }
        AppNavigation.shared.pendingCamp = nil
        if let camp = model.camps.first(where: { $0.id == id }) {
            registering = camp
        }
    }
}

private struct MyCampRow: View {
    let item: MyCamp

    var body: some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 3) {
                Text(item.title).font(.body.weight(.semibold)).foregroundStyle(Theme.ink)
                Text(Camp.range(item.from, item.to)).font(.footnote).foregroundStyle(Theme.inkMuted)
            }
            Spacer(minLength: 6)
            Badge(text: item.state, style: style)
            Image(systemName: "chevron.right").font(.caption.weight(.bold)).foregroundStyle(Theme.inkSoft)
        }
        .card(padding: 14)
        .contentShape(Rectangle())
    }

    private var style: KindStyle {
        if item.cancelledAt != nil { return Theme.closed }
        return item.paidAt != nil ? Theme.free : Theme.cleanup
    }
}

private struct CampCard: View {
    let camp: Camp
    let onRegister: () -> Void

    private var left: Int? { camp.free(on: camp.days.map(\.date)) }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 14) {
                Image(systemName: "tent")
                    .font(.headline)
                    .foregroundStyle(.white)
                    .frame(width: 44, height: 44)
                    .background(RoundedRectangle(cornerRadius: 13).fill(Theme.gradient))
                VStack(alignment: .leading, spacing: 2) {
                    Text(camp.title).font(.headline).foregroundStyle(Theme.ink)
                    Text(camp.range).font(.subheadline).foregroundStyle(Theme.inkMuted)
                }
                Spacer(minLength: 4)
            }
            VStack(spacing: 8) {
                if !camp.place.isEmpty { InfoLine(label: "Místo", value: camp.place) }
                InfoLine(label: "Tance", value: camp.styleLabel)
                InfoLine(label: "Cena", value: "\(Camp.czk(camp.pricePerDay)) za den a \(camp.pricePerLabel)")
                if !camp.trainers.isEmpty {
                    InfoLine(label: "Trenéři", value: camp.trainers.map(\.name).joined(separator: ", "))
                }
                if let deadline = camp.deadline { InfoLine(label: "Přihlášky do", value: Dates.shortDay(deadline)) }
            }
            if let left {
                Text(left > 0
                    ? "Ubytování: \(left) \(Camp.plural(left, "volné místo", "volná místa", "volných míst")) na celé soustředění"
                    : camp.ownAccommodation == "never"
                        ? "Ubytování na celé soustředění je obsazené."
                        : "Ubytování je obsazené, možnost soustředění s vlastním ubytováním.")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(left > 0 ? Theme.free.ink : Theme.busy.ink)
            }
            Button("Přihláška", action: onRegister)
                .buttonStyle(PrimaryButtonStyle())
        }
        .card()
    }
}

// A day or a meal that can be switched on and off.
struct ChoiceChip: View {
    let title: String
    var detail: String?
    var detailIsWarning = false
    let isOn: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 10) {
                Image(systemName: isOn ? "checkmark.circle.fill" : "circle")
                    .font(.title3)
                    .foregroundStyle(isOn ? Theme.accent : Theme.inkSoft)
                VStack(alignment: .leading, spacing: 1) {
                    Text(title).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.ink)
                    if let detail, !detail.isEmpty {
                        Text(detail)
                            .font(.caption.weight(detailIsWarning ? .semibold : .regular))
                            .foregroundStyle(detailIsWarning ? Theme.busy.ink : Theme.inkMuted)
                    }
                }
                .multilineTextAlignment(.leading)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 10)
            .background(RoundedRectangle(cornerRadius: 13).fill(isOn ? Theme.training.background : Theme.subtle))
            .overlay(RoundedRectangle(cornerRadius: 13).stroke(isOn ? Theme.training.line : Theme.line, lineWidth: 1))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isOn ? .isSelected : [])
    }
}

// --- Registration ---

struct CampRegisterView: View {
    private struct ProfileResponse: Decodable {
        struct Profile: Decodable {
            let firstName: String?
            let lastName: String?
            let email: String?
            let partnerName: String?
        }

        let profile: Profile
    }

    let onSent: (String) -> Void
    @Environment(SessionModel.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var camp: Camp
    @State private var chosen: Set<String>
    @State private var meals: Set<String>
    @State private var lessons: [String: Int] = [:]
    @State private var wanted = "camp"
    @State private var isCouple = false
    @State private var firstName = ""
    @State private var lastName = ""
    @State private var partnerName = ""
    @State private var email = ""
    @State private var phone = ""
    @State private var club = ""
    @State private var note = ""
    @State private var consent = false
    @State private var isPrefilled = false
    @State private var isSending = false
    @State private var error: String?

    init(camp: Camp, onSent: @escaping (String) -> Void) {
        self.onSent = onSent
        _camp = State(initialValue: camp)
        _chosen = State(initialValue: Set(camp.days.map(\.date)))
        _meals = State(initialValue: Set(camp.meals.map(\.id)))
    }

    private var days: [String] { camp.sortedDays.map(\.date).filter(chosen.contains) }
    private var people: Int { isCouple ? 2 : 1 }
    private var choices: [String] { camp.accommodations(on: days, people: people) }
    private var accommodation: String? { choices.contains(wanted) ? wanted : choices.first }
    private var isOwn: Bool { accommodation == "own" }
    private var left: Int? { camp.free(on: days) }
    private var isFull: Bool { !days.isEmpty && (left.map { $0 < people } ?? false) }
    private var amount: Int? { camp.amount(days: days.count, isCouple: isCouple, accommodation: accommodation ?? "camp") }

    private func count(_ trainer: CampTrainer) -> Int {
        min(lessons[trainer.id] ?? 0, camp.lessons(of: trainer, on: chosen))
    }

    private var lessonsAmount: Int { camp.trainers.reduce(0) { $0 + count($1) * $1.price } }

    private var isReady: Bool {
        !days.isEmpty && accommodation != nil && consent
            && !firstName.trimmingCharacters(in: .whitespaces).isEmpty
            && !lastName.trimmingCharacters(in: .whitespaces).isEmpty
            && email.contains("@")
            && (!isCouple || !partnerName.trimmingCharacters(in: .whitespaces).isEmpty)
    }

    var body: some View {
        BrandSheet(
            title: camp.title,
            subtitle: camp.range,
            primaryTitle: accommodation == nil ? "Obsazeno" : isOwn ? "Odeslat (vlastní ubytování)" : "Odeslat přihlášku",
            primaryDisabled: !isReady,
            isWorking: isSending,
            onPrimary: { Task { await send() } }
        ) {
            if !camp.description.isEmpty {
                Text(camp.description)
                    .font(.subheadline)
                    .foregroundStyle(Theme.inkMuted)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .card()
            }
            if isFull { fullNotice }
            daysCard
            if choices.count > 1 { accommodationCard }
            if !camp.meals.isEmpty { mealsCard }
            if !camp.trainers.isEmpty { trainersCard }
            personCard
            summaryCard
            if let error { ErrorBanner(text: error) }
        }
        .task { await prepare() }
    }

    // In red: the accommodation is taken, and what is still possible.
    private var fullNotice: some View {
        let canOwn = camp.ownAccommodation != "never"
        let rest = left ?? 0

        return HStack(alignment: .top, spacing: 12) {
            Image(systemName: canOwn ? "bed.double.fill" : "exclamationmark.triangle.fill")
                .font(.title3)
            VStack(alignment: .leading, spacing: 4) {
                Text(rest > 0
                    ? "Ubytování: zbývá už jen \(rest) \(Camp.plural(rest, "místo", "místa", "míst")), pro pár nestačí."
                    : "Ubytování na tyhle dny je obsazené.")
                    .font(.headline)
                Text(canOwn ? ownText : "Zkus vybrat jiné dny, nebo se ozvi organizátorovi, kdyby se nějaké místo uvolnilo.")
                    .font(.subheadline.weight(.medium))
            }
        }
        .foregroundStyle(Theme.busy.ink)
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(Theme.busy.background))
        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(Theme.busy.line, lineWidth: 1.5))
    }

    private var ownText: String {
        guard let price = camp.ownPricePerDay else {
            return "Na soustředění můžeš přijet s vlastním ubytováním – upravenou částku bez ubytování s tebou domluvíme."
        }
        return "Na soustředění můžeš přijet s vlastním ubytováním, cena bez ubytování je \(Camp.czk(price)) za den a \(camp.pricePerLabel)."
    }

    private var daysCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            CardHead(title: "Které dny přijedeš", note: priceNote)
            ForEach(camp.sortedDays) { day in
                let free = camp.freePlaces?[day.date]

                VStack(spacing: 0) {
                    ChoiceChip(
                        title: Dates.shortDay(day.date),
                        detail: [
                            [day.program, day.note ?? ""].filter { !$0.isEmpty }.joined(separator: " · "),
                            free.map { $0 > 0 ? "ubytování: \($0) \(Camp.plural($0, "volné místo", "volná místa", "volných míst"))" : "ubytování je obsazené" } ?? "",
                        ].filter { !$0.isEmpty }.joined(separator: "\n"),
                        detailIsWarning: (free ?? 1) <= 0,
                        isOn: chosen.contains(day.date)
                    ) {
                        if chosen.remove(day.date) == nil { chosen.insert(day.date) }
                    }
                }
            }
        }
        .card()
    }

    private var priceNote: String {
        let price = isOwn ? camp.ownPricePerDay : camp.pricePerDay
        return price.map { "\(Camp.czk($0)) za den a \(camp.pricePerLabel)" } ?? "cena bez ubytování dohodou"
    }

    private var accommodationCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            CardHead(title: "Ubytování")
            ChoicePills(
                options: choices.map { ($0, $0 == "own" ? "Vlastní" : "S ubytováním") },
                selection: Binding(get: { accommodation ?? "camp" }, set: { wanted = $0 })
            )
            FieldNote(text: !isOwn
                ? "Ubytování je v ceně."
                : camp.ownPricePerDay.map { "Bez ubytování je to \(Camp.czk($0)) za den." } ?? "Částku bez ubytování s tebou domluví organizátor.")
        }
        .card()
    }

    private var mealsCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            CardHead(title: "Jídlo a další", note: "v ceně")
            FieldNote(text: "Odškrtni, co nechceš, ať víme, kolik toho objednat.")
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 140), spacing: 8)], spacing: 8) {
                ForEach(camp.meals) { meal in
                    ChoiceChip(title: meal.name, isOn: meals.contains(meal.id)) {
                        if meals.remove(meal.id) == nil { meals.insert(meal.id) }
                    }
                }
            }
        }
        .card()
    }

    private var trainersCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            CardHead(title: "Lekce s trenéry", note: "platí se na místě")
            FieldNote(text: "Kolik lekcí bys u koho chtěl/a. Je to předběžné, organizátor je potvrdí podle počtu přihlášek.")
            ForEach(camp.trainers) { trainer in
                let most = camp.lessons(of: trainer, on: chosen)

                VStack(alignment: .leading, spacing: 6) {
                    Text(trainer.name).font(.body.weight(.semibold)).foregroundStyle(Theme.ink)
                    Text("\(Camp.czk(trainer.price)) za lekci · učí \(trainer.days.sorted().map(Dates.shortDay).joined(separator: ", "))")
                        .font(.caption)
                        .foregroundStyle(Theme.inkMuted)
                    if most > 0 {
                        Stepper(
                            "Lekcí: \(count(trainer))",
                            value: Binding(get: { count(trainer) }, set: { lessons[trainer.id] = $0 }),
                            in: 0...most
                        )
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(Theme.ink)
                    } else {
                        Text("Ve vybraných dnech neučí.").font(.caption.weight(.semibold)).foregroundStyle(Theme.inkSoft)
                    }
                }
                if trainer.id != camp.trainers.last?.id { Divider() }
            }
        }
        .card()
    }

    private var personCard: some View {
        VStack(alignment: .leading, spacing: 14) {
            CardHead(title: "Kdo se hlásí")
            ChoicePills(
                options: [("one", "Jednotlivec"), ("couple", "Pár")],
                selection: Binding(get: { isCouple ? "couple" : "one" }, set: { isCouple = $0 == "couple" })
            )
            HStack(spacing: 12) {
                FieldBox(label: "Jméno") { TextField("Jana", text: $firstName).textContentType(.givenName) }
                FieldBox(label: "Příjmení") { TextField("Nováková", text: $lastName).textContentType(.familyName) }
            }
            if isCouple {
                FieldBox(label: "Partner/ka (jméno a příjmení)") { TextField("jméno", text: $partnerName) }
            }
            FieldBox(label: "E-mail") {
                TextField("jana@seznam.cz", text: $email)
                    .keyboardType(.emailAddress)
                    .textContentType(.emailAddress)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
            }
            FieldBox(label: "Telefon (nepovinné)") {
                TextField("777 123 456", text: $phone).keyboardType(.phonePad).textContentType(.telephoneNumber)
            }
            FieldBox(label: "Klub (nepovinné)") { TextField("TK Koškovi", text: $club) }
            NoteField(
                label: "Poznámka (nepovinné)",
                placeholder: camp.meals.isEmpty ? "cokoli důležitého" : "např. vegetariánské jídlo, s kým na pokoj",
                text: $note
            )
        }
        .card()
    }

    private var summaryCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            CardHead(title: "Souhrn")
            InfoLine(
                label: "Soustředění, \(days.count) \(Camp.plural(days.count, "den", "dny", "dní"))\(isCouple && camp.pricePer == "person" ? " × 2 osoby" : "")",
                value: amount.map(Camp.czk) ?? "dohodou"
            )
            if camp.places > 0 || isOwn {
                InfoLine(label: "Ubytování", value: isOwn ? "vlastní" : accommodation == nil ? "obsazené" : "v ceně")
            }
            if lessonsAmount > 0 {
                InfoLine(label: "Lekce (na místě)", value: Camp.czk(lessonsAmount))
            }
            Divider()
            HStack(alignment: .firstTextBaseline) {
                Text(amount == nil ? "Cena" : "Zaplatíš teď").font(.headline).foregroundStyle(Theme.ink)
                Spacer()
                Text(amount.map(Camp.czk) ?? "dohodou").font(.title2.weight(.heavy)).foregroundStyle(Theme.ink)
            }
            FieldNote(text: (amount == nil
                ? "Částku bez ubytování s tebou domluví organizátor. QR kód k platbě pak najdeš u své přihlášky."
                : "Po odeslání uvidíš QR kód k platbě.") + " Lekce se doplácejí na místě.")
            ToggleCard(title: "Souhlas", detail: "Souhlasím, aby klub použil tyhle údaje k pořádání soustředění.", isOn: $consent)
        }
        .card()
    }

    private func prepare() async {
        await refreshCamp()
        guard !isPrefilled else { return }
        isPrefilled = true
        guard session.isSignedIn, !Demo.isOn else { return }
        if session.info?.clubMember == true && club.isEmpty { club = "TK Koškovi" }
        guard let profile = try? await API.get("/api/account/profile", as: ProfileResponse.self).profile else { return }
        if firstName.isEmpty { firstName = profile.firstName ?? "" }
        if lastName.isEmpty { lastName = profile.lastName ?? "" }
        if email.isEmpty { email = profile.email ?? "" }
        if partnerName.isEmpty { partnerName = profile.partnerName ?? "" }
    }

    // The places left now.
    private func refreshCamp() async {
        guard !Demo.isOn,
              let response = try? await API.get("/api/soustredeni/\(API.segment(camp.id))", as: CampResponse.self) else { return }
        camp = response.camp
        camp.freePlaces = response.freePlaces
    }

    private func send() async {
        isSending = true
        defer { isSending = false }

        do {
            let response = try await API.send(
                "POST",
                "/api/soustredeni/\(API.segment(camp.id))/prihlasky",
                body: [
                    "accommodation": accommodation ?? "camp",
                    "club": club,
                    "consent": consent,
                    "days": days,
                    "email": email.trimmingCharacters(in: .whitespaces),
                    "firstName": firstName,
                    "isCouple": isCouple,
                    "lastName": lastName,
                    "lessons": Dictionary(uniqueKeysWithValues: camp.trainers.map { ($0.id, count($0)) }),
                    "meals": camp.meals.map(\.id).filter(meals.contains),
                    "note": note,
                    "partnerName": partnerName,
                    "phone": phone,
                ],
                as: CampRegisterResponse.self
            )
            if let token = response.token {
                CampModel.shared.remember(token)
                onSent(token)
            }
            await CampModel.shared.load()
            dismiss()
        } catch {
            self.error = error.localizedDescription
            await refreshCamp()
        }
    }
}

// A card's title with a note on the right.
struct CardHead: View {
    let title: String
    var note: String?

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(title).font(.headline).foregroundStyle(Theme.ink)
            Spacer(minLength: 10)
            if let note {
                Text(note).font(.footnote.weight(.semibold)).foregroundStyle(Theme.accent).multilineTextAlignment(.trailing)
            }
        }
    }
}
