import SwiftUI

// The registration for a camp and one's own registrations open over the
// screen (Info), as their own windows.
private struct CampSheets: ViewModifier {
    @State private var registering: Camp?
    @State private var sentToken: String?
    @State private var paying: CampToken?
    private var navigation: AppNavigation { AppNavigation.shared }

    func body(content: Content) -> some View {
        content
            .task {
                open()
                if Demo.opens == "register" { registering = Demo.camp }
                if Demo.opens == "payment" { paying = CampToken(id: "ukazka") }
            }
            .onChange(of: navigation.pendingCamp) { open() }
            .onChange(of: navigation.pendingRegistration) { open() }
            .sheet(item: $registering, onDismiss: {
                if let token = sentToken {
                    sentToken = nil
                    paying = CampToken(id: token)
                }
            }) { camp in
                CampRegisterView(camp: camp) { sentToken = $0 }
            }
            .sheet(item: $paying, onDismiss: {
                Task {
                    await CampModel.shared.load()
                    await InfoModel.shared.load()
                }
            }) { token in
                CampPaymentView(token: token.id)
            }
    }

    private func open() {
        if let token = navigation.pendingRegistration {
            navigation.pendingRegistration = nil
            paying = CampToken(id: token)
        }
        guard let id = navigation.pendingCamp else { return }
        navigation.pendingCamp = nil
        if let camp = CampModel.shared.camps.first(where: { $0.id == id }) {
            registering = camp
        } else {
            // Not loaded yet, or just opened.
            Task {
                await CampModel.shared.load()
                registering = CampModel.shared.camps.first { $0.id == id }
            }
        }
    }
}

extension View {
    func campSheets() -> some View { modifier(CampSheets()) }
}

// Moje přihlášky. Somebody who registered others too can hide them here; the
// registrations stay.
struct MyCampsSection: View {
    @State private var isOpen = false
    @State private var isBusy = false
    @State private var error: String?
    private var model: CampModel { CampModel.shared }

    var body: some View {
        if !model.mine.isEmpty || !model.hiddenMine.isEmpty {
            SectionTitle(text: "Moje přihlášky", systemImage: "checkmark.seal")
                .padding(.top, 4)
            if let error { ErrorBanner(text: error) }
            ForEach(model.mine) { row($0, isHidden: false) }
            if model.mine.filter({ model.ownTokens.contains($0.token) }).count > 1 {
                textButton("Skrýt všechny", "eye.slash") { hide(true) }
            }
            if !model.hiddenMine.isEmpty {
                textButton("Skryté přihlášky (\(model.hiddenMine.count))", isOpen ? "chevron.up" : "chevron.down") { isOpen.toggle() }
                if isOpen {
                    ForEach(model.hiddenMine) { row($0, isHidden: true) }
                    if model.hiddenMine.count > 1 {
                        textButton("Vrátit všechny", "eye") { hide(false) }
                    }
                }
            }
        }
    }

    private func row(_ item: MyCamp, isHidden: Bool) -> some View {
        HStack(spacing: 4) {
            Button { AppNavigation.shared.pendingRegistration = item.token } label: { MyCampRow(item: item) }
                .buttonStyle(.plain)
            if model.ownTokens.contains(item.token) {
                Button { hide(!isHidden, token: item.token) } label: {
                    Image(systemName: isHidden ? "eye" : "eye.slash")
                        .foregroundStyle(Theme.inkMuted)
                        .frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .disabled(isBusy)
                .accessibilityLabel(isHidden ? "Vrátit přihlášku" : "Skrýt přihlášku")
            }
        }
    }

    private func textButton(_ text: String, _ systemImage: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Label(text, systemImage: systemImage)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(Theme.accent)
                .frame(maxWidth: .infinity, minHeight: 40, alignment: .leading)
                .padding(.horizontal, 4)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(isBusy)
    }

    private func hide(_ isHidden: Bool, token: String? = nil) {
        isBusy = true
        Task {
            do {
                try await model.hide(isHidden, token: token)
                error = nil
            } catch {
                self.error = error.localizedDescription
            }
            isBusy = false
        }
    }
}

struct MyCampRow: View {
    let item: MyCamp

    var body: some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 3) {
                Text(item.title).font(.body.weight(.semibold)).foregroundStyle(Theme.ink)
                if let name = item.name { Text(name).font(.subheadline).foregroundStyle(Theme.ink) }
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

// A day or a meal that can be switched on and off.
struct ChoiceChip: View {
    let title: String
    var detail: String?
    var warning: String?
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
                        Text(detail).font(.caption).foregroundStyle(Theme.inkMuted)
                    }
                    if let warning {
                        Text(warning).font(.caption.weight(.semibold)).foregroundStyle(Theme.busy.ink)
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
    @State private var arrival = "day"
    @State private var departure = "day"
    @State private var diet = ""
    @State private var health = ""
    @State private var consent = false
    // For the timetable in the app; the account goes after the camp.
    @State private var username = ""
    @State private var password = ""
    @State private var passwordAgain = ""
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
    private var amount: Int? { camp.amount(days: days.count, isCouple: isCouple, accommodation: accommodation ?? "camp", meals: meals) }

    private func count(_ trainer: CampTrainer) -> Int {
        min(lessons[trainer.id] ?? 0, camp.lessonLimit(trainer, on: chosen))
    }

    private var lessonsText: String? { camp.lessonsTotal(camp.trainers.map { (count($0), $0.price, $0.currency) }) }

    private var asksLogin: Bool { camp.takesLogin == true && !session.isSignedIn }

    private var isLoginReady: Bool {
        !asksLogin || (username.trimmingCharacters(in: .whitespaces).count >= 3 && password.count >= 8 && !passwordAgain.isEmpty)
    }

    private var isReady: Bool {
        isLoginReady && !days.isEmpty && accommodation != nil && consent && (camp.asksHealth != true || !health.isEmpty)
            && (camp.phoneRequired != true || phone.filter(\.isNumber).count >= 9)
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
            if let notice = camp.notice, !notice.isEmpty {
                Label(notice, systemImage: "exclamationmark.triangle.fill")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(Theme.cleanup.ink)
                    .padding(14)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(RoundedRectangle(cornerRadius: 14).fill(Theme.cleanup.background))
                    .overlay(RoundedRectangle(cornerRadius: 14).stroke(Theme.cleanup.line, lineWidth: 1.5))
            }
            VStack(alignment: .leading, spacing: 8) {
                if !camp.description.isEmpty {
                    Text(camp.description).font(.subheadline).foregroundStyle(Theme.inkMuted)
                }
                if !camp.place.isEmpty { InfoLine(label: "Místo", value: camp.place) }
                InfoLine(label: "Tance", value: camp.styleLabel)
                if let arrival = camp.arrivalInfo, !arrival.isEmpty { InfoLine(label: "Příjezd", value: arrival) }
                if let departure = camp.departureInfo, !departure.isEmpty { InfoLine(label: "Odjezd", value: departure) }
                if !camp.trainers.isEmpty {
                    InfoLine(label: "Trenéři", value: camp.trainers.map(\.name).joined(separator: ", "))
                }
                if let deadline = camp.deadline { InfoLine(label: "Přihlášky do", value: Dates.shortDay(deadline)) }
            }
            .card()
            if let sections = camp.sections, !sections.isEmpty {
                VStack(spacing: 10) {
                    ForEach(sections) { section in
                        DisclosureGroup {
                            Text(section.text)
                                .font(.subheadline)
                                .foregroundStyle(Theme.inkMuted)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .padding(.top, 6)
                        } label: {
                            Text(section.title).font(.body.weight(.semibold)).foregroundStyle(Theme.ink)
                        }
                        .tint(Theme.accent)
                        if section.id != sections.last?.id { Divider() }
                    }
                }
                .card()
            }
            if camp.isExternal == true {
                Label(
                    session.isSignedIn
                        ? "Ceny jsou pro tanečníky mimo TK Koškovi. Jsi člen a nemáš slevu? Ozvi se správci, ať tvůj účet označí."
                        : "Ceny jsou pro tanečníky mimo TK Koškovi. Členové klubu mají slevu, přihlas se v Účtu.",
                    systemImage: "tag"
                )
                .font(.subheadline.weight(.medium))
                .foregroundStyle(Theme.training.ink)
                .padding(14)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(RoundedRectangle(cornerRadius: 14).fill(Theme.training.background))
            }
            if isFull { fullNotice }
            daysCard
            if choices.count > 1 { accommodationCard }
            if !camp.meals.isEmpty { mealsCard }
            if !camp.trainers.isEmpty { trainersCard }
            personCard
            if asksLogin { loginCard }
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
        return "Na soustředění můžeš přijet s vlastním ubytováním, cena bez ubytování je \(Camp.czk(price)) \(camp.priceUnit)."
    }

    private var daysCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            CardHead(title: "Které dny přijedeš", note: priceNote)
            ForEach(camp.sortedDays) { day in
                let free = camp.freePlaces?[day.date]

                ChoiceChip(
                    title: Dates.shortDay(day.date),
                    detail: [
                        [day.program, day.note ?? ""].filter { !$0.isEmpty }.joined(separator: " · "),
                        free.map { $0 > 0 ? "ubytování: \($0) \(Camp.plural($0, "volné místo", "volná místa", "volných míst"))" : "" } ?? "",
                    ].filter { !$0.isEmpty }.joined(separator: "\n"),
                    warning: (free ?? 1) <= 0 ? "ubytování je obsazené" : nil,
                    isOn: chosen.contains(day.date)
                ) {
                    guard camp.wholeOnly != true else { return }
                    if chosen.remove(day.date) == nil { chosen.insert(day.date) }
                }
            }
            if camp.wholeOnly == true {
                FieldNote(text: "Soustředění jde jen celé.")
            } else if camp.isWhole, !days.isEmpty, days.count < camp.days.count {
                FieldNote(text: "Cena je poměrná podle počtu dní (\(days.count) z \(camp.days.count)).")
            }
            if let first = days.first, let last = days.last {
                MenuField(label: "Příjezd \(Dates.shortDay(first))", options: Camp.arrivals, selection: $arrival)
                MenuField(label: "Odjezd \(Dates.shortDay(last))", options: Camp.departures, selection: $departure)
            }
        }
        .card()
    }

    private var priceNote: String {
        let price = isOwn ? camp.ownPricePerDay : camp.pricePerDay
        return price.map { "\(Camp.czk($0)) \(camp.priceUnit)" } ?? "cena bez ubytování dohodou"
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
                : camp.ownPricePerDay.map { "Bez ubytování je to \(Camp.czk($0)) \(camp.priceUnit)." } ?? "Částku bez ubytování s tebou domluví organizátor.")
        }
        .card()
    }

    private var mealsCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            CardHead(title: "Jídlo a další", note: "v ceně")
            FieldNote(text: camp.meals.contains { $0.discount != nil }
                ? "Odškrtni, co nechceš, cena se o to sníží (částka je za osobu)."
                : "Odškrtni, co nechceš, ať víme, kolik toho objednat.")
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 140), spacing: 8)], spacing: 8) {
                ForEach(camp.meals) { meal in
                    ChoiceChip(title: meal.name, detail: meal.discount.map(Camp.czk), isOn: meals.contains(meal.id)) {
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
            FieldNote(text: "Kolik lekcí bys u koho chtěl/a\((camp.maxLessons ?? 0) > 0 ? ", nejvýš \(camp.maxLessons ?? 0) u jednoho trenéra" : ""). Je to předběžné, organizátor je potvrdí podle počtu přihlášek.")
            ForEach(camp.trainers) { trainer in
                let most = camp.lessonLimit(trainer, on: chosen)

                VStack(alignment: .leading, spacing: 6) {
                    Text(trainer.name).font(.body.weight(.semibold)).foregroundStyle(Theme.ink)
                    Text("\(Camp.money(trainer.price, trainer.currency)) za lekci · učí \(trainer.days.sorted().map(Dates.shortDay).joined(separator: ", "))")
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
            FieldBox(label: camp.phoneRequired == true ? "Telefon" : "Telefon (nepovinné)") {
                TextField("777 123 456", text: $phone).keyboardType(.phonePad).textContentType(.telephoneNumber)
            }
            FieldBox(label: "Klub (nepovinné)") { TextField("TK Koškovi", text: $club) }
            if !camp.meals.isEmpty {
                FieldBox(label: "Alergie a dieta (nepovinné)") { TextField("např. bez lepku", text: $diet) }
            }
            if camp.asksHealth == true {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Zdravotní způsobilost\(isCouple ? " (oba)" : "")").font(.footnote.weight(.semibold)).foregroundStyle(Theme.inkMuted)
                    ForEach(Camp.healthChoices, id: \.0) { choice in
                        ChoiceChip(title: choice.1, isOn: health == choice.0) { health = choice.0 }
                    }
                }
            }
            NoteField(
                label: "Poznámka (nepovinné)",
                placeholder: "např. s kým chceš na pokoj",
                text: $note
            )
        }
        .card()
    }

    private var loginCard: some View {
        VStack(alignment: .leading, spacing: 14) {
            CardHead(title: "Přihlášení do aplikace")
            FieldNote(text: "Zvol si jméno a heslo. V aplikaci pak uvidíš rozpis soustředění a svoje lekce\(isCouple ? ", stačí jeden účet pro oba" : ""). Účet je jen na tohle soustředění, po jeho skončení\(lastDay) se sám smaže.")
            FieldBox(label: "Přihlašovací jméno") {
                TextField("jana", text: $username)
                    .textContentType(.username)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
            }
            FieldBox(label: "Heslo (aspoň 8 znaků)") {
                SecureField("heslo", text: $password).textContentType(.newPassword)
            }
            FieldBox(label: "Heslo znovu") {
                SecureField("pro kontrolu", text: $passwordAgain).textContentType(.newPassword)
            }
            FieldNote(text: "Účet TK Koškovi už máš? Zavři přihlášku a nejdřív se přihlas v záložce Účet.")
        }
        .card()
    }

    private var lastDay: String { camp.sortedDays.last.map { " (\(Dates.shortDay($0.date)))" } ?? "" }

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
            if let lessonsText {
                InfoLine(label: "Lekce (na místě)", value: lessonsText)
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
            if let fees = camp.cancelFees, !fees.isEmpty {
                FieldNote(text: "Storno: \(fees.map(\.text).joined(separator: ", ")) z ceny. Přihlášku můžeš zrušit v Moje přihlášky.")
            }
            ToggleCard(title: "Souhlas", detail: "Souhlasím\((camp.sections ?? []).isEmpty && (camp.cancelFees ?? []).isEmpty ? "" : " s podmínkami soustředění a s tím"), aby klub použil tyhle údaje k pořádání soustředění.", isOn: $consent)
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
        let hasLogin = asksLogin
        if hasLogin && password != passwordAgain {
            error = "Hesla do aplikace se neshodují."
            return
        }

        isSending = true
        defer { isSending = false }

        do {
            let response = try await API.send(
                "POST",
                "/api/soustredeni/\(API.segment(camp.id))/prihlasky",
                body: [
                    "username": hasLogin ? username.trimmingCharacters(in: .whitespaces) : "",
                    "password": hasLogin ? password : "",
                    "accommodation": accommodation ?? "camp",
                    "arrival": arrival,
                    "departure": departure,
                    "club": club,
                    "consent": consent,
                    "days": days,
                    "email": email.trimmingCharacters(in: .whitespaces),
                    "firstName": firstName,
                    "diet": diet,
                    "health": health,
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
            // Signed in with the new login.
            if hasLogin { await session.refresh() }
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
