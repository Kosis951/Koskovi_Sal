import Foundation

// Made-up data for the screenshots (-demo): no real names leave the club.
enum MacDemo {
    private static var today: String { Dates.todayKey() }
    private static var monday: String { Dates.weekStart(today) }

    private static func day(_ offset: Int) -> String { Dates.addDays(offset, to: monday) }

    private static func booking(
        _ id: String, _ date: String, _ start: String, _ end: String, _ title: String,
        eventType: String? = nil, busy: Bool = false, trainer: String? = nil
    ) -> Booking {
        Booking(
            id: id, title: title, organizer: "TK Koškovi", date: date, start: start, end: end,
            status: busy ? "maintenance" : "confirmed", eventType: eventType, bookingKind: "hall", note: nil,
            trainer: trainer, cleanupRequired: false, cleanedAt: nil, createdBy: nil
        )
    }

    static let session = SessionInfo(authenticated: true, displayName: "Tereza Nováková", role: "viewer", username: "tereza")

    static var openingHours: [OpeningHours] {
        (0...6).map { OpeningHours(day: $0, label: "", start: "14:00", end: "21:30") }
    }

    static var bookings: [Booking] {
        var list: [Booking] = []
        for index in 0..<5 {
            list.append(booking("recurring-j-\(index)", day(index), "15:00", "16:30", index % 2 == 0 ? "Trénink junioři" : "Trénink děti"))
            list.append(booking("recurring-d-\(index)", day(index), "19:00", "20:30", "Trénink dospělí"))
        }
        list.append(booking("b1", day(2), "16:45", "18:30", "Seminář LAT s Marií", eventType: "seminar", trainer: "Marie"))
        list.append(booking("b2", day(1), "17:00", "18:00", "Pronájem", busy: true))
        list.append(booking("b3", day(4), "16:30", "18:45", "Externí trenér – Massimo", eventType: "seminar", trainer: "Massimo"))
        list.append(booking("b4", day(5), "14:00", "18:00", "Soustředění juniorů", eventType: "soustredeni"))
        return list
    }

    static var info: InfoOverview {
        let formatter = ISO8601DateFormatter()
        let posted = { (days: Double) in formatter.string(from: Date().addingTimeInterval(-days * 24 * 3600)) }

        return InfoOverview(
            announcements: [
                Announcement(id: "a1", title: "Je tu rozpis externího trenéra", body: "Massimo přijede v pátek. Podívej se, kdy máš lekci.", kind: "schedule", audience: "all", pinned: true, createdAt: posted(0.1)),
                Announcement(id: "a2", title: "Vánoční provoz sálu", body: "Mezi svátky je sál otevřený každý den od 10:30.", kind: "hall", audience: "all", pinned: false, createdAt: posted(3)),
            ],
            canEdit: false,
            schedule: InfoSchedule(title: "Externí trenér – Massimo", from: day(4), to: day(5)),
            today: [InfoToday(title: "Seminář LAT", kind: "block", start: "16:45", end: "18:30")],
            upcoming: [],
            planned: [
                PlannedItem(title: "Seminář LAT s Marií", from: day(9), to: day(9), label: "Seminář"),
                PlannedItem(title: "Zimní soustředění", from: day(18), to: day(20), label: "Přihlášky jsou spuštěné"),
            ]
        )
    }

    static var scheduleText: String {
        let label = { (key: String) -> String in
            let date = Dates.date(key) ?? Date()
            return "\(Dates.calendar.component(.day, from: date)).\(Dates.calendar.component(.month, from: date))."
        }
        return """
        \(label(day(4)))
        16:30–17:15 – Novák / Dvořáková
        17:15–18:00 – Svoboda / Černá
        18:00–18:45 – Procházka / Veselá
        18:45–19:00 – Coffee break
        19:00–20:00 – GROUP LAT
        \(label(day(5)))
        9:30–10:15 – Kučera / Horáková
        10:15–11:00 – Novák / Dvořáková
        11:00–11:45 – Marek / Pokorná
        12:00–13:00 – Oběd
        13:00–13:45 – Svoboda / Černá
        """
    }

    static var diary: Diary {
        func entry(_ id: Int, _ days: Int, _ kind: String, _ style: String, _ minutes: Int, _ intensity: Int, _ note: String, trainer: Bool = false, coach: String? = nil) -> DiaryEntry {
            DiaryEntry(
                author: trainer ? "trener" : "tereza", authorName: trainer ? "Jirka Novák" : "Tereza Nováková",
                coachAt: coach == nil ? nil : today, coachName: coach == nil ? nil : "Jirka Novák", coachNote: coach,
                date: Dates.addDays(-days, to: today), editors: id == 2 ? ["Martin Dvořák"] : [], id: id, intensity: intensity,
                isTrainer: trainer, kind: kind, minutes: minutes, note: note, source: nil, style: style
            )
        }
        let weeks = (0..<8).map { index in
            DiaryWeek(
                lat: Double([120, 90, 150, 60, 180, 120, 150, 90][index]), minutes: [270, 200, 330, 150, 360, 300, 330, 240][index],
                start: Dates.addDays((index - 7) * 7, to: DiaryText.weekStart(today)), stt: Double([120, 90, 150, 60, 150, 150, 150, 120][index]),
                units: [4, 3, 5, 2, 5, 4, 5, 3][index]
            )
        }

        return Diary(
            couple: Diary.Couple(isMember: true, key: "demo", name: "Tereza Nováková a Martin Dvořák"),
            entries: [
                entry(1, 0, "plan", "both", 0, 0, "Po: kondice 45 min\nSt: standard – variace valčíku\nPá: latina – jive", trainer: true),
                entry(2, 1, "trenink", "lat", 90, 8, "Jive a samba, kondice na konci.", coach: "Víc práce na rytmu v jive, variace už jsou dobré."),
                entry(3, 2, "lekce", "stt", 45, 7, "Lekce · Jirka Novák"),
                entry(4, 4, "trenink", "both", 120, 6, "Celé sestavy."),
                entry(5, 7, "kondice", "none", 60, 9, "Běh a posilování."),
            ],
            stats: DiaryStats(averageIntensity: 7.2, lat: 540, load: 8_640, minutes: 1_230, stt: 570, units: 17, weeks: weeks),
            toLog: [DiaryItem(date: Dates.addDays(-3, to: today), end: "17:45", range: nil, source: "demo|1", start: "17:00", title: "Lekce · Jirka Novák")],
            trainerOptions: [DiaryPerson(name: "Jirka Novák", username: "trener")],
            trainers: [DiaryPerson(name: "Jirka Novák", username: "trener")],
            upcoming: [
                DiaryItem(date: Dates.addDays(2, to: today), end: "18:45", range: nil, source: "demo|2", start: "18:00", title: "Lekce · Jirka Novák"),
                DiaryItem(date: day(18), end: "", range: "\(Dates.shortDay(day(18))) – \(Dates.shortDay(day(20)))", source: "demo|3", start: "", title: "Zimní soustředění"),
            ],
            username: "tereza"
        )
    }
}
