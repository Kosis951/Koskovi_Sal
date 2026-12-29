package cz.tkkoskovi.sal

// Made-up data as the web's answers: for the guide (Tour.kt) and, in the debug
// build, for screenshots (Demo.kt).
object SampleData {
    private fun day(offset: Long) = Dates.addDays(offset, Dates.todayKey())

    fun booking(id: String, date: String, start: String, end: String, title: String, extra: String = "") =
        """{"id":"$id","title":"$title","organizer":"TK Koškovi","date":"$date","start":"$start","end":"$end","status":"confirmed","bookingKind":"hall"$extra}"""

    // The week around today; `today` replaces what it would hold today.
    fun availability(today: List<String>, cancelledToday: Boolean): String {
        val key = Dates.todayKey()
        val week = Dates.week(Dates.weekStart(key))
        val others = listOf(
            week[0] to booking("recurring-deti", week[0], "15:15", "17:00", "Děti"),
            week[0] to booking("a", week[0], "18:00", "20:00", "Seminář LAT", ""","eventType":"seminar","trainer":"Jirka""""),
            week[1] to booking("recurring-prvni", week[1], "15:45", "16:30", "První krůčky"),
            week[1] to booking("recurring-jun", week[1], "16:30", "17:15", "Junioři"),
            week[3] to booking("b", week[3], "18:00", "19:30", "Společná LAT", ""","eventType":"soustredeni""""),
            week[4] to booking("c", week[4], "18:00", "21:00", "Uzavřená akce", ""","status":"maintenance""""),
        ).filter { it.first != key }.map { it.second }
        val cancelled = if (cancelledToday) """{"id":"x","date":"$key","start":"20:30","end":"21:15","title":"Latino Ladies"}""" else ""
        return """{"bookings":[${(others + today).joinToString(",")}],
            "hall":{"openingHours":[${(0..6).joinToString(",") { """{"day":$it,"label":"","start":"10:30","end":"22:00"}""" }}]},
            "recurringCancellations":[$cancelled]}"""
    }

    // The guide's day: at 12:00 the hall is free, at 17:00 the seminar before
    // waits for cleanup.
    fun tourAvailability(): String {
        val today = Dates.todayKey()
        return availability(
            listOf(
                booking("demo-tour-m", today, "10:00", "11:30", "Soustředění juniorů", ""","eventType":"soustredeni","trainer":"Šárka""""),
                booking("demo-tour-a", today, "14:00", "16:30", "Seminář STT", ""","eventType":"seminar","trainer":"Jirka","cleanupRequired":true"""),
                booking("recurring-tour-b", today, "18:00", "19:30", "Společná LAT"),
            ),
            cancelledToday = false,
        )
    }

    const val TRAINERS = """{"trainers":[{"name":"Jirka","trainer":"jirka"}]}"""

    private fun lesson(id: String, offset: Long, start: String, end: String, status: String, extra: String = "") =
        """{"id":"$id","date":"${day(offset)}","start":"$start","end":"$end","requester":"Tereza Nováková","status":"$status","partner":"Martin"$extra}"""

    fun calendar(manage: Boolean): String {
        val slots = listOf(2L to listOf("16:00", "16:45", "17:30"), 4L to listOf("15:00", "15:45", "16:30", "17:15"), 5L to listOf("10:00", "10:45"))
            .flatMap { (offset, times) ->
                times.map { """{"date":"${day(offset)}","start":"$it","end":"${Dates.time(Dates.minutes(it) + 45)}","state":"free"}""" }
            }
        val mine = if (manage) "" else listOf(
            lesson("l1", 1, "17:00", "17:45", "confirmed"),
            lesson("l2", 3, "18:00", "18:45", "pending", ""","note":"Prosím jive a samba.""""),
        ).joinToString(",")
        return """{"trainer":"jirka","trainerName":"Jirka","canManage":$manage,"isOwnCalendar":false,"viewerPartner":"Martin",
            "mine":[$mine],"slots":[${slots.joinToString(",")}],
            "requests":[${if (manage) lesson("r1", 2, "15:15", "16:00", "pending") else ""}],
            "lessons":[${if (manage) lesson("c1", 1, "17:00", "17:45", "confirmed") else ""}],
            "windows":[${if (manage) """{"id":"w","start":"14:00","end":"18:00","lessonMinutes":45,"weekday":2}""" else ""}]}"""
    }

    // Somebody offers one lesson for another and somebody sells theirs.
    fun market(): String {
        fun lesson(id: String, trainer: String, offset: Long, start: String) =
            """{"id":"$id","trainer":"$trainer","date":"${day(offset)}","start":"$start","end":"${Dates.time(Dates.minutes(start) + 45)}"}"""
        fun offer(id: String, lesson: String, kind: String, price: Int?) =
            """{"id":"$id","lesson":$lesson,"kind":"$kind","price":$price,"mine":false,"requestedByMe":false,"reserved":false}"""
        return """{"offers":[
            ${offer("o1", lesson("m1", "jirka", 4, "18:00"), "swap", null)},
            ${offer("o2", lesson("m2", "sarka", 6, "17:00"), "transfer", 800)}],
            "myLessons":[${lesson("l1", "jirka", 1, "17:00")}],
            "trainers":[{"trainer":"jirka","name":"Jirka","following":true},{"trainer":"sarka","name":"Šárka","following":false}]}"""
    }

    // In 9 days: lessons can still be cancelled or moved.
    fun schedule(mine: Boolean): String {
        fun label(offset: Long) = Dates.date(day(offset))!!.let { "${it.dayOfMonth}.${it.monthValue}." }
        val body = listOf(
            label(9),
            "10:00–10:45 – Novák / Dvořáková", "10:45–11:30 – Svoboda / Černá", "11:30–12:15 – volno",
            "13:00–13:45 – Oběd", "13:45–14:30 – Novák / Dvořáková", "14:30–15:15 – volno", "15:15–15:30 – Coffee break", "18:00–19:00 – GROUP LAT",
            label(10),
            "9:30–10:15 – Kučera / Horáková", "10:15–11:00 – Procházka / Veselá", "11:00–11:45 – volno",
        ).joinToString("\\n")
        val own = if (mine) ""","mine":["${day(9)}|10:00","${day(9)}|13:45"]""" else ""
        return """{"body":"$body","published":true,"title":"Externí trenér – Massimo"$own,
            "schedules":[{"id":1,"title":"Externí trenér – Massimo","body":"$body","published":true,"signup":true,"signupLimit":2,"hideNames":false}],
            "signupNames":["Martin Novák / Tereza Nováková","Tereza Nováková"]}"""
    }

    fun info(canEdit: Boolean) = """{"canEdit":$canEdit,
        "schedule":{"title":"Externí trenér – Massimo","from":"${day(9)}","to":"${day(10)}"},
        "today":[{"title":"Seminář STT","kind":"block","start":"14:00","end":"16:30"},{"title":"Latino Ladies","kind":"cancelled","start":"20:30","end":"21:15"}],
        "upcoming":[{"title":"Zimní soustředění","eventType":"soustredeni","from":"${day(20)}","to":"${day(22)}"}],
        "planned":[{"title":"Seminář LAT s Marií","from":"${day(13)}","to":"${day(13)}","label":"Seminář"},
            {"title":"Zimní soustředění","from":"${day(20)}","to":"${day(22)}","label":"Přihlášky jsou spuštěné","link":"/soustredeni/zima"}],
        "announcements":[
            {"id":"1","title":"Je tu rozpis externího trenéra","body":"Massimo přijede za týden. Podívej se, kdy máš lekci.","kind":"schedule","audience":"all","pinned":true,"createdAt":"${day(0)}T08:00:00.000Z"},
            {"id":"2","title":"Vánoční provoz sálu","body":"Mezi svátky je sál otevřený každý den od 10:30.","kind":"hall","audience":"all","pinned":false,"createdAt":"${day(-3)}T10:00:00.000Z",
                "link":{"label":"Celý provoz na webu","url":"https://tkkoskovi.cz/"}}],
        "links":true,"trainers":[{"name":"Jirka","trainer":"jirka"}]}"""

    private fun camp(full: Boolean) = """{"id":"zima","title":"Zimní soustředění","style":"ten","place":"Penzion U Lesa",
        "description":"Tři dny s trenéry, večer společný trénink.",
        "days":[${(20L..22L).joinToString(",") { """{"date":"${day(it)}","seminars":2,"lessons":6}""" }}],
        "trainers":[{"id":"t1","name":"Jirka Novák","price":900,"days":["${day(20)}","${day(21)}","${day(22)}"]},{"id":"t2","name":"Massimo","price":80,"currency":"EUR","days":["${day(21)}"]}],"maxLessons":5,"eurRate":25.5,"externalMode":"price","externalDay":1400,
        "meals":[{"id":"obedy","name":"Obědy"},{"id":"svaciny","name":"Svačiny"},{"id":"vecere","name":"Večeře"}],
        "pricePerDay":3200,"pricePeriod":"camp","pricePer":"person","arrivalInfo":"v pátek do 14:15, seminář od 14:45","departureInfo":"v neděli asi v 18:30",
        "notice":"Vstup do haly je povolen pouze po přezutí!","asksHealth":true,"takesLogin":true,"payBy":"${day(12)}",
        "sections":[{"id":"s1","title":"Co s sebou","text":"Obuv na pohybovou průpravu, švihadlo, karimatka"},{"id":"s2","title":"Podmínky účasti","text":"Dodržovat stanovený plán."}],"ownAccommodation":"full","places":40,"audience":"club","isOpen":true,"deadline":"${day(10)}",
        "cancelFees":[{"daysBefore":14,"percent":50},{"daysBefore":1,"percent":100}],
        "registrationCount":3,"paidCount":1,"account":"19-2000145399/0800",
        "freePlaces":{"${day(20)}":${if (full) 0 else 12},"${day(21)}":${if (full) 0 else 9},"${day(22)}":${if (full) 2 else 14}}}"""

    private val campMine = """{"token":"ukazka","title":"Zimní soustředění","from":"${day(20)}","to":"${day(22)}","amount":3000,"isAmountOpen":false}"""

    private fun registration(id: Int, first: String, last: String, extra: String) =
        """{"id":$id,"firstName":"$first","lastName":"$last","email":"${first.lowercase()}@example.cz","days":["${day(20)}","${day(21)}","${day(22)}"],
            "lessons":[{"count":3,"name":"Jirka Novák","price":900,"trainerId":"t1"}],"meals":[{"id":"obedy","name":"Obědy"},{"id":"svaciny","name":"Svačiny"}],
            "variableSymbol":"2600000$id","amount":3000$extra}"""

    fun camps(full: Boolean) = """{"defaultAccount":"19-2000145399/0800","camps":[${camp(full)}],"mine":[$campMine]}"""

    fun campDetail(full: Boolean) = """{"camp":${camp(full)},"freePlaces":{"${day(20)}":${if (full) 0 else 12},"${day(21)}":${if (full) 0 else 9},"${day(22)}":${if (full) 2 else 14}}}"""

    fun campPayment() = """{"camp":${camp(false)},"registration":${registration(1, "Tereza", "Nováková", ""","arrival":"afternoon"""")},
        "cancellation":{"fee":0,"percent":0},
        "lessonPlan":[{"date":"${day(20)}","start":"16:30","end":"17:15","trainer":"Jirka Novák"},{"date":"${day(21)}","start":"10:30","end":"11:15","trainer":"Jirka Novák"}],
        "payment":{"account":"19-2000145399/0800","amount":3000,"variableSymbol":"26000001",
        "qrText":"SPD*1.0*ACC:CZ6508000000192000145399*AM:3000.00*CC:CZK*X-VS:26000001*MSG:Zimni soustredeni Tereza Novakova"}}"""

    fun campRegistrations() = """{"registrations":[
        ${registration(1, "Tereza", "Nováková", ""","isClub":true""")},
        ${registration(2, "Petr", "Malý", ""","isExternal":true,"isCouple":true,"partnerName":"Jana Bílá","amount":6000,"paidAt":"2026-11-01T10:00:00.000Z"""")},
        ${registration(3, "Eva", "Žlutá", ""","accommodation":"own","amount":0,"isAmountOpen":true,"note":"Přijedu autem."""")}]}"""

    const val PARTNERS = """{"partner":{"id":"p","name":"Martin Dvořák","username":"martin"},"incoming":[],"outgoing":[]}"""
}
