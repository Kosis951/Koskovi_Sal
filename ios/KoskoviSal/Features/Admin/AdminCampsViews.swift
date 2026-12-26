import SwiftUI

private struct RegistrationsResponse: Decodable {
    let registrations: [CampRegistration]
}

// Správa → Soustředění: the camps, their settings and who is registered.
struct AdminCampsView: View {
    @State private var camps: [Camp] = []
    @State private var isLoading = false
    @State private var error: String?
    @State private var notice: String?
    @State private var editing: Camp?
    @State private var account = ""
    @State private var isSavingAccount = false

    var body: some View {
        ScrollView {
            VStack(spacing: 12) {
                if let notice { NoticeBanner(text: notice) }
                AdminState(isLoading: isLoading, error: error, isEmpty: camps.isEmpty, emptyText: "Zatím žádné soustředění. Přidáš ho nahoře plusem.")

                ForEach(camps) { camp in
                    VStack(alignment: .leading, spacing: 12) {
                        HStack(alignment: .top) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(camp.title).font(.headline).foregroundStyle(Theme.ink)
                                Text([camp.range, camp.styleLabel, camp.place].filter { !$0.isEmpty }.joined(separator: " · "))
                                    .font(.footnote)
                                    .foregroundStyle(Theme.inkMuted)
                            }
                            Spacer(minLength: 8)
                            Badge(
                                text: camp.isOpen ? "Spuštěné" : camp.isPlanned == true ? "Plánované" : "Vypnuté",
                                style: camp.isOpen ? Theme.free : camp.isPlanned == true ? Theme.training : Theme.closed
                            )
                        }
                        Text(Self.summary(camp)).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.ink)
                        if let free = camp.freePlaces?.values.min() {
                            Text(free > 0
                                ? "Ubytování: volno \(free) z \(camp.places) míst"
                                : free == 0 ? "Ubytování je plné (\(camp.places) míst)" : "Ubytování je přeplněné o \(-free) (\(camp.places) míst)")
                                .font(.footnote.weight(.semibold))
                                .foregroundStyle(free > 0 ? Theme.inkMuted : Theme.busy.ink)
                        }
                        Text("Uvidí: \(camp.audienceLabel)").font(.footnote).foregroundStyle(Theme.inkMuted)
                        HStack(spacing: 10) {
                            NavigationLink {
                                AdminCampRegistrationsView(camp: camp) { Task { await load() } }
                                    .toolbar(.visible, for: .navigationBar)
                            } label: {
                                Text("Přihlášky")
                            }
                            .buttonStyle(SecondaryButtonStyle())
                            Button("Upravit") { editing = camp }
                                .buttonStyle(SecondaryButtonStyle())
                            Menu {
                                Button("Kopírovat", systemImage: "doc.on.doc") { editing = Self.copy(of: camp) }
                            } label: {
                                Image(systemName: "ellipsis.circle")
                                    .font(.title2)
                                    .foregroundStyle(Theme.accent)
                                    .frame(width: 44, height: 44)
                                    .contentShape(Rectangle())
                            }
                            .accessibilityLabel("Další možnosti")
                        }
                        NavigationLink {
                            AdminCampPlanView(camp: camp).toolbar(.visible, for: .navigationBar)
                        } label: {
                            Text("Rozpis lekcí")
                        }
                        .buttonStyle(SecondaryButtonStyle())
                    }
                    .card()
                }

                VStack(spacing: 12) {
                    FieldBox(label: "Společné číslo účtu") {
                        TextField("123456789/0100", text: $account)
                            .keyboardType(.numbersAndPunctuation)
                            .autocorrectionDisabled()
                    }
                    Button("Uložit účet") { Task { await saveAccount() } }
                        .buttonStyle(SecondaryButtonStyle())
                        .disabled(isSavingAccount)
                }
                .card()
            }
            .padding(16)
        }
        .pageBackground()
        .navigationTitle("Soustředění")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button {
                    var camp = Camp()
                    camp.isPlanned = true
                    camp.pricePeriod = "camp"
                    camp.meals = [CampMeal(id: "obedy", name: "Obědy"), CampMeal(id: "svaciny", name: "Svačiny")]
                    editing = camp
                } label: {
                    Image(systemName: "plus")
                }
                .accessibilityLabel("Nové soustředění")
            }
        }
        .refreshable { await load() }
        .task { await load() }
        .sheet(item: $editing) { camp in
            AdminCampEditView(camp: camp) { message in
                notice = message
                Task {
                    await load()
                    await CampModel.shared.load()
                    await InfoModel.shared.load()
                }
            }
        }
    }

    private func saveAccount() async {
        isSavingAccount = true
        defer { isSavingAccount = false }
        Keyboard.hide()

        do {
            let response = try await API.send("PUT", "/api/soustredeni/nastaveni", body: ["account": account], as: MessageResponse.self)
            notice = response.message
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    // A new camp like this one, with its own dates and symbol.
    private static func copy(of camp: Camp) -> Camp {
        var copy = camp
        copy.id = ""
        copy.title = "\(camp.title) (kopie)"
        copy.days = []
        copy.deadline = nil
        copy.isOpen = false
        copy.payBy = nil
        copy.publicFrom = nil
        copy.vsPrefix = ""
        for index in copy.trainers.indices { copy.trainers[index].days = [] }
        return copy
    }

    private static func summary(_ camp: Camp) -> String {
        let count = camp.registrationCount ?? 0
        return "\(count) \(Camp.plural(count, "přihláška", "přihlášky", "přihlášek")), zaplaceno \(camp.paidCount ?? 0)"
    }

    private func load() async {
        if Demo.isOn {
            camps = [Demo.camp]
            if Demo.opens == "admin-edit" { editing = Demo.camp }
            return
        }

        isLoading = true
        defer { isLoading = false }

        do {
            let response = try await API.get("/api/soustredeni?vse=1", as: CampsResponse.self)
            camps = response.camps
            account = response.defaultAccount ?? ""
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }
}

// --- Who is registered ---

struct AdminCampRegistrationsView: View {
    let camp: Camp
    let onChange: () -> Void
    @State private var registrations: [CampRegistration] = []
    @State private var isLoading = false
    @State private var error: String?
    @State private var pricing: CampRegistration?
    // The names as they should be in the timetable.
    @State private var renaming: CampRegistration?
    // Registered alone, a partner is being added.
    @State private var pairing: CampRegistration?
    // Leaves earlier or comes later than registered.
    @State private var staying: CampRegistration?
    @State private var notice: String?
    @State private var firstName = ""
    @State private var lastName = ""
    @State private var partnerName = ""
    @State private var amount = ""
    @State private var deleting: CampRegistration?
    @State private var filter = "all"

    // The club's members first, then the others, by surname.
    private var listed: [CampRegistration] {
        registrations
            .filter { matches($0, filter) }
            .sorted {
                ($0.isClub == true) != ($1.isClub == true)
                    ? $0.isClub == true
                    : $0.lastName.localizedCompare($1.lastName) == .orderedAscending
            }
    }

    private func matches(_ registration: CampRegistration, _ filter: String) -> Bool {
        switch filter {
        case "unpaid": return registration.owes != nil
        case "paid": return registration.paidAt != nil
        case "cancelled": return registration.cancelledAt != nil
        default: return true
        }
    }

    private static let filters = [("all", "Všechny přihlášky"), ("unpaid", "Nezaplacené"), ("paid", "Zaplacené"), ("cancelled", "Zrušené")]

    private var active: [CampRegistration] { registrations.filter { $0.cancelledAt == nil } }

    var body: some View {
        ScrollView {
            VStack(spacing: 12) {
                AdminState(isLoading: isLoading, error: error, isEmpty: registrations.isEmpty, emptyText: "Zatím se nikdo nepřihlásil.")
                if let notice { NoticeBanner(text: notice) }
                if !registrations.isEmpty {
                    overview
                    MenuField(
                        label: "Ukázat",
                        options: Self.filters.map { option in
                            (option.0, "\(option.1) (\(registrations.filter { matches($0, option.0) }.count))")
                        },
                        selection: $filter
                    )
                    .card()
                    if filter == "unpaid" {
                        Text("Chybí \(Camp.czk(registrations.compactMap(\.owes).reduce(0, +)))")
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(Theme.busy.ink)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    ForEach(listed) { card($0) }
                    if listed.isEmpty { FieldNote(text: "Žádná taková přihláška.") }
                }
            }
            .padding(16)
        }
        .pageBackground()
        .navigationTitle(camp.title)
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await load() }
        .task { await load() }
        .sheet(item: $staying) { registration in
            RegistrationStayView(camp: camp, registration: registration) { stay in
                let answer = try await API.send(
                    "PATCH",
                    "/api/soustredeni/\(API.segment(camp.id))/prihlasky/\(registration.id)",
                    body: ["stay": stay],
                    as: MessageResponse.self
                )
                notice = answer.message.map { "\(registration.name): \($0)" }
                await load()
                onChange()
            }
        }
        .alert("Částka (Kč)", isPresented: Binding(get: { pricing != nil }, set: { if !$0 { pricing = nil } }), presenting: pricing) { registration in
            TextField("Kč", text: $amount).keyboardType(.numberPad)
            Button("Uložit") {
                if let value = Int(amount.filter(\.isNumber)) {
                    Task { await send(registration, ["amount": value]) }
                }
            }
            Button("Zpět", role: .cancel) {}
        } message: { registration in
            Text("\(registration.name) – na stránce přihlášky se podle ní ukáže QR kód.")
        }
        .alert("Upravit jméno", isPresented: Binding(get: { renaming != nil }, set: { if !$0 { renaming = nil } }), presenting: renaming) { registration in
            TextField("Jméno", text: $firstName)
            TextField("Příjmení", text: $lastName)
            if registration.isCouple { TextField("Partner/ka", text: $partnerName) }
            Button("Uložit") {
                let names = ["firstName": firstName, "lastName": lastName, "partnerName": partnerName]
                Task { await send(registration, ["names": names]) }
            }
            Button("Zpět", role: .cancel) {}
        } message: { _ in
            Text("Změní se v přihlášce, v rozpisu lekcí i na odkazech pro trenéry. Lekce zůstanou na svém místě.")
        }
        .alert("Doplnit partnera/ku", isPresented: Binding(get: { pairing != nil }, set: { if !$0 { pairing = nil } }), presenting: pairing) { registration in
            TextField("Jméno a příjmení", text: $partnerName)
            Button("Doplnit") {
                let partner = partnerName
                Task { await send(registration, ["partner": partner]) }
            }
            Button("Zpět", role: .cancel) {}
        } message: { registration in
            Text("\(registration.name) – z přihlášky bude přihláška páru, i v rozpisu lekcí. Částka se přepočítá na dva, když přihláška není zaplacená a částka nebyla domluvená zvlášť.")
        }
        .alert("Smazat přihlášku?", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }), presenting: deleting) { registration in
            Button("Smazat", role: .destructive) { Task { await delete(registration) } }
            Button("Zpět", role: .cancel) {}
        } message: { registration in
            Text("\(registration.name) – smažou se i údaje. Nejde to vrátit.")
        }
    }

    private var overview: some View {
        let total = active.reduce(0) { $0 + $1.amount }
        let paid = active.filter { $0.paidAt != nil }.reduce(0) { $0 + $1.amount }
        let open = active.filter(\.isAmountOpen).count

        return VStack(spacing: 12) {
            VStack(spacing: 8) {
                InfoLine(label: "Zaplaceno", value: "\(Camp.czk(paid)) z \(Camp.czk(total))")
                if open > 0 {
                    Text("\(open)× částka k domluvení")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(Theme.busy.ink)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            .card()

            VStack(spacing: 8) {
                CardHead(title: "Kolik lidí který den")
                ForEach(camp.sortedDays) { day in
                    let there = active.filter { $0.days.contains(day.date) }
                    let people = there.reduce(0) { $0 + $1.people }
                    let beds = there.filter { $0.accommodation == "camp" }.reduce(0) { $0 + $1.people }

                    InfoLine(
                        label: Dates.shortDay(day.date),
                        value: camp.places > 0 ? "\(people) (ubytování \(beds) z \(camp.places))" : "\(people)"
                    )
                    ForEach(camp.meals) { meal in
                        let count = there.filter { registration in registration.meals.contains { $0.id == meal.id } }.reduce(0) { $0 + $1.people }
                        InfoLine(label: "   \(meal.name)", value: "\(count)")
                    }
                    if day.id != camp.sortedDays.last?.id { Divider() }
                }
            }
            .card()

            if !camp.trainers.isEmpty {
                VStack(spacing: 8) {
                    CardHead(title: "Zájem o lekce")
                    ForEach(camp.trainers) { trainer in
                        let wanted = active.flatMap(\.lessons).filter { $0.trainerId == trainer.id }.reduce(0) { $0 + $1.count }
                        InfoLine(label: trainer.name, value: "\(wanted) z \(camp.lessons(of: trainer))")
                        // Who wants how many.
                        ForEach(active.filter { registration in registration.lessons.contains { $0.trainerId == trainer.id } }) { registration in
                            InfoLine(
                                label: "   \(registration.name)",
                                value: "\(registration.lessons.first { $0.trainerId == trainer.id }?.count ?? 0)×"
                            )
                        }
                        if trainer.id != camp.trainers.last?.id { Divider() }
                    }
                }
                .card()
            }
        }
    }

    private func card(_ registration: CampRegistration) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 6) {
                        Text(registration.name).font(.body.weight(.semibold)).foregroundStyle(Theme.ink)
                        if registration.isClub == true { Badge(text: "TK", style: Theme.training) }
                    }
                    if registration.isExternal == true {
                        Text("externí cena").font(.caption.weight(.semibold)).foregroundStyle(Theme.cleanup.ink)
                    }
                    Text([registration.email, registration.phone, registration.club].filter { !$0.isEmpty }.joined(separator: " · "))
                        .font(.caption)
                        .foregroundStyle(Theme.inkMuted)
                        .textSelection(.enabled)
                    Text(registration.days.map(Dates.shortDay).joined(separator: ", "))
                        .font(.caption)
                        .foregroundStyle(Theme.inkMuted)
                    if !registration.arrivalText.isEmpty {
                        Text(registration.arrivalText).font(.caption.weight(.semibold)).foregroundStyle(Theme.inkMuted)
                    }
                    if registration.accommodation == "own" {
                        Text("vlastní ubytování").font(.caption.weight(.semibold)).foregroundStyle(Theme.busy.ink)
                    }
                    if !camp.meals.isEmpty {
                        Text("jídlo: \(registration.meals.isEmpty ? "nic" : registration.meals.map(\.name).joined(separator: ", "))")
                            .font(.caption)
                            .foregroundStyle(Theme.inkMuted)
                    }
                    if !registration.lessons.isEmpty {
                        Text("lekce: \(registration.lessons.map { "\($0.name) \($0.count)×" }.joined(separator: ", "))")
                            .font(.caption)
                            .foregroundStyle(Theme.inkMuted)
                        if let total = camp.lessonsTotal(registration.lessons.map { ($0.count, $0.price, $0.currency) }) {
                            Text("lekce celkem: \(total)").font(.caption).foregroundStyle(Theme.inkMuted)
                        }
                    }
                    if let diet = registration.diet, !diet.isEmpty {
                        Text("alergie a dieta: \(diet)").font(.caption.weight(.semibold)).foregroundStyle(Theme.cleanup.ink)
                    }
                    if let health = Camp.healthChoices.first(where: { $0.0 == registration.health })?.1 {
                        Text("způsobilost: \(health)").font(.caption).foregroundStyle(Theme.inkMuted)
                    }
                    if !registration.note.isEmpty {
                        Text("„\(registration.note)“").font(.caption).foregroundStyle(Theme.inkMuted)
                    }
                }
                Spacer(minLength: 8)
                VStack(alignment: .trailing, spacing: 3) {
                    Text(registration.isAmountOpen ? "dohodou" : Camp.czk(registration.amount))
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(registration.isAmountOpen ? Theme.busy.ink : Theme.ink)
                    Text("VS \(registration.variableSymbol)").font(.caption2).foregroundStyle(Theme.inkSoft)
                    if let percent = registration.cancelPercent {
                        Text("storno \(percent) % = \(Camp.czk(registration.cancelFee ?? 0))")
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(Theme.busy.ink)
                        if registration.paidAt != nil {
                            Text("vrátit \(Camp.czk(registration.amount - (registration.cancelFee ?? 0)))")
                                .font(.caption2.weight(.semibold))
                                .foregroundStyle(Theme.busy.ink)
                        }
                    }
                    if registration.cancelledAt != nil {
                        Badge(text: "Zrušená", style: Theme.closed)
                    } else if registration.paidAt != nil {
                        Badge(text: "Zaplaceno", style: Theme.free)
                    }
                }
            }
            HStack(spacing: 10) {
                if (registration.cancelledAt == nil || (registration.cancelFee ?? 0) > 0) && !registration.isAmountOpen {
                    Button(registration.paidAt == nil ? "Označit zaplacené" : "Zrušit zaplacení") {
                        Task { await send(registration, ["paid": registration.paidAt == nil]) }
                    }
                    .buttonStyle(SecondaryButtonStyle())
                } else if registration.cancelledAt == nil {
                    Button("Zadat částku") { ask(registration) }
                        .buttonStyle(SecondaryButtonStyle())
                }
                Menu {
                    if !registration.isCouple && registration.cancelledAt == nil {
                        Button("Doplnit partnera/ku", systemImage: "person.badge.plus") {
                            partnerName = registration.partnerName
                            pairing = registration
                        }
                    }
                    if registration.cancelledAt == nil {
                        Button("Upravit dny a odjezd", systemImage: "calendar") { staying = registration }
                    }
                    Button("Upravit jméno", systemImage: "person.text.rectangle") {
                        firstName = registration.firstName
                        lastName = registration.lastName
                        partnerName = registration.partnerName
                        renaming = registration
                    }
                    if registration.cancelledAt == nil && registration.paidAt == nil {
                        Button(registration.isAmountOpen ? "Zadat částku" : "Změnit částku", systemImage: "pencil") { ask(registration) }
                        if (camp.externalMode ?? "none") != "none" {
                            let isExternal = registration.isExternal == true
                            Button(isExternal ? "Dát cenu TK" : "Dát externí cenu", systemImage: "tag") {
                                Task { await send(registration, ["isExternal": !isExternal]) }
                            }
                        }
                        if camp.places > 0 || registration.accommodation == "own" {
                            let isOwn = registration.accommodation == "own"
                            Button(isOwn ? "Dát s ubytováním" : "Dát bez ubytování", systemImage: "bed.double") {
                                Task { await send(registration, ["accommodation": isOwn ? "camp" : "own"]) }
                            }
                        }
                    }
                    Button(registration.cancelledAt == nil ? "Zrušit přihlášku" : "Obnovit přihlášku", systemImage: "arrow.uturn.backward") {
                        Task { await send(registration, ["cancelled": registration.cancelledAt == nil]) }
                    }
                    if registration.cancelledAt != nil {
                        Button("Smazat", systemImage: "trash", role: .destructive) { deleting = registration }
                    }
                } label: {
                    Image(systemName: "ellipsis.circle")
                        .font(.title2)
                        .foregroundStyle(Theme.accent)
                        .frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                }
                .accessibilityLabel("Další možnosti")
            }
        }
        .card(padding: 14)
        .opacity(registration.cancelledAt == nil ? 1 : 0.6)
    }

    private func ask(_ registration: CampRegistration) {
        amount = registration.isAmountOpen ? "" : String(registration.amount)
        pricing = registration
    }

    private func load() async {
        if Demo.isOn {
            registrations = Demo.campRegistrations
            return
        }

        isLoading = true
        defer { isLoading = false }

        do {
            registrations = try await API.get("/api/soustredeni/\(API.segment(camp.id))/prihlasky", as: RegistrationsResponse.self).registrations
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func send(_ registration: CampRegistration, _ body: [String: Any]) async {
        notice = nil
        do {
            _ = try await API.send(
                "PATCH",
                "/api/soustredeni/\(API.segment(camp.id))/prihlasky/\(registration.id)",
                body: body,
                as: MessageResponse.self
            )
            await load()
            onChange()
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func delete(_ registration: CampRegistration) async {
        do {
            _ = try await API.send("DELETE", "/api/soustredeni/\(API.segment(camp.id))/prihlasky/\(registration.id)", as: MessageResponse.self)
            await load()
            onChange()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

// The days of somebody who leaves earlier or comes later than registered.
private struct RegistrationStayView: View {
    let camp: Camp
    let registration: CampRegistration
    let onSave: ([String: Any]) async throws -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var chosen: Set<String>
    @State private var arrival: String
    @State private var departure: String
    @State private var isWorking = false
    @State private var error: String?

    init(camp: Camp, registration: CampRegistration, onSave: @escaping ([String: Any]) async throws -> Void) {
        self.camp = camp
        self.registration = registration
        self.onSave = onSave
        _chosen = State(initialValue: Set(registration.days))
        _arrival = State(initialValue: registration.arrival ?? "day")
        _departure = State(initialValue: registration.departure ?? "day")
    }

    private var days: [String] { camp.sortedDays.map(\.date).filter { chosen.contains($0) } }

    var body: some View {
        BrandSheet(
            title: "Upravit dny a odjezd",
            subtitle: registration.name,
            primaryTitle: "Uložit",
            primaryDisabled: days.isEmpty,
            isWorking: isWorking,
            onPrimary: { Task { await save() } }
        ) {
            if let error { ErrorBanner(text: error) }
            VStack(alignment: .leading, spacing: 10) {
                CardHead(title: "Které dny tam je")
                ForEach(camp.sortedDays) { day in
                    ChoiceChip(title: Dates.shortDay(day.date), detail: day.program, isOn: chosen.contains(day.date)) {
                        if chosen.remove(day.date) == nil { chosen.insert(day.date) }
                    }
                }
                if let first = days.first, let last = days.last {
                    MenuField(label: "Příjezd \(Dates.shortDay(first))", options: Camp.arrivals, selection: $arrival)
                    MenuField(label: "Odjezd \(Dates.shortDay(last))", options: Camp.departures, selection: $departure)
                } else {
                    FieldNote(text: "Vyber aspoň jeden den.")
                }
                FieldNote(text: "Lekce v rozpisu zůstanou na svém místě, ty, které by nestihl/a, budou v rozpisu červeně. Částka se přepočítá podle počtu dní, když přihláška není zaplacená a částka nebyla domluvená zvlášť.")
            }
            .card()
        }
    }

    private func save() async {
        isWorking = true
        defer { isWorking = false }

        do {
            try await onSave(["days": days, "arrival": arrival, "departure": departure])
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}
