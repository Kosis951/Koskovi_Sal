import SwiftUI

// Rozpis: the visiting trainer's days next to each other.
struct ScheduleView: View {
    @Environment(MacStore.self) private var store
    // The day shown (nil: today or the next day of the schedule; "all").
    @State private var dayChoice: String?

    private var shownKey: String {
        let keys = store.scheduleDays.compactMap(\.dateKey)
        guard keys.count > 1, keys.count == store.scheduleDays.count else { return "all" }
        if let dayChoice, dayChoice == "all" || keys.contains(dayChoice) { return dayChoice }
        return keys.first { $0 >= Dates.todayKey() } ?? "all"
    }

    var body: some View {
        VStack(spacing: 0) {
            SectionHeader(title: "Rozpis", subtitle: store.selectedSchedule?.title) {
                if store.scheduleEntries.count > 1 {
                    // More trainers at once: one button each.
                    HStack(spacing: 6) {
                        ForEach(store.scheduleEntries) { entry in
                            Button(entry.title) {
                                store.scheduleID = entry.id
                                dayChoice = nil
                            }
                            .buttonStyle(HeaderButtonStyle(isOn: entry.id == store.selectedSchedule?.id))
                        }
                    }
                }
            }
            if store.scheduleDays.count > 1, store.scheduleDays.allSatisfy({ $0.dateKey != nil }) {
                dayPicker
            }
            if store.scheduleDays.isEmpty {
                VStack(spacing: 10) {
                    Image(systemName: "list.bullet.rectangle").font(.system(size: 36)).foregroundStyle(Theme.accent)
                    Text("Rozpis teď není zveřejněný").font(.system(size: 17, weight: .bold)).foregroundStyle(Theme.ink)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                ScrollView {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 300), spacing: 16, alignment: .top)], alignment: .leading, spacing: 16) {
                        ForEach(store.scheduleDays.filter { shownKey == "all" || $0.dateKey == shownKey }) { day in dayCard(day) }
                    }
                    .padding(24)
                }
            }
        }
    }

    // One day at a time, or all of them.
    private var dayPicker: some View {
        let shown = shownKey
        let today = Dates.todayKey()

        return ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(store.scheduleDays.compactMap(\.dateKey), id: \.self) { key in
                    let isOn = key == shown

                    Button { dayChoice = key } label: {
                        VStack(spacing: 1) {
                            Text(key == today ? "DNES" : Dates.shortWeekday(key).uppercased())
                                .font(.system(size: 10, weight: .bold))
                                .opacity(0.8)
                            Text("\(Dates.dayNumber(key)). \(Int(key.suffix(5).prefix(2)) ?? 0).")
                                .font(.system(size: 14, weight: .heavy).monospacedDigit())
                        }
                        .foregroundStyle(isOn ? Color.white : Theme.ink)
                        .padding(.horizontal, 12)
                        .frame(height: 42)
                        .background(RoundedRectangle(cornerRadius: 10).fill(isOn ? Theme.accent : Theme.surface))
                        .overlay(RoundedRectangle(cornerRadius: 10).stroke(isOn ? Theme.accent : Theme.line, lineWidth: 1))
                        .opacity(key < today && !isOn ? 0.6 : 1)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
                Button { dayChoice = "all" } label: {
                    Text("Všechny dny")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(shown == "all" ? Color.white : Theme.inkMuted)
                        .padding(.horizontal, 12)
                        .frame(height: 42)
                        .background(RoundedRectangle(cornerRadius: 10).fill(shown == "all" ? Theme.accent : Theme.surface))
                        .overlay(RoundedRectangle(cornerRadius: 10).stroke(shown == "all" ? Theme.accent : Theme.line, lineWidth: 1))
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            .padding(.horizontal, 24)
            .padding(.vertical, 12)
        }
        .background(Theme.surface)
    }

    private func dayCard(_ day: ScheduleDay) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            if let key = day.dateKey {
                Text(Dates.dayTitle(key).capitalized).font(.system(size: 16, weight: .heavy)).foregroundStyle(Theme.ink)
            }
            ForEach(day.rows) { row in
                let style: KindStyle = row.kind == .lesson ? Theme.training : row.kind == .group ? Theme.event : Theme.cleanup

                HStack(spacing: 10) {
                    Text([row.start, row.end].compactMap { $0 }.joined(separator: "–"))
                        .font(.system(size: 12, weight: .semibold).monospacedDigit())
                        .foregroundStyle(Theme.inkMuted)
                        .frame(width: 92, alignment: .leading)
                    Text(row.label)
                        .font(.system(size: 13, weight: row.kind == .lesson ? .semibold : .medium))
                        .foregroundStyle(row.kind == .note ? Theme.inkMuted : style.ink)
                    Spacer(minLength: 0)
                }
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(RoundedRectangle(cornerRadius: 8).fill(row.kind == .note ? Color.clear : style.background))
            }
        }
        .card()
    }
}

// Info: what goes on now, what is planned, the announcements.
struct InfoView: View {
    @Environment(MacStore.self) private var store

    var body: some View {
        VStack(spacing: 0) {
            SectionHeader(title: "Info", subtitle: "Co se děje v klubu")
            if let info = store.info {
                ScrollView {
                    HStack(alignment: .top, spacing: 20) {
                        VStack(alignment: .leading, spacing: 12) {
                            CardTitle(text: "Oznámení", systemImage: "megaphone.fill")
                            if info.announcements.isEmpty {
                                Hint(text: "Až správce klubu něco oznámí, najdeš to tady.")
                            }
                            ForEach(info.announcements) { item in
                                VStack(alignment: .leading, spacing: 6) {
                                    HStack {
                                        Text(item.title).font(.system(size: 15, weight: .bold)).foregroundStyle(Theme.ink)
                                        Spacer()
                                        if item.pinned { Pill(text: "Připnuté", style: Theme.training) }
                                    }
                                    Text(Dates.dateTime(item.createdAt)).font(.system(size: 11)).foregroundStyle(Theme.inkSoft)
                                    Text(item.body).font(.system(size: 13)).foregroundStyle(Theme.ink)
                                }
                                .card()
                                .overlay(alignment: .leading) {
                                    if item.pinned { Rectangle().fill(Theme.accent).frame(width: 4).clipShape(RoundedRectangle(cornerRadius: 2)) }
                                }
                            }
                        }
                        .frame(maxWidth: .infinity)

                        VStack(alignment: .leading, spacing: 12) {
                            CardTitle(text: "Právě teď", systemImage: "clock.fill")
                            if let schedule = info.schedule {
                                nowRow("list.bullet.rectangle", schedule.title, range(schedule.from, schedule.to))
                            }
                            ForEach(info.today, id: \.self) { item in
                                nowRow("calendar", "Dnes v sále", "\(item.start)–\(item.end) \(item.title)")
                            }
                            if info.schedule == nil && info.today.isEmpty {
                                Hint(text: "Dnes je sál podle běžného rozvrhu.")
                            }
                            CardTitle(text: "Plánované akce", systemImage: "calendar.badge.clock").padding(.top, 8)
                            ForEach(info.plannedItems, id: \.self) { item in
                                nowRow("tent.fill", item.title, "\(range(item.from, item.to)) · \(item.label)")
                            }
                        }
                        .frame(width: 340)
                    }
                    .padding(24)
                }
            } else {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
    }

    private func range(_ from: String, _ to: String) -> String {
        from == to ? Dates.shortDay(from) : "\(Dates.shortDay(from)) – \(Dates.shortDay(to))"
    }

    private func nowRow(_ icon: String, _ title: String, _ text: String) -> some View {
        HStack(spacing: 12) {
            Image(systemName: icon)
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 36, height: 36)
                .background(RoundedRectangle(cornerRadius: 10).fill(Theme.gradient))
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.system(size: 14, weight: .semibold)).foregroundStyle(Theme.ink)
                Text(text).font(.system(size: 12)).foregroundStyle(Theme.inkMuted)
            }
            Spacer(minLength: 0)
        }
        .card(padding: 12)
    }
}

// Účet: signing in, or who is signed in.
struct AccountView: View {
    @Environment(MacStore.self) private var store
    @Environment(\.openURL) private var openURL
    @State private var username = ""
    @State private var password = ""
    @State private var error: String?
    @State private var isWorking = false

    var body: some View {
        VStack(spacing: 0) {
            SectionHeader(title: "Účet")
            VStack(alignment: .leading, spacing: 14) {
                if store.isSignedIn {
                    HStack(spacing: 14) {
                        Text(String(store.displayName.prefix(1)).uppercased())
                            .font(.system(size: 22, weight: .heavy))
                            .foregroundStyle(.white)
                            .frame(width: 54, height: 54)
                            .background(Circle().fill(Theme.gradient))
                        VStack(alignment: .leading, spacing: 2) {
                            Text(store.displayName).font(.system(size: 18, weight: .bold)).foregroundStyle(Theme.ink)
                            Text(store.session?.username ?? "").foregroundStyle(Theme.inkMuted)
                        }
                    }
                    HStack(spacing: 10) {
                        Button("Profil na webu") { openURL(AppConfig.webURL("/profil")) }
                            .buttonStyle(SecondaryButtonStyle())
                        Button("Odhlásit se") { Task { await store.signOut() } }
                            .buttonStyle(SecondaryButtonStyle())
                    }
                } else {
                    Text("Přihlášení").font(.system(size: 18, weight: .bold)).foregroundStyle(Theme.ink)
                    TextField("Jméno účtu", text: $username).textFieldStyle(.roundedBorder)
                    SecureField("Heslo", text: $password).textFieldStyle(.roundedBorder)
                        .onSubmit { Task { await signIn() } }
                    if let error { Text(error).font(.system(size: 12, weight: .semibold)).foregroundStyle(Theme.busy.ink) }
                    HStack(spacing: 12) {
                        Button(isWorking ? "Přihlašuji…" : "Přihlásit se") { Task { await signIn() } }
                            .buttonStyle(PrimaryButtonStyle())
                            .disabled(isWorking || username.isEmpty || password.isEmpty)
                        Button("Zapomenuté heslo?") { openURL(AppConfig.webURL("/zapomenute-heslo")) }
                            .buttonStyle(.link)
                    }
                    Hint(text: "Stejný účet jako na sal.tkkoskovi.cz a v aplikaci v telefonu. Nemáš ho? Založíš si ho na webu.")
                }
            }
            .frame(maxWidth: 420, alignment: .leading)
            .card(padding: 22)
            .frame(maxWidth: 460)
            .padding(30)
            Spacer()
        }
    }

    private func signIn() async {
        isWorking = true
        defer { isWorking = false }
        do {
            try await store.signIn(username: username.trimmingCharacters(in: .whitespaces), password: password)
            password = ""
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }
}
