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

                VStack(spacing: 12) {
                    FieldBox(label: "Číslo účtu pro všechna soustředění") {
                        TextField("123456789/0100", text: $account)
                            .keyboardType(.numbersAndPunctuation)
                            .autocorrectionDisabled()
                    }
                    Button("Uložit účet") { Task { await saveAccount() } }
                        .buttonStyle(SecondaryButtonStyle())
                        .disabled(isSavingAccount)
                }
                .card()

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
                        }
                    }
                    .card()
                }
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
                    camp.phoneRequired = true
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

// --- Settings ---

// A number typed on the number keyboard.
private struct NumberBox: View {
    let label: String
    @Binding var value: Int

    var body: some View {
        FieldBox(label: label) {
            TextField("0", text: Binding(
                get: { value == 0 ? "" : String(value) },
                set: { value = min(Int($0.filter(\.isNumber).prefix(6)) ?? 0, 100_000) }
            ))
            .keyboardType(.numberPad)
        }
    }
}

struct AdminCampEditView: View {
    let onDone: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var camp: Camp
    @State private var from = Date()
    @State private var to = Date()
    @State private var deadline = Date()
    @State private var rate = ""
    @State private var isSaving = false
    @State private var isDeleting = false
    @State private var error: String?

    init(camp: Camp, onDone: @escaping (String) -> Void) {
        self.onDone = onDone
        _camp = State(initialValue: camp)
        let last = camp.sortedDays.last.flatMap { Dates.date(Dates.addDays(1, to: $0.date)) } ?? Date()
        _from = State(initialValue: last)
        _to = State(initialValue: last)
        _deadline = State(initialValue: camp.deadline.flatMap(Dates.date) ?? Date())
        _rate = State(initialValue: camp.eurRate.map { String(format: "%g", $0) } ?? "")
    }

    var body: some View {
        BrandSheet(
            title: camp.id.isEmpty ? "Nové soustředění" : "Upravit soustředění",
            subtitle: camp.range.isEmpty ? nil : camp.range,
            primaryTitle: "Uložit",
            primaryDisabled: camp.title.trimmingCharacters(in: .whitespaces).isEmpty || camp.days.isEmpty,
            isWorking: isSaving,
            onPrimary: { Task { await save() } }
        ) {
            basics
            infoCard
            daysCard
            trainersCard
            accommodationCard
            mealsCard
            priceCard
            cancelCard
            publishCard
            if let error { ErrorBanner(text: error) }
            if !camp.id.isEmpty {
                DangerButton(title: "Smazat soustředění") { isDeleting = true }
            }
        }
        .alert("Smazat soustředění?", isPresented: $isDeleting) {
            Button("Zpět", role: .cancel) {}
            Button("Smazat", role: .destructive) { Task { await delete() } }
        } message: {
            Text("Smažou se i všechny přihlášky. Nejde to vrátit.")
        }
    }

    private var basics: some View {
        VStack(alignment: .leading, spacing: 14) {
            FieldBox(label: "Název") { TextField("Zimní soustředění", text: $camp.title) }
            ChoicePills(options: Camp.styles, selection: $camp.style)
            FieldBox(label: "Místo (nepovinné)") { TextField("Taneční sál Koškovi", text: $camp.place) }
            NoteField(label: "Popis (nepovinné)", text: $camp.description)
        }
        .card()
    }

    private func text(_ key: WritableKeyPath<Camp, String?>) -> Binding<String> {
        Binding(get: { camp[keyPath: key] ?? "" }, set: { camp[keyPath: key] = $0 })
    }

    private var infoCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            CardHead(title: "Informace pro účastníky")
            FieldBox(label: "Příjezd (nepovinné)") { TextField("v pátek do 14:15", text: text(\.arrivalInfo)) }
            FieldBox(label: "Odjezd (nepovinné)") { TextField("v neděli asi v 18:30", text: text(\.departureInfo)) }
            NoteField(label: "Důležité upozornění (ukáže se výrazně)", placeholder: "Vstup do haly jen po přezutí!", text: text(\.notice))
            ForEach(Array((camp.sections ?? []).enumerated()), id: \.element.id) { index, section in
                Divider()
                HStack(alignment: .bottom, spacing: 10) {
                    FieldBox(label: "Nadpis oddílu") { TextField("Co s sebou", text: section_(index, \.title)) }
                    Button {
                        camp.sections?.removeAll { $0.id == section.id }
                    } label: {
                        Image(systemName: "trash").foregroundStyle(Theme.busy.ink).frame(width: 36, height: 48)
                    }
                    .accessibilityLabel("Odebrat oddíl")
                }
                FieldBox(label: "Text") {
                    TextField("text", text: section_(index, \.text), axis: .vertical)
                        .lineLimit(3...14)
                        .padding(.vertical, 12)
                }
            }
            if (camp.sections ?? []).count < 10 {
                Menu {
                    ForEach(["Co s sebou", "Zdravotní způsobilost", "Podmínky účasti", "Jiný oddíl"], id: \.self) { title in
                        Button(title) {
                            let added = CampSection(
                                id: "s\(Int(Date().timeIntervalSince1970 * 1000))",
                                title: title == "Jiný oddíl" ? "" : title,
                                text: ""
                            )
                            camp.sections = (camp.sections ?? []) + [added]
                        }
                    }
                } label: {
                    Label("Přidat oddíl", systemImage: "plus")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(Theme.accent)
                        .frame(maxWidth: .infinity, minHeight: 44)
                        .background(Capsule().stroke(Theme.accent, lineWidth: 1.5))
                }
            }
            ToggleCard(
                title: "Telefon je povinný",
                isOn: Binding(get: { camp.phoneRequired ?? false }, set: { camp.phoneRequired = $0 })
            )
            ToggleCard(
                title: "Ptát se na zdravotní způsobilost",
                detail: "Vyberou si: v evidenci ČSTS, nebo doložím na místě.",
                isOn: Binding(get: { camp.asksHealth ?? false }, set: { camp.asksHealth = $0 })
            )
        }
        .card()
    }

    private func section_(_ index: Int, _ key: WritableKeyPath<CampSection, String>) -> Binding<String> {
        Binding(
            get: {
                let sections = camp.sections ?? []
                return sections.indices.contains(index) ? sections[index][keyPath: key] : ""
            },
            set: { value in
                guard camp.sections?.indices.contains(index) == true else { return }
                camp.sections?[index][keyPath: key] = value
            }
        )
    }

    private var daysCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            CardHead(title: "Dny a harmonogram")
            HStack(spacing: 12) {
                DateField(label: "Od", date: $from)
                DateField(label: "Do", date: $to)
            }
            .onChange(of: from) { if to < from { to = from } }
            Button { addDays() } label: { Label("Přidat dny", systemImage: "plus") }
                .buttonStyle(SecondaryButtonStyle())
            ForEach(camp.sortedDays) { day in
                Divider()
                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        Text(Dates.shortDay(day.date)).font(.body.weight(.bold)).foregroundStyle(Theme.ink)
                        Spacer()
                        Button {
                            camp.days.removeAll { $0.date == day.date }
                            for index in camp.trainers.indices { camp.trainers[index].days.removeAll { $0 == day.date } }
                        } label: {
                            Image(systemName: "trash").foregroundStyle(Theme.busy.ink).frame(width: 40, height: 36)
                        }
                        .accessibilityLabel("Odebrat \(Dates.shortDay(day.date))")
                    }
                    Stepper("Semináře: \(day.seminars)", value: binding(day.date, \.seminars), in: 0...20)
                    Stepper("Lekce na trenéra: \(day.lessons)", value: binding(day.date, \.lessons), in: 0...30)
                    FieldBox(label: "Poznámka") {
                        TextField("např. začátek v 10:00", text: Binding(
                            get: { camp.days.first { $0.date == day.date }?.note ?? "" },
                            set: { value in update(day.date) { $0.note = value } }
                        ))
                    }
                }
                .font(.subheadline)
                .foregroundStyle(Theme.ink)
            }
        }
        .card()
    }

    private var trainersCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            CardHead(title: "Trenéři")
            ForEach($camp.trainers) { $trainer in
                VStack(alignment: .leading, spacing: 10) {
                    HStack(alignment: .bottom, spacing: 10) {
                        FieldBox(label: "Jméno") { TextField("jméno", text: $trainer.name) }
                        NumberBox(label: "Lekce (\(trainer.currency == "EUR" ? "€" : "Kč"))", value: $trainer.price).frame(width: 110)
                        Button {
                            let id = trainer.id
                            camp.trainers.removeAll { $0.id == id }
                        } label: {
                            Image(systemName: "trash").foregroundStyle(Theme.busy.ink).frame(width: 36, height: 48)
                        }
                        .accessibilityLabel("Odebrat trenéra")
                    }
                    HStack(alignment: .bottom, spacing: 10) {
                        MenuField(label: "Měna", options: [("CZK", "Kč"), ("EUR", "€")], selection: Binding(
                            get: { trainer.currency ?? "CZK" },
                            set: { trainer.currency = $0 }
                        ))
                        if camp.externalMode == "price" {
                            NumberBox(label: "Pro externí (0 = stejně)", value: Binding(
                                get: { trainer.externalPrice ?? 0 },
                                set: { trainer.externalPrice = $0 == 0 ? nil : $0 }
                            ))
                        }
                    }
                    Text("Učí ve dnech · celkem \(camp.lessons(of: trainer)) lekcí").font(.caption).foregroundStyle(Theme.inkMuted)
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 130), spacing: 8)], spacing: 8) {
                        ForEach(camp.sortedDays) { day in
                            ChoiceChip(title: Dates.shortDay(day.date), isOn: trainer.days.contains(day.date)) {
                                if trainer.days.contains(day.date) {
                                    trainer.days.removeAll { $0 == day.date }
                                } else {
                                    trainer.days.append(day.date)
                                }
                            }
                        }
                    }
                }
                Divider()
            }
            Button {
                camp.trainers.append(CampTrainer(
                    id: "t\(Int(Date().timeIntervalSince1970 * 1000))",
                    name: "",
                    price: camp.trainers.last?.price ?? 0,
                    days: camp.days.map(\.date),
                    currency: "CZK"
                ))
            } label: {
                Label("Přidat trenéra", systemImage: "plus")
            }
            .buttonStyle(SecondaryButtonStyle())
            NumberBox(label: "Nejvíc lekcí u jednoho trenéra (0 = bez limitu)", value: Binding(
                get: { camp.maxLessons ?? 5 },
                set: { camp.maxLessons = min($0, 100) }
            ))
            if camp.trainers.contains(where: { $0.currency == "EUR" }) {
                FieldBox(label: "Kurz (Kč za 1 €)") {
                    TextField("např. 25", text: $rate)
                        .keyboardType(.decimalPad)
                        .onChange(of: rate) { camp.eurRate = Double(rate.replacingOccurrences(of: ",", with: ".")) }
                }
                FieldNote(text: "S kurzem se u lekcí v eurech ukáže i přibližná cena v korunách.")
            }
        }
        .card()
    }

    private var accommodationCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            CardHead(title: "Ubytování")
            NumberBox(label: "Počet míst (osob, 0 = bez omezení)", value: $camp.places)
            MenuField(label: "Jde přijet s vlastním ubytováním?", options: Camp.ownModes, selection: $camp.ownAccommodation)
            if camp.ownAccommodation != "never" {
                ChoicePills(
                    options: [("agreed", "Částka dohodou"), ("fixed", "Pevná cena")],
                    selection: Binding(
                        get: { camp.ownPricePerDay == nil ? "agreed" : "fixed" },
                        set: { camp.ownPricePerDay = $0 == "agreed" ? nil : (camp.ownPricePerDay ?? camp.pricePerDay) }
                    )
                )
                if camp.ownPricePerDay != nil {
                    NumberBox(label: "Bez ubytování (Kč)", value: Binding(
                        get: { camp.ownPricePerDay ?? 0 },
                        set: { camp.ownPricePerDay = $0 }
                    ))
                }
                FieldNote(text: "Když místa dojdou, v přihlášce se červeně ukáže možnost vlastního ubytování. Částku dohodou doplníš v přihlášce a QR kód se pak danému člověku objeví.")
            }
        }
        .card()
    }

    private var mealsCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            CardHead(title: "Jídlo a další v ceně")
            ForEach($camp.meals) { $meal in
                HStack(spacing: 10) {
                    TextField("např. Večeře", text: $meal.name)
                        .padding(.horizontal, 14)
                        .frame(minHeight: 48)
                        .background(RoundedRectangle(cornerRadius: 12).fill(Theme.subtle))
                        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Theme.line, lineWidth: 1))
                    Button {
                        let id = meal.id
                        camp.meals.removeAll { $0.id == id }
                    } label: {
                        Image(systemName: "trash").foregroundStyle(Theme.busy.ink).frame(width: 36, height: 48)
                    }
                    .accessibilityLabel("Odebrat položku")
                }
                NumberBox(label: "Sleva bez \(meal.name.isEmpty ? "položky" : meal.name) (Kč za osobu)", value: Binding(
                    get: { meal.discount ?? 0 },
                    set: { meal.discount = $0 == 0 ? nil : $0 }
                ))
            }
            if camp.meals.count < 12 {
                Button {
                    camp.meals.append(CampMeal(id: "m\(Int(Date().timeIntervalSince1970 * 1000))", name: ""))
                } label: {
                    Label("Přidat položku", systemImage: "plus")
                }
                .buttonStyle(SecondaryButtonStyle())
            }
            FieldNote(text: "Lidé mají všechno zaškrtnuté a můžou odebrat, co nechtějí. Slevu zaplatí méně (za osobu a celé soustředění), bez slevy se cena nemění.")
        }
        .card()
    }

    private var priceCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            CardHead(title: "Cena a platba")
            NumberBox(label: "Cena (Kč)", value: $camp.pricePerDay)
            ChoicePills(options: [("camp", "Za soustředění"), ("day", "Za den")], selection: Binding(
                get: { camp.pricePeriod ?? "day" },
                set: { camp.pricePeriod = $0 }
            ))
            ToggleCard(
                title: "Jen na celé soustředění",
                detail: "Dny nejdou vybírat. Jinak se cena za celé soustředění poměrně krátí podle dní.",
                isOn: Binding(get: { camp.wholeOnly ?? false }, set: { camp.wholeOnly = $0 })
            )
            ChoicePills(options: [("person", "Za osobu"), ("couple", "Za pár")], selection: $camp.pricePer)
            MenuField(label: "Ceny pro externí (bez označení TK Koškovi)", options: Camp.externalModes, selection: Binding(
                get: { camp.externalMode ?? "none" },
                set: { camp.externalMode = $0 }
            ))
            if camp.externalMode == "price" {
                NumberBox(label: "Externí cena (Kč, 0 = stejně)", value: optional(\.externalDay))
                if camp.ownAccommodation != "never" && camp.ownPricePerDay != nil {
                    NumberBox(label: "Externí bez ubytování (Kč, 0 = stejně)", value: optional(\.externalOwnDay))
                }
                FieldNote(text: "Cenu lekce pro externí vyplníš u každého trenéra.")
            } else if camp.externalMode == "surcharge" {
                NumberBox(label: "Přirážka k ceně (Kč)", value: optional(\.externalDay))
                NumberBox(label: "Přirážka za lekci (v měně trenéra)", value: optional(\.externalLesson))
            }
            ToggleCard(title: "Splatnost", isOn: Binding(
                get: { camp.payBy != nil },
                set: { camp.payBy = $0 ? (camp.sortedDays.first?.date ?? Dates.todayKey()) : nil }
            ))
            if let payBy = camp.payBy {
                DateField(label: "Zaplatit do", date: Binding(
                    get: { Dates.date(payBy) ?? Date() },
                    set: { camp.payBy = Dates.key($0) }
                ))
            }
            FieldBox(label: "Poznámka k platbě (nepovinné)") { TextField("nebo v hotovosti na místě", text: text(\.payNote)) }
            FieldBox(label: "Jiné číslo účtu (nepovinné)") {
                TextField("prázdné = společný účet", text: Binding(get: { camp.account ?? "" }, set: { camp.account = $0 }))
                    .keyboardType(.numbersAndPunctuation)
                    .autocorrectionDisabled()
            }
            FieldBox(label: "Variabilní symbol soustředění (nepovinné)") {
                TextField("např. 2601", text: Binding(
                    get: { camp.vsPrefix ?? "" },
                    set: { camp.vsPrefix = String($0.filter(\.isNumber).prefix(7)) }
                ))
                .keyboardType(.numberPad)
            }
            FieldNote(text: "Každá přihláška dostane svůj variabilní symbol, který jím začíná (2601 → 2601001, 2601002…). Platby různých soustředění se tak nepletou.")
            FieldNote(text: "QR kód je jen na soustředění. Lekce se doplácejí na místě.")
        }
        .card()
    }

    private func optional(_ key: WritableKeyPath<Camp, Int?>) -> Binding<Int> {
        Binding(get: { camp[keyPath: key] ?? 0 }, set: { camp[keyPath: key] = $0 == 0 ? nil : $0 })
    }

    private var cancelCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            CardHead(title: "Storno")
            FieldNote(text: "Lidé můžou přihlášku sami zrušit až do dne začátku. Kolik z ceny přitom zaplatí podle toho, kolik dní předem: např. 14 dní = 50 %, 1 den = 100 %. Bez pravidel je zrušení zdarma.")
            ForEach(Array((camp.cancelFees ?? []).enumerated()), id: \.offset) { index, _ in
                HStack(alignment: .bottom, spacing: 10) {
                    NumberBox(label: "Dní předem", value: fee(index, \.daysBefore, max: 365))
                    NumberBox(label: "Storno (%)", value: fee(index, \.percent, max: 100))
                    Button {
                        camp.cancelFees?.remove(at: index)
                    } label: {
                        Image(systemName: "trash").foregroundStyle(Theme.busy.ink).frame(width: 36, height: 48)
                    }
                    .accessibilityLabel("Odebrat pravidlo")
                }
            }
            if (camp.cancelFees ?? []).count < 10 {
                Button {
                    let isFirst = (camp.cancelFees ?? []).isEmpty
                    camp.cancelFees = (camp.cancelFees ?? []) + [CampCancelFee(daysBefore: isFirst ? 14 : 1, percent: isFirst ? 50 : 100)]
                } label: {
                    Label("Přidat pravidlo", systemImage: "plus")
                }
                .buttonStyle(SecondaryButtonStyle())
            }
        }
        .card()
    }

    private func fee(_ index: Int, _ key: WritableKeyPath<CampCancelFee, Int>, max: Int) -> Binding<Int> {
        Binding(
            get: {
                let fees = camp.cancelFees ?? []
                return fees.indices.contains(index) ? fees[index][keyPath: key] : 0
            },
            set: { value in
                guard camp.cancelFees?.indices.contains(index) == true else { return }
                camp.cancelFees?[index][keyPath: key] = min(value, max)
            }
        )
    }

    private var publishCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            CardHead(title: "Přihlášky")
            MenuField(label: "Kdo soustředění uvidí a může se přihlásit", options: Camp.audiences, selection: $camp.audience)
            if camp.audience != "all" {
                ToggleCard(
                    title: "Později zveřejnit pro všechny",
                    detail: "Od zvoleného dne ho sami uvidí všichni, i na webu soustředění.",
                    isOn: Binding(
                        get: { camp.publicFrom != nil },
                        set: { camp.publicFrom = $0 ? Dates.addDays(7, to: Dates.todayKey()) : nil }
                    )
                )
                if let publicFrom = camp.publicFrom {
                    DateField(label: "Pro všechny od", date: Binding(
                        get: { Dates.date(publicFrom) ?? Date() },
                        set: { camp.publicFrom = Dates.key($0) }
                    ))
                }
            }
            ToggleCard(
                title: "Uzávěrka",
                isOn: Binding(get: { camp.deadline != nil }, set: { camp.deadline = $0 ? Dates.key(deadline) : nil })
            )
            if camp.deadline != nil {
                DateField(label: "Přihlášky do", date: Binding(
                    get: { deadline },
                    set: {
                        deadline = $0
                        camp.deadline = Dates.key($0)
                    }
                ))
            }
            ToggleCard(
                title: "Ukázat v plánovaných akcích",
                detail: "Vybraní lidé ho uvidí v Info už předem, ještě než spustíš přihlášky.",
                isOn: Binding(get: { camp.isOpen || camp.isPlanned == true }, set: { camp.isPlanned = $0 })
            )
            .disabled(camp.isOpen)
            ToggleCard(
                title: "Spustit přihlášky",
                detail: "Soustředění se vybraným lidem ukáže v Info a otevře se jim přihláška. Po uzávěrce a po skončení zmizí samo.",
                isOn: $camp.isOpen
            )
        }
        .card()
    }

    private func update(_ date: String, _ change: (inout CampDay) -> Void) {
        guard let index = camp.days.firstIndex(where: { $0.date == date }) else { return }
        change(&camp.days[index])
    }

    private func binding(_ date: String, _ key: WritableKeyPath<CampDay, Int>) -> Binding<Int> {
        Binding(
            get: { camp.days.first { $0.date == date }?[keyPath: key] ?? 0 },
            set: { value in update(date) { $0[keyPath: key] = value } }
        )
    }

    private func addDays() {
        let last = max(Dates.key(to), Dates.key(from))
        let pattern = camp.sortedDays.last
        var key = Dates.key(from)
        var added: [String] = []

        while key <= last && camp.days.count + added.count < 21 {
            if !camp.days.contains(where: { $0.date == key }) { added.append(key) }
            key = Dates.addDays(1, to: key)
        }

        camp.days += added.map { CampDay(date: $0, lessons: pattern?.lessons ?? 6, seminars: pattern?.seminars ?? 2, note: nil) }
        // Trainers teach the new days too, unless said otherwise.
        for index in camp.trainers.indices { camp.trainers[index].days += added }
        if let next = Dates.date(key) {
            from = next
            to = next
        }
    }

    private func save() async {
        isSaving = true
        defer { isSaving = false }

        do {
            let response = try await API.send(
                camp.id.isEmpty ? "POST" : "PUT",
                camp.id.isEmpty ? "/api/soustredeni" : "/api/soustredeni/\(API.segment(camp.id))",
                body: camp.payload,
                as: MessageResponse.self
            )
            onDone(response.message ?? "Uloženo.")
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func delete() async {
        do {
            let response = try await API.send("DELETE", "/api/soustredeni/\(API.segment(camp.id))", as: MessageResponse.self)
            onDone(response.message ?? "Smazáno.")
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}
