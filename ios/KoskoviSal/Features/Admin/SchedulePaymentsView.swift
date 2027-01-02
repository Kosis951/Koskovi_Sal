import SwiftUI

// Who had how many lessons with a visiting trainer and how many are paid
// (GET /api/rozpis/platby).
struct SchedulePayments: Decodable, Identifiable, Hashable {
    struct Person: Decodable, Identifiable, Hashable {
        let key: String
        let name: String
        let lessons: Int
        let paid: Int
        let times: [String]
        var id: String { key }
    }

    let id: Int
    let title: String
    let price: Int?
    let people: [Person]
}

struct SchedulePaymentsView: View {
    let schedule: Int
    @State private var data: SchedulePayments?
    @State private var price = ""
    @State private var table: URL?
    @State private var isLoading = true
    @State private var isSaving = false
    @State private var error: String?

    private struct Schedules: Decodable { let schedules: [SchedulePayments] }
    private struct Saved: Decodable { let schedule: SchedulePayments }

    var body: some View {
        BrandSheet(title: "Lekce a platby", subtitle: data?.title) {
            if let error { ErrorBanner(text: error) }

            if let data {
                summary(data)
                VStack(spacing: 14) {
                    ForEach(data.people) { person in
                        row(person, price: data.price)
                        if person.id != data.people.last?.id { Divider() }
                    }
                }
                .card()
            } else if isLoading {
                ProgressView().frame(maxWidth: .infinity).padding(.vertical, 40)
            } else if error == nil {
                EmptyCard(icon: "creditcard", title: "Zatím žádné lekce", text: "Až budou v uloženém rozpisu jména, uvidíš tu lekce a platby.")
            }
        }
        .task { await load() }
    }

    private func summary(_ data: SchedulePayments) -> some View {
        let lessons = data.people.reduce(0) { $0 + $1.lessons }
        let paid = data.people.reduce(0) { $0 + $1.paid }
        let typed = price.trimmingCharacters(in: .whitespaces)

        return VStack(alignment: .leading, spacing: 12) {
            InfoLine(label: "Lekcí", value: "\(lessons)")
            InfoLine(label: "Zaplaceno", value: "\(paid)" + money(paid, data.price))
            InfoLine(label: "Zbývá", value: "\(lessons - paid)" + money(lessons - paid, data.price))
            FieldBox(label: "Cena lekce (Kč)") {
                TextField("bez ceny", text: $price).keyboardType(.numberPad)
            }
            if typed != (data.price.map { "\($0)" } ?? "") {
                Button("Uložit cenu") {
                    Keyboard.hide()
                    Task { await save(["price": typed.isEmpty ? NSNull() as Any : (Int(typed) ?? -1)]) }
                }
                .buttonStyle(SecondaryButtonStyle())
                .disabled(isSaving)
            }
            if let table {
                ShareLink(item: table) { Label("Poslat nebo uložit tabulku", systemImage: "tablecells") }
                    .buttonStyle(SecondaryButtonStyle())
            }
        }
        .card()
    }

    private func row(_ person: SchedulePayments.Person, price: Int?) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(person.name).font(.body.weight(.semibold)).foregroundStyle(Theme.ink)
            Text(person.times.joined(separator: ", ")).font(.caption).foregroundStyle(Theme.inkMuted)
            HStack(spacing: 10) {
                step("minus", label: "\(person.name): o zaplacenou lekci méně", disabled: person.paid == 0) {
                    await save(["key": person.key, "paid": person.paid - 1])
                }
                Badge(
                    text: "zaplaceno \(person.paid) z \(person.lessons)",
                    style: person.paid == person.lessons ? Theme.free : Theme.cleanup
                )
                step("plus", label: "\(person.name): o zaplacenou lekci víc", disabled: person.paid == person.lessons) {
                    await save(["key": person.key, "paid": person.paid + 1])
                }
                Spacer(minLength: 0)
                if person.paid < person.lessons {
                    Button("Vše") { Task { await save(["key": person.key, "paid": person.lessons]) } }
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(Theme.accent)
                        .buttonStyle(.plain)
                        .disabled(isSaving)
                }
            }
            if let price, person.paid < person.lessons {
                Text("Zbývá \(Camp.czk((person.lessons - person.paid) * price))").font(.caption.weight(.semibold)).foregroundStyle(Theme.cleanup.ink)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func step(_ icon: String, label: String, disabled: Bool, action: @escaping () async -> Void) -> some View {
        Button {
            Task { await action() }
        } label: {
            Image(systemName: icon)
                .font(.subheadline.weight(.bold))
                .foregroundStyle(Theme.ink)
                .frame(width: 38, height: 38)
                .background(Circle().fill(Theme.subtle))
                .overlay(Circle().stroke(Theme.line, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .disabled(disabled || isSaving)
        .opacity(disabled ? 0.4 : 1)
        .accessibilityLabel(label)
    }

    private func money(_ count: Int, _ price: Int?) -> String {
        price.map { " (\(Camp.czk(count * $0)))" } ?? ""
    }

    private func load() async {
        defer { isLoading = false }

        // Only for pictures of it.
        if Demo.isOn {
            show(SchedulePayments(id: schedule, title: "Externí trenér – Massimo", price: 1200, people: [
                .init(key: "a", name: "Novák / Dvořáková", lessons: 2, paid: 2, times: ["so 9. 1. 10:00", "so 9. 1. 13:45"]),
                .init(key: "b", name: "Svoboda / Černá", lessons: 2, paid: 1, times: ["so 9. 1. 10:45", "so 9. 1. 15:30"]),
                .init(key: "c", name: "Kučera / Horáková", lessons: 2, paid: 0, times: ["so 9. 1. 12:15", "ne 10. 1. 9:30"]),
            ]))
            return
        }

        do {
            let loaded = try await API.get("/api/rozpis/platby", as: Schedules.self)
            show(loaded.schedules.first { $0.id == schedule })
            await loadTable()
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func show(_ loaded: SchedulePayments?) {
        data = loaded
        price = loaded?.price.map { "\($0)" } ?? ""
    }

    private func save(_ change: [String: Any]) async {
        isSaving = true
        defer { isSaving = false }

        do {
            let body = change.merging(["id": schedule]) { current, _ in current }
            show(try await API.send("PUT", "/api/rozpis/platby", body: body, as: Saved.self).schedule)
            error = nil
            await loadTable()
        } catch {
            self.error = error.localizedDescription
        }
    }

    // The table for Excel as a file to share; the login's cookie goes along.
    private func loadTable() async {
        guard data != nil,
              let (content, response) = try? await URLSession.shared.data(from: AppConfig.webURL("/api/rozpis/platby?id=\(schedule)&tabulka=1")),
              (response as? HTTPURLResponse)?.statusCode == 200 else {
            table = nil
            return
        }

        let file = FileManager.default.temporaryDirectory.appendingPathComponent("lekce-platby.csv")
        table = (try? content.write(to: file, options: .atomic)) == nil ? nil : file
    }
}
