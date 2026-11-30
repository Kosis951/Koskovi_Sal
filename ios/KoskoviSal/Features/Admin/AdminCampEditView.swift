import SwiftUI

// The settings of a camp, in parts that open and close; a closed one says what
// is in it (like on the web).
struct AdminCampEditView: View {
    private enum Part: String, CaseIterable {
        case basics, days, trainers, price, places, meals, info, cancel, publish
    }

    let onDone: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var camp: Camp
    @State private var open: Set<Part>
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
        var open: Set<Part> = camp.id.isEmpty ? [.basics] : []
        if let shown = Demo.part, let part = Part(rawValue: shown) { open.insert(part) }
        _open = State(initialValue: open)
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
            isWorking: isSaving,
            onPrimary: { Task { await save() } }
        ) {
            part(.basics, "Základní údaje", "tent") { basics }
            part(.days, "Dny a program", "calendar") { daysContent }
            part(.trainers, "Trenéři a lekce", "person.2") { trainersContent }
            part(.price, "Cena a platba", "tag") { priceContent }
            part(.places, "Ubytování", "bed.double") { placesContent }
            part(.meals, "Jídlo a další v ceně", "fork.knife") { mealsContent }
            part(.info, "Informace pro účastníky", "info.circle") { infoContent }
            part(.cancel, "Storno", "xmark.circle") { cancelContent }
            part(.publish, "Zveřejnění a přihlášky", "megaphone") { publishContent }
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
        // Wherever one has scrolled to.
        .alert("Nepovedlo se", isPresented: Binding(get: { error != nil }, set: { if !$0 { error = nil } }), presenting: error) { _ in
            Button("Rozumím", role: .cancel) {}
        } message: { text in
            Text(text)
        }
    }

    // --- The parts ---

    private func part<Content: View>(_ id: Part, _ title: String, _ icon: String, @ViewBuilder content: () -> Content) -> some View {
        let isOpen = open.contains(id)

        return VStack(alignment: .leading, spacing: 14) {
            Button {
                Keyboard.hide()
                withAnimation(.snappy) { open.formSymmetricDifference([id]) }
            } label: {
                HStack(spacing: 12) {
                    Image(systemName: icon)
                        .font(.headline)
                        .foregroundStyle(Theme.accent)
                        .frame(width: 28)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(title).font(.headline).foregroundStyle(Theme.ink)
                        if !isOpen, !summary(id).isEmpty {
                            Text(summary(id)).font(.caption).foregroundStyle(Theme.inkMuted).lineLimit(1)
                        }
                    }
                    Spacer(minLength: 8)
                    Image(systemName: "chevron.down")
                        .font(.footnote.weight(.bold))
                        .foregroundStyle(Theme.inkSoft)
                        .rotationEffect(.degrees(isOpen ? 180 : 0))
                }
                .frame(minHeight: 40)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityValue(isOpen ? "rozbaleno" : "sbaleno")
            if isOpen {
                Divider()
                content()
            }
        }
        .card(padding: 14)
    }

    // What a closed part says about its settings.
    private func summary(_ id: Part) -> String {
        func joined(_ parts: [String], _ separator: String = " · ") -> String {
            parts.filter { !$0.isEmpty }.joined(separator: separator)
        }
        func days(_ count: Int) -> String { "\(count) \(Camp.plural(count, "den", "dny", "dní"))" }

        switch id {
        case .basics:
            return camp.title.isEmpty ? "" : joined([camp.title, camp.styleLabel, camp.place])
        case .days:
            return camp.days.isEmpty ? "Zatím žádné dny" : joined([camp.range, days(camp.days.count)])
        case .trainers:
            let names = joined(camp.trainers.map(\.name), ", ")
            return names.isEmpty ? "Zatím žádní" : names
        case .price:
            return joined([
                camp.pricePerDay > 0 ? "\(Camp.czk(camp.pricePerDay)) \(camp.priceUnit)" : "Cena není vyplněná",
                (camp.externalMode ?? "none") == "none" ? "" : "externí jinak",
                camp.payBy.map { "zaplatit do \(Dates.shortDay($0))" } ?? "",
            ])
        case .places:
            let own = Camp.ownModes.first { $0.0 == camp.ownAccommodation }?.1.lowercased() ?? ""
            let places = camp.places > 0 ? "\(camp.places) \(Camp.plural(camp.places, "místo", "místa", "míst"))" : "Bez omezení"
            return joined([places, "vlastní: \(own)"])
        case .meals:
            let names = camp.meals.filter { !$0.name.isEmpty }.map { meal in
                (meal.discount ?? 0) > 0 ? "\(meal.name) (sleva \(Camp.czk(meal.discount ?? 0)))" : meal.name
            }
            return names.isEmpty ? "Nic" : joined(names, ", ")
        case .info:
            var items = [
                (camp.arrivalInfo ?? "").isEmpty && (camp.departureInfo ?? "").isEmpty ? "" : "Příjezd a odjezd",
                (camp.notice ?? "").isEmpty ? "" : "Upozornění",
            ]
            items += (camp.sections ?? []).map(\.title)
            if camp.asksHealth == true, !items.contains("Zdravotní způsobilost") { items.append("Zdravotní způsobilost") }
            let text = joined(items, ", ")
            return text.isEmpty ? "Zatím nic" : text
        case .cancel:
            let fees = (camp.cancelFees ?? []).sorted { $0.daysBefore > $1.daysBefore }
            return fees.isEmpty ? "Zrušení zdarma" : joined(fees.map { "\(days($0.daysBefore)) předem \($0.percent) %" }, ", ")
        case .publish:
            return joined([camp.isOpen ? "Spuštěné" : camp.isPlanned == true ? "Jen v plánovaných akcích" : "Vypnuté", camp.audienceLabel])
        }
    }

    @ViewBuilder private var basics: some View {
        FieldBox(label: "Název") { TextField("Zimní soustředění", text: $camp.title) }
        ChoicePills(options: Camp.styles, selection: $camp.style)
        FieldBox(label: "Místo") { TextField("Taneční sál Koškovi", text: $camp.place) }
        NoteField(label: "Popis", text: $camp.description)
    }

    @ViewBuilder private var daysContent: some View {
        ForEach(camp.sortedDays) { day in
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Text(Dates.shortDay(day.date)).font(.body.weight(.bold)).foregroundStyle(Theme.ink)
                    Spacer()
                    RemoveButton(label: "Odebrat \(Dates.shortDay(day.date))", height: 36) {
                        camp.days.removeAll { $0.date == day.date }
                        for index in camp.trainers.indices { camp.trainers[index].days.removeAll { $0 == day.date } }
                    }
                }
                Stepper("Seminářů: \(day.seminars)", value: binding(day.date, \.seminars), in: 0...20)
                Stepper("Lekcí na trenéra: \(day.lessons)", value: binding(day.date, \.lessons), in: 0...30)
                PlainField {
                    TextField("Poznámka, např. začátek v 10:00", text: Binding(
                        get: { camp.days.first { $0.date == day.date }?.note ?? "" },
                        set: { value in update(day.date) { $0.note = value } }
                    ))
                }
            }
            .font(.subheadline)
            .foregroundStyle(Theme.ink)
            .innerCard()
        }
        if camp.days.count > 1 {
            Button("Všechny dny jako první") {
                guard let first = camp.sortedDays.first else { return }
                for index in camp.days.indices {
                    camp.days[index].lessons = first.lessons
                    camp.days[index].seminars = first.seminars
                }
            }
            .buttonStyle(SecondaryButtonStyle())
        }
        HStack(spacing: 12) {
            DateField(label: "Od", date: $from)
            DateField(label: "Do", date: $to)
        }
        .onChange(of: from) { if to < from { to = from } }
        Button { addDays() } label: { Label("Přidat dny", systemImage: "plus") }
            .buttonStyle(SecondaryButtonStyle())
    }

    @ViewBuilder private var trainersContent: some View {
        ForEach($camp.trainers) { $trainer in
            VStack(alignment: .leading, spacing: 12) {
                HStack(alignment: .bottom, spacing: 8) {
                    FieldBox(label: "Jméno") { TextField("jméno", text: $trainer.name) }
                    RemoveButton(label: "Odebrat trenéra") {
                        let id = trainer.id
                        camp.trainers.removeAll { $0.id == id }
                    }
                }
                HStack(alignment: .bottom, spacing: 10) {
                    NumberBox(label: "Cena lekce", unit: trainer.currency == "EUR" ? "€" : "Kč", value: $trainer.price)
                    MenuField(label: "Měna", options: [("CZK", "Koruny"), ("EUR", "Eura")], selection: Binding(
                        get: { trainer.currency ?? "CZK" },
                        set: { trainer.currency = $0 }
                    ))
                }
                if camp.externalMode == "price" {
                    NumberBox(
                        label: "Cena pro externí",
                        placeholder: "stejná",
                        unit: trainer.currency == "EUR" ? "€" : "Kč",
                        value: Binding(
                            get: { trainer.externalPrice ?? 0 },
                            set: { trainer.externalPrice = $0 == 0 ? nil : $0 }
                        )
                    )
                }
                if camp.days.isEmpty {
                    FieldNote(text: "Nejdřív přidej dny.")
                } else {
                    let lessons = camp.lessons(of: trainer)
                    FieldNote(text: "Učí ve dnech · celkem \(lessons) \(Camp.plural(lessons, "lekce", "lekce", "lekcí"))")
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 120), spacing: 8)], spacing: 8) {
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
            }
            .innerCard()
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
        NumberBox(label: "Nejvíc lekcí u trenéra (na jednu přihlášku)", placeholder: "bez limitu", value: Binding(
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

    @ViewBuilder private var priceContent: some View {
        NumberBox(label: "Cena", unit: "Kč", value: $camp.pricePerDay)
        ChoicePills(options: [("camp", "Za soustředění"), ("day", "Za den")], selection: Binding(
            get: { camp.pricePeriod ?? "day" },
            set: { camp.pricePeriod = $0 }
        ))
        ChoicePills(options: [("person", "Za osobu"), ("couple", "Za pár")], selection: $camp.pricePer)
        ToggleCard(
            title: "Jen na celé soustředění",
            detail: camp.wholeOnly == true ? "Dny nejdou vybírat." : "Teď si lidé můžou vybrat dny a zaplatí poměrnou část.",
            isOn: Binding(get: { camp.wholeOnly ?? false }, set: { camp.wholeOnly = $0 })
        )

        group("Externí tanečníci (bez označení TK Koškovi)")
        ChoiceMenu(options: Camp.externalModes, selection: Binding(
            get: { camp.externalMode ?? "none" },
            set: { camp.externalMode = $0 }
        ))
        if camp.externalMode == "price" {
            HStack(alignment: .bottom, spacing: 10) {
                NumberBox(label: "Cena pro externí", placeholder: "stejná", unit: "Kč", value: optional(\.externalDay))
                if camp.ownAccommodation != "never" && camp.ownPricePerDay != nil {
                    NumberBox(label: "Bez ubytování", placeholder: "stejná", unit: "Kč", value: optional(\.externalOwnDay))
                }
            }
            FieldNote(text: "Cenu lekce pro externí vyplníš u každého trenéra. Členové uvidí svoje ceny po přihlášení.")
        } else if camp.externalMode == "surcharge" {
            HStack(alignment: .bottom, spacing: 10) {
                NumberBox(label: "Přirážka k ceně", unit: "Kč", value: optional(\.externalDay))
                NumberBox(label: "Přirážka za lekci", value: optional(\.externalLesson))
            }
            FieldNote(text: "Členové uvidí svoje ceny po přihlášení.")
        }

        group("Platba")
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
        FieldBox(label: "Variabilní symbol začíná") {
            TextField("např. 2601", text: Binding(
                get: { camp.vsPrefix ?? "" },
                set: { camp.vsPrefix = String($0.filter(\.isNumber).prefix(7)) }
            ))
            .keyboardType(.numberPad)
        }
        FieldNote(text: symbolNote)
        FieldBox(label: "Poznámka k platbě") { TextField("nebo v hotovosti na místě", text: text(\.payNote)) }
        FieldBox(label: "Jiné číslo účtu") {
            TextField("prázdné = společný účet", text: text(\.account))
                .keyboardType(.numbersAndPunctuation)
                .autocorrectionDisabled()
        }
        FieldNote(text: "QR kód je jen na soustředění, lekce se doplácejí na místě.")
    }

    private var symbolNote: String {
        let prefix = camp.vsPrefix ?? ""
        return prefix.isEmpty
            ? "2601 = přihlášky dostanou 2601001, 2601002… Platby různých soustředění se tak nepletou."
            : "Přihlášky dostanou \(prefix)001, \(prefix)002… Platby různých soustředění se tak nepletou."
    }

    @ViewBuilder private var placesContent: some View {
        NumberBox(label: "Počet míst", placeholder: "bez omezení", value: $camp.places)
        FieldNote(text: "Pár zabere dvě místa, počítá se každý den zvlášť.")
        MenuField(label: "Jde přijet s vlastním ubytováním?", options: Camp.ownModes, selection: $camp.ownAccommodation)
        if camp.ownAccommodation != "never" {
            group("Cena s vlastním ubytováním")
            ChoicePills(
                options: [("agreed", "Dohodou"), ("fixed", "Pevná cena")],
                selection: Binding(
                    get: { camp.ownPricePerDay == nil ? "agreed" : "fixed" },
                    set: { camp.ownPricePerDay = $0 == "agreed" ? nil : (camp.ownPricePerDay ?? camp.pricePerDay) }
                )
            )
            if camp.ownPricePerDay == nil {
                FieldNote(text: "Částku doplníš u přihlášky a člověku se pak objeví QR kód.")
            } else {
                NumberBox(label: "Cena bez ubytování", unit: "Kč", value: Binding(
                    get: { camp.ownPricePerDay ?? 0 },
                    set: { camp.ownPricePerDay = $0 }
                ))
            }
        }
    }

    @ViewBuilder private var mealsContent: some View {
        FieldNote(text: "Lidé mají vše zaškrtnuté a můžou odebrat, co nechtějí. Se slevou pak zaplatí méně (za osobu a celé soustředění).")
        if !camp.meals.isEmpty {
            HStack(spacing: 8) {
                Text("Položka").frame(maxWidth: .infinity, alignment: .leading)
                Text("Sleva").frame(width: 110, alignment: .leading)
                Color.clear.frame(width: 36, height: 1)
            }
            .font(.footnote.weight(.semibold))
            .foregroundStyle(Theme.inkMuted)
            ForEach($camp.meals) { $meal in
                HStack(spacing: 8) {
                    PlainField { TextField("např. Večeře", text: $meal.name) }
                    PlainField {
                        NumberInput(unit: "Kč", value: Binding(
                            get: { meal.discount ?? 0 },
                            set: { meal.discount = $0 == 0 ? nil : $0 }
                        ))
                        .accessibilityLabel("Sleva bez položky \(meal.name)")
                    }
                    .frame(width: 110)
                    RemoveButton(label: "Odebrat položku") {
                        let id = meal.id
                        camp.meals.removeAll { $0.id == id }
                    }
                }
            }
        }
        if camp.meals.count < 12 {
            Button {
                camp.meals.append(CampMeal(id: "m\(Int(Date().timeIntervalSince1970 * 1000))", name: ""))
            } label: {
                Label("Přidat položku", systemImage: "plus")
            }
            .buttonStyle(SecondaryButtonStyle())
        }
    }

    @ViewBuilder private var infoContent: some View {
        FieldBox(label: "Příjezd") { TextField("v pátek do 14:15", text: text(\.arrivalInfo)) }
        FieldBox(label: "Odjezd") { TextField("v neděli asi v 18:30", text: text(\.departureInfo)) }
        NoteField(label: "Důležité upozornění (ukáže se výrazně)", placeholder: "Vstup do haly jen po přezutí!", text: text(\.notice))
        ToggleCard(
            title: "Ptát se na zdravotní způsobilost",
            detail: "Vyberou si: v evidenci ČSTS, nebo doložím na místě.",
            isOn: Binding(get: { camp.asksHealth ?? false }, set: { camp.asksHealth = $0 })
        )

        group("Oddíly, které si lidé rozkliknou")
        ForEach(Array((camp.sections ?? []).enumerated()), id: \.element.id) { index, section in
            VStack(alignment: .leading, spacing: 10) {
                HStack(spacing: 8) {
                    PlainField { TextField("Nadpis", text: sectionText(index, \.title)) }
                    RemoveButton(label: "Odebrat oddíl") { camp.sections?.removeAll { $0.id == section.id } }
                }
                PlainField {
                    TextField("Text", text: sectionText(index, \.text), axis: .vertical)
                        .lineLimit(3...14)
                        .padding(.vertical, 12)
                }
            }
            .innerCard()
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
    }

    @ViewBuilder private var cancelContent: some View {
        FieldNote(text: "Lidé můžou přihlášku zrušit až do dne začátku. Kolik z ceny přitom zaplatí, podle toho, kolik dní předem:")
        ForEach(Array((camp.cancelFees ?? []).enumerated()), id: \.offset) { index, _ in
            HStack(alignment: .bottom, spacing: 8) {
                NumberBox(label: "Dní předem", value: fee(index, \.daysBefore, max: 365))
                NumberBox(label: "Zaplatí", unit: "%", value: fee(index, \.percent, max: 100))
                RemoveButton(label: "Odebrat pravidlo") { camp.cancelFees?.remove(at: index) }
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

    @ViewBuilder private var publishContent: some View {
        ToggleCard(
            title: "Ukázat v plánovaných akcích",
            detail: "Lidé ho uvidí v Info už předem, bez přihlášky.",
            isOn: Binding(get: { camp.isOpen || camp.isPlanned == true }, set: { camp.isPlanned = $0 })
        )
        .disabled(camp.isOpen)
        ToggleCard(
            title: "Spustit přihlášky",
            detail: "V Info se otevře přihláška. Po uzávěrce a po skončení zmizí sama.",
            isOn: $camp.isOpen
        )
        MenuField(label: "Kdo ho uvidí", options: Camp.audiences, selection: $camp.audience)
        FieldNote(text: camp.audience == "club"
            ? "Jen účty s označením TK Koškovi (dává se v Uživatelích)."
            : camp.audience == "members" ? "Každý, kdo má účet a je přihlášený." : "I lidé bez účtu.")
        if camp.audience != "all" {
            ToggleCard(
                title: "Později zveřejnit pro všechny",
                detail: "Od zvoleného dne ho uvidí všichni, i na webu soustředění.",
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
    }

    // A heading of some settings inside a part.
    private func group(_ title: String) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Divider()
            Text(title).font(.subheadline.weight(.bold)).foregroundStyle(Theme.ink)
        }
    }

    // --- Bindings ---

    private func text(_ key: WritableKeyPath<Camp, String?>) -> Binding<String> {
        Binding(get: { camp[keyPath: key] ?? "" }, set: { camp[keyPath: key] = $0 })
    }

    private func optional(_ key: WritableKeyPath<Camp, Int?>) -> Binding<Int> {
        Binding(get: { camp[keyPath: key] ?? 0 }, set: { camp[keyPath: key] = $0 == 0 ? nil : $0 })
    }

    private func sectionText(_ index: Int, _ key: WritableKeyPath<CampSection, String>) -> Binding<String> {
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

    // --- Actions ---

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

    // What is missing, and the part it is in.
    private var missing: (Part, String)? {
        func isBlank(_ text: String) -> Bool { text.trimmingCharacters(in: .whitespaces).isEmpty }

        if isBlank(camp.title) { return (.basics, "Vyplň název soustředění.") }
        if camp.days.isEmpty { return (.days, "Přidej aspoň jeden den.") }
        if camp.trainers.contains(where: { isBlank($0.name) }) { return (.trainers, "Vyplň jméno každého trenéra.") }
        return nil
    }

    private func save() async {
        if let missing {
            withAnimation(.snappy) { _ = open.insert(missing.0) }
            error = missing.1
            return
        }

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

// --- Pieces of the editor ---

// A number typed on the number keyboard, with its unit.
private struct NumberInput: View {
    var placeholder = "0"
    var unit: String?
    @Binding var value: Int

    var body: some View {
        HStack(spacing: 6) {
            TextField(placeholder, text: Binding(
                get: { value == 0 ? "" : String(value) },
                set: { value = min(Int($0.filter(\.isNumber).prefix(6)) ?? 0, 100_000) }
            ))
            .keyboardType(.numberPad)
            if let unit {
                Text(unit).font(.subheadline).foregroundStyle(Theme.inkMuted)
            }
        }
    }
}

private struct NumberBox: View {
    let label: String
    var placeholder = "0"
    var unit: String?
    @Binding var value: Int

    var body: some View {
        FieldBox(label: label) {
            NumberInput(placeholder: placeholder, unit: unit, value: $value)
        }
    }
}

// A field without a label above it.
private struct PlainField<Content: View>: View {
    @ViewBuilder var content: () -> Content

    var body: some View {
        content()
            .padding(.horizontal, 14)
            .frame(maxWidth: .infinity, minHeight: 48)
            .background(RoundedRectangle(cornerRadius: 12).fill(Theme.subtle))
            .overlay(RoundedRectangle(cornerRadius: 12).stroke(Theme.line, lineWidth: 1))
    }
}

// Options too long for pills, under each other.
private struct ChoiceMenu: View {
    let options: [(String, String)]
    @Binding var selection: String

    var body: some View {
        VStack(spacing: 8) {
            ForEach(options, id: \.0) { option in
                let isOn = option.0 == selection

                Button {
                    withAnimation(.snappy) { selection = option.0 }
                } label: {
                    HStack(spacing: 10) {
                        Image(systemName: isOn ? "largecircle.fill.circle" : "circle")
                            .foregroundStyle(isOn ? Theme.accent : Theme.inkSoft)
                        Text(option.1).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.ink)
                        Spacer(minLength: 0)
                    }
                    .frame(minHeight: 36)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(isOn ? .isSelected : [])
            }
        }
    }
}

private struct RemoveButton: View {
    let label: String
    var height: CGFloat = 48
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: "trash")
                .foregroundStyle(Theme.inkMuted)
                .frame(width: 36, height: height)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }
}

private extension View {
    // A day or a trainer inside a part.
    func innerCard() -> some View {
        padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Theme.line, lineWidth: 1))
    }
}
