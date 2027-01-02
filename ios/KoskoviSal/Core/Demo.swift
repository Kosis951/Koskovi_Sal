import Foundation

// Demo mode for App Store screenshots: started with `-demo` (and `-tab
// calendar|lessons|schedule|info|account`), the app shows made-up data instead of
// the server's, so no real names end up in the screenshots.
enum Demo {
    static let isOn = ProcessInfo.processInfo.arguments.contains("-demo")

    static var tab: AppTab? {
        let arguments = ProcessInfo.processInfo.arguments
        guard let index = arguments.firstIndex(of: "-tab"), index + 1 < arguments.count else { return nil }
        switch arguments[index + 1] {
        case "lessons": return .lessons
        case "schedule", "market": return .lessons
        case "admin": return .admin
        case "info": return .info
        case "account": return .account
        default: return .calendar
        }
    }

    static var lessonsSection: LessonsSection? {
        switch value(of: "-tab") {
        case "schedule": return .schedule
        case "market": return .market
        default: return nil
        }
    }

    // A window to open right away ("register", "payment", "admin-camps"…).
    static var opens: String? { isOn ? value(of: "-open") : nil }

    // A part of the camp's settings to open in it.
    static var part: String? { isOn ? value(of: "-part") : nil }

    private static func value(of name: String) -> String? {
        let arguments = ProcessInfo.processInfo.arguments
        guard let index = arguments.firstIndex(of: name), index + 1 < arguments.count else { return nil }
        return arguments[index + 1]
    }

    static let session = value(of: "-tab") == "admin"
        ? SessionInfo(authenticated: true, displayName: "Petr Správce", role: "admin", username: "spravce")
        : part == "guest" ? guest
        : SessionInfo(authenticated: true, displayName: "Tereza Nováková", role: "viewer", username: "tereza", scheduleName: "Novák")

    // An account from a camp's registration ("-part guest").
    private static var guest: SessionInfo {
        SessionInfo(
            authenticated: true, displayName: "Karel Cizí", role: "viewer", username: "karel",
            permissions: Permissions(hall: "view", lessons: "none", schedule: "view", news: "none", users: "none", stats: "none"),
            temporaryUntil: day(22)
        )
    }

    private static var today: String { Dates.todayKey() }

    private static func day(_ offset: Int) -> String {
        Dates.addDays(offset, to: today)
    }

    private static func booking(
        _ id: String,
        _ date: String,
        _ start: String,
        _ end: String,
        _ title: String,
        eventType: String? = nil,
        busy: Bool = false,
        trainer: String? = nil,
        note: String? = nil,
        cleanup: Bool = false
    ) -> Booking {
        Booking(
            id: id,
            title: title,
            organizer: "TK Koškovi",
            date: date,
            start: start,
            end: end,
            status: busy ? "maintenance" : "confirmed",
            eventType: eventType,
            bookingKind: "hall",
            note: note,
            trainer: trainer,
            cleanupRequired: cleanup,
            cleanedAt: nil,
            createdBy: nil
        )
    }

    static var availability: AvailabilityResponse {
        let weekStart = Dates.weekStart(today)
        let weekdays = (0..<7).map { Dates.addDays($0, to: weekStart) }
        var bookings: [Booking] = []

        for (index, date) in weekdays.enumerated() {
            switch index {
            case 0:
                bookings.append(booking("recurring-deti-\(date)", date, "15:15", "17:00", "Děti"))
                bookings.append(booking("demo-a-\(date)", date, "18:00", "20:00", "Seminář LAT", eventType: "seminar", trainer: "Jirka", note: "Rumba a cha-cha, s sebou pití."))
            case 1:
                bookings.append(booking("recurring-prvni-\(date)", date, "15:45", "16:30", "První krůčky"))
                bookings.append(booking("recurring-juniori-\(date)", date, "16:30", "17:15", "Junioři"))
                bookings.append(booking("recurring-practise-\(date)", date, "17:30", "19:30", "Practise"))
                bookings.append(booking("recurring-ladies-\(date)", date, "20:00", "21:00", "Latino Ladies"))
            case 2:
                bookings.append(booking("demo-b-\(date)", date, "10:30", "13:00", "Soustředění juniorů", eventType: "soustredeni", trainer: "Šárka"))
                bookings.append(booking("demo-c-\(date)", date, "17:00", "19:00", "Obsazeno – focení", busy: true, cleanup: true))
            case 3:
                bookings.append(booking("recurring-pohybovka-\(date)", date, "17:15", "18:00", "Pohybovka"))
                bookings.append(booking("recurring-spolecna-\(date)", date, "18:00", "19:30", "Společná LAT"))
            case 4:
                bookings.append(booking("recurring-juniori-pa-\(date)", date, "16:00", "17:00", "Junioři"))
                bookings.append(booking("demo-d-\(date)", date, "18:00", "21:00", "Taneční večer", eventType: "seminar"))
            case 5:
                bookings.append(booking("demo-e-\(date)", date, "12:00", "17:00", "Externí trenér", eventType: "seminar", trainer: "Externí"))
                bookings.append(booking("recurring-sobota-\(date)", date, "17:30", "19:00", "Společná LAT"))
            default:
                bookings.append(booking("recurring-nedele-\(date)", date, "18:00", "19:30", "Společná STT"))
            }
        }

        let hours = [
            OpeningHours(day: 1, label: "Pondělí", start: "10:30", end: "22:00"),
            OpeningHours(day: 2, label: "Úterý", start: "10:30", end: "22:00"),
            OpeningHours(day: 3, label: "Středa", start: "10:30", end: "22:00"),
            OpeningHours(day: 4, label: "Čtvrtek", start: "10:30", end: "22:00"),
            OpeningHours(day: 5, label: "Pátek", start: "10:30", end: "23:00"),
            OpeningHours(day: 6, label: "Sobota", start: "12:00", end: "22:00"),
            OpeningHours(day: 0, label: "Neděle", start: "14:00", end: "21:00"),
        ]
        let cancelled = [
            CancellationNotice(id: "recurring-juniori-pa-x", date: weekdays[3], start: "16:00", end: "17:00", title: "Junioři"),
        ]

        return AvailabilityResponse(bookings: bookings, hall: HallSettings(openingHours: hours), recurringCancellations: cancelled)
    }

    // --- The guide (after registration): made-up data, so it can show everything ---

    // The guide's "now" today: at 12:00 the hall is free, at 17:00 the seminar
    // before waits for cleanup.
    static func tourClock(_ time: String) -> Date {
        let minutes = Dates.minutes(time)
        return Dates.calendar.date(bySettingHour: minutes / 60, minute: minutes % 60, second: 0, of: Date()) ?? Date()
    }

    static var tourAvailability: AvailabilityResponse {
        let week = availability
        var bookings = week.bookings.filter { $0.date != today }
        bookings += [
            booking("demo-tour-m", today, "10:00", "11:30", "Soustředění juniorů", eventType: "soustredeni", trainer: "Šárka"),
            booking("demo-tour-a", today, "14:00", "16:30", "Seminář STT", eventType: "seminar", trainer: "Jirka", cleanup: true),
            booking("recurring-tour-b-\(today)", today, "18:00", "19:30", "Společná LAT"),
        ]
        let cancelled = (week.recurringCancellations ?? []).filter { $0.date != today }
        let hours = (0...6).map { OpeningHours(day: $0, label: "", start: "10:30", end: "22:00") }
        return AvailabilityResponse(bookings: bookings, hall: HallSettings(openingHours: hours), recurringCancellations: cancelled)
    }

    // The schedule with two of "your" lessons highlighted.
    static var tourSchedule: PublicScheduleResponse {
        var result = schedule
        result.mine = ["\(day(9))|10:00", "\(day(9))|13:45"]
        return result
    }

    static var info: InfoOverview {
        let formatter = ISO8601DateFormatter()
        let posted = { (days: Double) in formatter.string(from: Date().addingTimeInterval(-days * 24 * 3600)) }

        return InfoOverview(
            announcements: (part == "interest" ? [interest] : []) + [
                Announcement(id: "a1", title: "Je tu rozpis externího trenéra", body: "Massimo přijede za týden. Podívej se, kdy máš lekci.", kind: "schedule", audience: "all", pinned: true, createdAt: posted(0.1)),
                Announcement(id: "a2", title: "Vánoční provoz sálu", body: "Mezi svátky je sál otevřený každý den od 10:30.", kind: "hall", audience: "all", pinned: false, createdAt: posted(3), link: AnnouncementLink(label: "Celý provoz na webu", url: "https://tkkoskovi.cz/")),
            ],
            canEdit: false,
            schedule: InfoSchedule(title: "Externí trenér – Massimo", from: day(9), to: day(10)),
            today: [InfoToday(title: "Seminář LAT", kind: "block", start: "14:00", end: "16:00")],
            upcoming: [InfoEvent(title: "Zimní soustředění", eventType: "soustredeni", from: day(20), to: day(22))],
            planned: [
                PlannedItem(title: "Seminář LAT s Marií", from: day(13), to: day(13), label: "Seminář"),
                PlannedItem(title: "Zimní soustředění", from: day(20), to: day(22), label: "Přihlášky jsou spuštěné", link: "/soustredeni/zima"),
            ],
            links: true,
            trainers: trainers
        )
    }

    private static var interest: Announcement {
        let isStaff = session.username == "spravce"
        return Announcement(
            id: "a0", title: "Přijede Massimo", body: "Lekce po 45 minutách. Dej vědět, kolik jich chceš a kdy můžeš.",
            kind: "info", audience: "all", pinned: true, createdAt: ISO8601DateFormatter().string(from: Date()),
            poll: AnnouncementPoll(
                options: ["1", "2", "3", "4"], counts: [1, 3, 0, 1], mine: 1,
                voters: isStaff ? [
                    PollVoter(choice: 1, name: "Novák / Dvořáková", times: ["\(day(9)):am", "\(day(10)):am", "\(day(10)):pm"]),
                    PollVoter(choice: 0, name: "Jana Bílá"),
                ] : nil,
                lessons: 4, totalLessons: 11, people: 8, partner: isStaff ? nil : "Martin Novák",
                days: [day(9), day(10)], myTimes: ["\(day(9)):am"]
            )
        )
    }

    static let trainers = [TrainerInfo(name: "Jirka", trainer: "jirka")]

    static var trainerCalendar: TrainerCalendar {
        let mine = [
            TrainerLesson(id: "l1", date: day(1), start: "17:00", end: "17:45", requester: "Tereza Nováková", status: "confirmed", note: nil, partner: "Martin", guest: nil, phone: nil),
            TrainerLesson(id: "l2", date: day(3), start: "18:00", end: "18:45", requester: "Tereza Nováková", status: "pending", note: "Prosím jive a samba.", partner: "Martin", guest: nil, phone: nil),
        ]
        var slots: [LessonSlot] = []

        for (offset, times) in [(2, ["16:00", "16:45", "17:30"]), (4, ["15:00", "15:45", "16:30", "17:15"]), (5, ["10:00", "10:45"])] {
            for time in times {
                let end = Dates.time(Dates.minutes(time) + 45)
                slots.append(LessonSlot(date: day(offset), start: time, end: end, state: "free", lessonId: nil, requester: nil))
            }
        }

        return TrainerCalendar(
            canManage: false,
            lessons: [],
            mine: mine,
            requests: [],
            slots: slots,
            trainer: "jirka",
            trainerName: "Jirka",
            viewerPartner: "Martin"
        )
    }

    // Somebody offers one lesson for another and somebody sells theirs.
    static var market: MarketBoard {
        func lesson(_ id: String, _ trainer: String, _ offset: Int, _ start: String) -> MarketLesson {
            MarketLesson(id: id, trainer: trainer, date: day(offset), start: start, end: Dates.time(Dates.minutes(start) + 45))
        }
        func offer(_ id: String, _ lesson: MarketLesson, _ kind: String, price: Int? = nil) -> MarketOffer {
            MarketOffer(
                id: id, lesson: lesson, kind: kind, price: price, mine: false,
                requestedByMe: false, reserved: false, requestId: nil, counterpart: nil
            )
        }

        return MarketBoard(
            offers: [
                offer("o1", lesson("m1", "jirka", 4, "18:00"), "swap"),
                offer("o2", lesson("m2", "sarka", 6, "17:00"), "transfer", price: 800),
            ],
            myLessons: [lesson("l1", "jirka", 1, "17:00")],
            trainers: [
                MarketTrainer(trainer: "jirka", name: "Jirka", following: true),
                MarketTrainer(trainer: "sarka", name: "Šárka", following: false),
            ]
        )
    }

    static var schedule: PublicScheduleResponse {
        // In 9 days: lessons can still be cancelled or moved.
        let first = Dates.date(day(9)) ?? Date()
        let second = Dates.date(day(10)) ?? Date()
        let label = { (date: Date) -> String in
            "\(Dates.calendar.component(.day, from: date)).\(Dates.calendar.component(.month, from: date))."
        }
        // "-part waitlist" (nothing free), "waiting" (one waits) and "offer".
        let isFull = ["waitlist", "waiting", "offer"].contains(part ?? "")
        let waiting = ScheduleWaitlist.Mine(
            name: "Martin Novák / Tereza Nováková",
            position: part == "offer" ? 1 : 2,
            offer: part == "offer"
                ? .init(date: day(9), start: "11:30", end: "12:15", until: ISO8601DateFormatter().string(from: Date().addingTimeInterval(6000)))
                : nil
        )
        let template = """
        \(label(first))
        10:00–10:45 – Novák / Dvořáková
        10:45–11:30 – Svoboda / Černá
        11:30–12:15 – volno
        12:15–13:00 – Kučera / Horáková
        13:00–13:45 – Oběd
        13:45–14:30 – Novák / Dvořáková
        14:30–15:15 – volno
        15:15–15:30 – Coffee break
        15:30–16:15 – Svoboda / Černá
        18:00–19:00 – GROUP LAT
        \(label(second))
        9:30–10:15 – Kučera / Horáková
        10:15–11:00 – Procházka / Veselá
        11:00–11:45 – volno
        12:00–13:00 – Oběd
        13:00–14:00 – GROUP STT
        """
        let body = isFull ? template.replacingOccurrences(of: "volno", with: "Malý / Bílá") : template

        return PublicScheduleResponse(
            body: body,
            published: true,
            publishedAt: ISO8601DateFormatter().string(from: Date()),
            title: "Externí trenér – Massimo",
            schedules: [
                ScheduleEntry(id: 1, title: "Externí trenér – Massimo", body: body, published: true, signup: true, signupLimit: 2, hideNames: false,
                              waitlist: ScheduleWaitlist(count: isFull ? 3 : 0, held: [], mine: isFull && part != "waitlist" ? waiting : nil)),
            ],
            signupNames: ["Martin Novák / Tereza Nováková", "Tereza Nováková"]
        )
    }

    // --- Camps ---

    static var camp: Camp {
        let days = (20...22).map { CampDay(date: day($0), lessons: 6, seminars: 2, note: nil) }
        let isFull = ProcessInfo.processInfo.arguments.contains("-full")
        var camp = Camp(id: "zima", title: "Zimní soustředění", place: "Penzion U Lesa", description: "Tři dny s trenéry, večer společný trénink.")
        camp.days = days
        camp.trainers = [
            CampTrainer(id: "t1", name: "Jirka Novák", price: 900, days: days.map(\.date)),
            CampTrainer(id: "t2", name: "Massimo", price: 80, days: [days[1].date], currency: "EUR"),
        ]
        camp.meals = [CampMeal(id: "obedy", name: "Obědy", discount: 450), CampMeal(id: "svaciny", name: "Svačiny"), CampMeal(id: "vecere", name: "Večeře")]
        camp.pricePerDay = 3200
        camp.pricePeriod = "camp"
        camp.arrivalInfo = "v pátek do 14:15, seminář od 14:45"
        camp.departureInfo = "v neděli asi v 18:30"
        camp.notice = "Vstup do haly je povolen pouze po přezutí!"
        camp.sections = [
            CampSection(id: "s1", title: "Co s sebou", text: "Obuv na pohybovou průpravu\nŠvihadlo\nKarimatka"),
            CampSection(id: "s2", title: "Podmínky účasti", text: "Dodržovat stanovený plán."),
        ]
        camp.asksHealth = true
        camp.takesLogin = true
        camp.payBy = day(12)
        camp.places = 40
        camp.isOpen = true
        camp.deadline = day(10)
        camp.maxLessons = 5
        camp.eurRate = 25.5
        camp.externalMode = "price"
        camp.externalDay = 1400
        camp.cancelFees = [CampCancelFee(daysBefore: 14, percent: 50), CampCancelFee(daysBefore: 1, percent: 100)]
        camp.account = "19-2000145399/0800"
        camp.registrationCount = 3
        camp.paidCount = 1
        camp.freePlaces = Dictionary(uniqueKeysWithValues: zip(days.map(\.date), isFull ? [0, 0, 2] : [12, 9, 14]))
        return camp
    }

    static var myCamps: [MyCamp] {
        [MyCamp(token: "ukazka", title: camp.title, from: day(20), to: day(22), amount: 3000, isAmountOpen: false, paidAt: nil, cancelledAt: nil)]
    }

    static var campRegistrations: [CampRegistration] {
        [
            registration(1, "Tereza", "Nováková", amount: 3000),
            registration(2, "Petr", "Malý", amount: 6000, partner: "Jana Bílá", paid: true),
            registration(3, "Eva", "Žlutá", amount: 0, own: true),
        ]
    }

    static var campPlan: CampPlan {
        let days = camp.days.map(\.date)
        func lesson(_ day: Int, _ start: String, _ person: Int, _ trainer: String, locked: Bool = false) -> PlanLesson {
            PlanLesson(
                date: days[day], end: Dates.time(Dates.minutes(start) + 45), isLocked: locked,
                registrationId: person, start: start, trainerId: trainer
            )
        }

        return CampPlan(
            blocked: [PlanBlock(date: days[0], start: "11:15", trainerId: "t1")],
            isPublished: false,
            lessons: [
                lesson(0, "09:00", 1, "t1", locked: true), lesson(0, "09:45", 1, "t1"), lesson(0, "09:00", 2, "t2"),
                lesson(0, "13:30", 3, "t1"), lesson(1, "09:00", 2, "t1"), lesson(1, "09:45", 2, "t1"),
            ],
            settings: PlanSettings(
                arrivalAfternoon: "13:00",
                arrivalEvening: "17:00",
                breaks: [
                    PlanBreak(date: "", from: "12:00", title: "Oběd", to: "13:30", trainerId: ""),
                    PlanBreak(date: days[0], from: "10:30", title: "Seminář", to: "11:15", trainerId: "t2"),
                ],
                clubFirst: true,
                departureAfternoon: "14:00",
                departureEvening: "17:00",
                departureMorning: "11:00",
                inPairs: true,
                lessonMinutes: 45,
                maxInRow: 2,
                maxPerDay: 0,
                windows: Dictionary(uniqueKeysWithValues: days.map { ($0, "9:00–15:00") })
            )
        )
    }

    static var campPlanView: CampPlanView {
        let times = ["09:00", "09:45", "10:30", "11:15", "12:00", "13:30", "14:15"]

        return CampPlanView(
            days: camp.days.map { day in
                CampPlanView.Day(date: day.date, least: 5, lessons: 6, most: 6, rows: times.map { start in
                    let isLunch = start == "12:00"
                    return CampPlanView.Row(
                        cells: ["t1", "t2"].map { trainer in
                            let isSeminar = start == "10:30" && trainer == "t2"
                            return CampPlanView.Cell(
                                isSlot: !isLunch && !isSeminar,
                                issues: start == "13:30" && trainer == "t1" ? ["v tu dobu tam není"] : [],
                                pause: isLunch ? "Oběd do 13:30" : isSeminar ? "Seminář do 11:15" : "",
                                trainerId: trainer
                            )
                        },
                        end: isLunch ? "13:30" : Dates.time(Dates.minutes(start) + 45),
                        start: start
                    )
                })
            },
            outside: 0,
            people: [
                CampPlanView.Person(id: 1, name: "Tereza Nováková", wishes: [CampPlanView.Wish(count: 2, trainerId: "t1")]),
                CampPlanView.Person(
                    id: 2,
                    name: "Malý / Bílá",
                    wishes: [CampPlanView.Wish(count: 2, trainerId: "t1"), CampPlanView.Wish(count: 1, trainerId: "t2")]
                ),
                CampPlanView.Person(id: 3, name: "Eva Žlutá", wishes: [CampPlanView.Wish(count: 2, trainerId: "t1")]),
            ],
            problems: 1,
            trainers: [CampPlanView.Trainer(id: "t1", name: "Jirka Novák"), CampPlanView.Trainer(id: "t2", name: "Massimo")],
            unplaced: [
                CampPlanView.Unplaced(count: 1, name: "Eva Žlutá", reason: "trenér má plno", trainer: "Jirka Novák", registrationId: 3, trainerId: "t1"),
            ],
            declined: [CampPlanView.Declined(count: 1, name: "Malý / Bílá", registrationId: 2, trainer: "Massimo", trainerId: "t2")],
            wanted: 7
        )
    }

    static var diary: Diary {
        func entry(_ id: Int, _ days: Int, _ kind: String, _ style: String, _ minutes: Int, _ intensity: Int, _ note: String, trainer: Bool = false) -> DiaryEntry {
            DiaryEntry(
                author: trainer ? "trener" : "tereza", authorName: trainer ? "Jirka Novák" : "Tereza Nováková",
                coachAt: id == 2 ? today : nil, coachName: id == 2 ? "Jirka Novák" : nil,
                coachNote: id == 2 ? "Víc práce na rytmu v jive, variace už jsou dobré." : nil,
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
                entry(2, 1, "trenink", "lat", 90, 8, "Jive a samba, kondice na konci."),
                entry(3, 2, "lekce", "stt", 45, 7, "Lekce · Jirka Novák"),
                entry(4, 4, "trenink", "both", 120, 6, "Celé sestavy."),
            ],
            stats: DiaryStats(averageIntensity: 7.2, lat: 540, load: 8_640, minutes: 1_230, stt: 570, units: 17, weeks: weeks),
            toLog: [DiaryItem(date: Dates.addDays(-3, to: today), end: "17:45", range: nil, source: "demo|1", start: "17:00", title: "Lekce · Jirka Novák")],
            trainerOptions: [DiaryPerson(name: "Jirka Novák", username: "trener")],
            trainers: [DiaryPerson(name: "Jirka Novák", username: "trener")],
            upcoming: [
                DiaryItem(date: Dates.addDays(2, to: today), end: "18:45", range: nil, source: "demo|2", start: "18:00", title: "Lekce · Jirka Novák"),
                DiaryItem(date: day(20), end: "", range: "\(Dates.shortDay(day(20))) – \(Dates.shortDay(day(22)))", source: "demo|3", start: "", title: camp.title),
            ],
            username: "tereza"
        )
    }

    static var campPayment: CampPaymentResponse {
        CampPaymentResponse(
            camp: camp,
            payment: CampPayment(
                account: "19-2000145399/0800",
                amount: 3000,
                qrText: "SPD*1.0*ACC:CZ6508000000192000145399*AM:3000.00*CC:CZK*X-VS:26000001*MSG:Zimni soustredeni Tereza Novakova",
                variableSymbol: "26000001"
            ),
            registration: campRegistrations[0],
            cancellation: CampPaymentResponse.Cancellation(fee: 0, percent: 0),
            lessonPlan: [
                CampPlanLesson(date: camp.days[0].date, start: "16:30", end: "17:15", trainer: "Jirka Novák"),
                CampPlanLesson(date: camp.days[0].date, start: "18:00", end: "18:45", trainer: "Jirka Novák"),
            ]
        )
    }

    private static func registration(
        _ id: Int, _ first: String, _ last: String, amount: Int, partner: String = "", paid: Bool = false, own: Bool = false
    ) -> CampRegistration {
        CampRegistration(
            id: id,
            firstName: first,
            lastName: last,
            email: "\(first.lowercased())@example.cz",
            phone: "",
            club: "",
            partnerName: partner,
            isCouple: !partner.isEmpty,
            days: camp.days.map(\.date),
            lessons: [
                CampLesson(count: 3, name: "Jirka Novák", price: 900, trainerId: "t1"),
                CampLesson(count: 1, name: "Massimo", price: 80, trainerId: "t2", currency: "EUR"),
            ],
            meals: Array(camp.meals.prefix(2)),
            accommodation: own ? "own" : "camp",
            note: own ? "Přijedu autem." : "",
            amount: amount,
            isAmountOpen: own,
            variableSymbol: "2600000\(id)",
            paidAt: paid ? day(0) : nil,
            cancelledAt: nil
        )
    }
}
