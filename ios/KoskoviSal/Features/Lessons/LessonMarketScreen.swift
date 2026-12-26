import SwiftUI

private let marketAPI = "/api/lesson-market"

struct MarketLesson: Decodable, Identifiable {
    let id: String
    let trainer: String
    let date: String
    let start: String
    let end: String

    var time: String { "\(Dates.dayTitle(date)) · \(start)–\(end)" }
}

struct MarketOffer: Decodable, Identifiable {
    struct Counterpart: Decodable {
        let name: String
        let lesson: MarketLesson?
    }

    let id: String
    let lesson: MarketLesson
    let kind: String
    let price: Int?
    let mine: Bool
    let requestedByMe: Bool
    let reserved: Bool
    let requestId: String?
    let counterpart: Counterpart?

    var isSwap: Bool { kind == "swap" }
}

struct MarketTrainer: Decodable, Identifiable {
    let trainer: String
    let name: String
    let following: Bool

    var id: String { trainer }
}

struct MarketBoard: Decodable {
    let offers: [MarketOffer]
    let myLessons: [MarketLesson]
    let trainers: [MarketTrainer]
}

private typealias MarketChange = ([String: Any]) -> Void

struct LessonMarketScreen: View {
    @Environment(SessionModel.self) private var session
    @Environment(PushModel.self) private var push
    @State private var board: MarketBoard?
    @State private var busy = false
    @State private var error: String?
    @State private var notice: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    if let notice { NoticeBanner(text: notice) }
                    if let error { ErrorBanner(text: error) }
                    if let board {
                        let names = Dictionary(uniqueKeysWithValues: board.trainers.map { ($0.trainer, $0.name) })
                        MarketPublishCard(lessons: board.myLessons, names: names, busy: busy, change: change)
                        let mine = board.offers.filter { $0.mine || $0.requestedByMe }
                        if !mine.isEmpty {
                            SectionTitle(text: "Moje nabídky a žádosti", systemImage: "tray")
                            ForEach(mine) { offer in
                                MarketOfferCard(offer: offer, trainer: names[offer.lesson.trainer], lessons: [], busy: busy, change: change)
                            }
                        }
                        let available = board.offers.filter { !$0.mine && !$0.reserved }
                        VStack(alignment: .leading, spacing: 14) {
                            SectionTitle(text: "Dostupné lekce", systemImage: "calendar")
                            if available.isEmpty {
                                FieldNote(text: "Momentálně tu nejsou žádné dostupné nabídky.")
                            }
                            ForEach(available) { offer in
                                MarketOfferCard(offer: offer, trainer: names[offer.lesson.trainer],
                                                lessons: board.myLessons.filter { $0.trainer == offer.lesson.trainer },
                                                busy: busy, change: change)
                            }
                        }
                        .tourTarget(.market)
                        if !board.trainers.isEmpty { notifications(board.trainers) }
                    } else if error == nil {
                        ProgressView().frame(maxWidth: .infinity).padding()
                    } else {
                        Button("Zkusit znovu") { Task { await load() } }.buttonStyle(SecondaryButtonStyle())
                    }
                }
                .padding(16)
            }
            .tourScroll(.lessons, isReady: board != nil)
            .pageBackground()
            .safeAreaInset(edge: .top, spacing: 0) {
                VStack(spacing: 0) {
                    BrandHeader(title: "Burza lekcí", subtitle: nil)
                    LessonsSwitcher()
                }
            }
            .toolbar(.hidden, for: .navigationBar)
            .tourOverlay(.lessons)
            // The guide shows made-up offers, then the real ones again.
            .task(id: [session.username ?? "", TourModel.shared.isActive ? "tour" : ""]) { board = nil; await load() }
            .refreshable { await load() }
        }
    }

    private func notifications(_ trainers: [MarketTrainer]) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Upozornění na nové nabídky").font(.headline.weight(.bold)).foregroundStyle(Theme.ink)
            FieldNote(text: "Vyber trenéry, jejichž nabídky chceš sledovat. Výběr se uloží k tvému účtu.")
            ForEach(trainers) { trainer in
                Toggle(trainer.name, isOn: Binding(
                    get: { trainer.following },
                    set: { change(["action": "follow", "trainer": trainer.trainer, "enabled": $0]) }
                )).disabled(busy)
            }
            if push.isAvailable {
                Toggle("Oznámení v tomto telefonu", isOn: Binding(
                    get: { push.topics.contains(.market) },
                    set: { enabled in Task { await push.set(.market, enabled: enabled) } }
                )).disabled(push.isBusy)
            }
            if let message = push.message { FieldNote(text: message) }
        }
        .card()
    }

    private func load() async {
        if Demo.isOn || TourModel.shared.isActive {
            board = Demo.market
            error = nil
            return
        }

        do {
            board = try await API.get(marketAPI)
            error = nil
        } catch {
            if !Task.isCancelled { self.error = error.localizedDescription }
        }
    }

    private func change(_ body: [String: Any]) {
        guard !busy else { return }
        busy = true
        Task {
            defer { busy = false }
            do {
                let result = try await API.send("POST", marketAPI, body: body, as: MessageResponse.self)
                notice = result.message
                await load()
            } catch {
                let description = error.localizedDescription
                notice = nil
                await load()
                self.error = description
            }
        }
    }
}

private struct MarketPublishCard: View {
    let lessons: [MarketLesson]
    let names: [String: String]
    let busy: Bool
    let change: MarketChange
    @State private var lessonId = ""
    @State private var kind = "swap"
    @State private var price = ""

    var body: some View {
        let valid = lessons.contains { $0.id == lessonId }
        let amount = Int(price).flatMap { (1...9_007_199_254_740_991).contains($0) ? $0 : nil }
        VStack(alignment: .leading, spacing: 12) {
            Text("Nabídnout lekci").font(.headline.weight(.bold)).foregroundStyle(Theme.ink)
            if lessons.isEmpty {
                FieldNote(text: "Do burzy můžeš vložit vlastní budoucí potvrzenou lekci.")
            } else {
                Picker("Moje lekce", selection: $lessonId) {
                    Text("Vyber termín").tag("")
                    ForEach(lessons) { lesson in
                        Text("\(names[lesson.trainer] ?? lesson.trainer) · \(lesson.time)").tag(lesson.id)
                    }
                }
                .pickerStyle(.menu)
                ChoicePills(options: [("swap", "Vyměnit"), ("transfer", "Přenechat / prodat")], selection: $kind)
                if kind == "transfer" {
                    TextField("Cena v Kč (volitelné)", text: $price).keyboardType(.numberPad).textFieldStyle(.roundedBorder)
                    FieldNote(text: "Platbu si domluv se zájemcem mimo aplikaci.")
                }
                Button("Zveřejnit nabídku") {
                    var body: [String: Any] = ["action": "publish", "lessonId": lessonId, "kind": kind]
                    if kind == "transfer", let amount { body["price"] = amount }
                    change(body)
                }
                .buttonStyle(PrimaryButtonStyle())
                .disabled(busy || !valid || (kind == "transfer" && !price.isEmpty && amount == nil))
            }
        }
        .card()
        .onChange(of: lessons.map(\.id)) { if !lessons.contains(where: { $0.id == lessonId }) { lessonId = "" } }
    }
}

private struct MarketOfferCard: View {
    let offer: MarketOffer
    let trainer: String?
    let lessons: [MarketLesson]
    let busy: Bool
    let change: MarketChange
    @State private var asking = false
    @State private var lessonId = ""
    @State private var partner = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(trainer ?? offer.lesson.trainer).font(.headline.weight(.bold)).foregroundStyle(Theme.ink)
            FieldNote(text: offer.lesson.time)
            Text(offer.isSwap ? "K výměně" : offer.price.map { "\($0) Kč" } ?? "K převzetí")
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(Theme.accent)

            if offer.mine {
                if let other = offer.counterpart {
                    Text(other.lesson.map { "\(other.name) nabízí \($0.time)" } ?? "\(other.name) žádá o převzetí.")
                        .foregroundStyle(Theme.ink)
                    Button(offer.isSwap ? "Potvrdit výměnu" : "Potvrdit převzetí") { apply("accept") }
                        .buttonStyle(PrimaryButtonStyle()).disabled(busy)
                    Button("Odmítnout") { apply("decline") }.buttonStyle(SecondaryButtonStyle()).disabled(busy)
                }
                Button("Stáhnout nabídku") { apply("withdraw") }.buttonStyle(SecondaryButtonStyle()).disabled(busy)
            } else if offer.requestedByMe {
                FieldNote(text: "Čeká na potvrzení majitele.")
                Button("Zrušit žádost") { apply("cancel") }.buttonStyle(SecondaryButtonStyle()).disabled(busy)
            } else if offer.isSwap && lessons.isEmpty {
                FieldNote(text: "K výměně potřebuješ potvrzenou lekci u stejného trenéra.")
            } else if !asking {
                Button(offer.isSwap ? "Navrhnout výměnu" : "Požádat o převzetí") { asking = true }
                    .buttonStyle(SecondaryButtonStyle()).disabled(busy)
            } else {
                if offer.isSwap {
                    Picker("Můj termín na výměnu", selection: $lessonId) {
                        Text("Vyber termín").tag("")
                        ForEach(lessons) { Text($0.time).tag($0.id) }
                    }
                    .pickerStyle(.menu)
                } else {
                    TextField("Jméno partnera (volitelné)", text: $partner).textFieldStyle(.roundedBorder)
                    if offer.price != nil { FieldNote(text: "Platbu si domluv s majitelem mimo aplikaci.") }
                }
                Button("Odeslat žádost") {
                    change(["action": "request", "id": offer.id, "lessonId": lessonId, "partner": partner])
                }
                .buttonStyle(PrimaryButtonStyle())
                .disabled(busy || (offer.isSwap && !lessons.contains(where: { $0.id == lessonId })))
                Button("Zpět") { asking = false }.buttonStyle(SecondaryButtonStyle())
            }
        }
        .card()
    }

    private func apply(_ action: String) {
        var body: [String: Any] = ["action": action, "id": offer.id]
        if let requestId = offer.requestId { body["requestId"] = requestId }
        change(body)
    }
}
