package cz.tkkoskovi.sal

import android.content.Intent

// Made-up data instead of the web, for screenshots (android/screenshots/run.sh):
//   adb shell am start -n cz.tkkoskovi.sal/.MainActivity --es demo dancer --es url /info
// demo: "dancer", "admin" or "anonymous". Only in the debug build.
object Demo {
    private var account: String? = null
    private var offersUpdate = false

    fun start(intent: Intent?) {
        intent?.getStringExtra("demo")?.let { account = it }
        offersUpdate = intent?.getStringExtra("update") != null
    }

    fun update(): AppUpdate? = if (offersUpdate) AppUpdate(999, "1.0.999") else null

    fun response(method: String, path: String): String? {
        val who = account ?: return null
        if (method != "GET") return """{"message":"Ukázka"}"""
        return when {
            path == "/api/auth/session" -> session(who)
            path == "/api/availability" || path.startsWith("/api/availability?") -> availability()
            path == "/api/lessons" -> """{"trainers":[{"name":"Jirka","trainer":"jirka"}]}"""
            path.startsWith("/api/lessons/") -> calendar(who)
            path == "/api/rozpis" -> schedule(who)
            path == "/api/info" -> info(who)
            path == "/api/account/partners" -> """{"partner":{"id":"p","name":"Martin Dvořák","username":"martin"},"incoming":[],"outgoing":[]}"""
            path.startsWith("/api/account/partners/search") ->
                """{"people":[{"name":"Martin Dvořák","username":"martin"},{"name":"Kateřina Dvořáková","username":"kata"}]}"""
            path == "/api/account/profile" ->
                """{"profile":{"displayName":"Tereza Nováková","firstName":"Tereza","lastName":"Nováková","email":"tereza@example.cz"}}"""
            path == "/api/admin-users" -> users()
            path == "/api/recurring-trainings" -> """{"trainings":[{"key":"a","title":"Děti","weekday":1,"start":"15:15","end":"17:00","trainer":"Šárka"},{"key":"b","title":"Junioři","weekday":2,"start":"16:30","end":"17:15"}]}"""
            else -> "{}"
        }
    }

    private fun day(offset: Long) = Dates.addDays(offset, Dates.todayKey())

    private fun session(who: String) = when (who) {
        "anonymous" -> """{"authenticated":false}"""
        "admin" -> """{"authenticated":true,"displayName":"Petr Správce","role":"admin","username":"spravce"}"""
        else -> """{"authenticated":true,"displayName":"Tereza Nováková","role":"viewer","username":"tereza","scheduleName":"Novák"}"""
    }

    private fun booking(id: String, date: String, start: String, end: String, title: String, extra: String = "") =
        """{"id":"$id","title":"$title","organizer":"TK Koškovi","date":"$date","start":"$start","end":"$end","status":"confirmed","bookingKind":"hall"$extra}"""

    private fun availability(): String {
        val week = Dates.week(Dates.weekStart(Dates.todayKey()))
        val today = Dates.todayKey()
        val bookings = mutableListOf(
            booking("recurring-deti", week[0], "15:15", "17:00", "Děti"),
            booking("a", week[0], "18:00", "20:00", "Seminář LAT", ""","eventType":"seminar","trainer":"Jirka""""),
            booking("recurring-prvni", week[1], "15:45", "16:30", "První krůčky"),
            booking("recurring-jun", week[1], "16:30", "17:15", "Junioři"),
            booking("b", week[3], "18:00", "19:30", "Společná LAT", ""","eventType":"soustredeni""""),
            booking("c", week[4], "18:00", "21:00", "Uzavřená akce", ""","status":"maintenance""""),
            booking("t1", today, "14:30", "16:00", "Soustředění juniorů", ""","eventType":"soustredeni","trainer":"Šárka","note":"Rumba a cha-cha, s sebou pití.","cleanupRequired":true"""),
            booking("recurring-t2", today, "16:30", "18:00", "Společná LAT"),
            booking("t3", today, "19:00", "20:00", "Obsazeno – zkouška", ""","status":"maintenance""""),
        )
        return """{"bookings":[${bookings.joinToString(",")}],
            "hall":{"openingHours":[${(0..6).joinToString(",") { """{"day":$it,"label":"","start":"10:30","end":"22:00"}""" }}]},
            "recurringCancellations":[{"id":"x","date":"$today","start":"20:30","end":"21:15","title":"Latino Ladies"}]}"""
    }

    private fun lesson(id: String, offset: Long, start: String, end: String, status: String, extra: String = "") =
        """{"id":"$id","date":"${day(offset)}","start":"$start","end":"$end","requester":"Tereza Nováková","status":"$status","partner":"Martin"$extra}"""

    private fun calendar(who: String): String {
        val slots = listOf(2L to listOf("16:00", "16:45", "17:30"), 4L to listOf("15:00", "15:45", "16:30", "17:15"), 5L to listOf("10:00", "10:45"))
            .flatMap { (offset, times) ->
                times.map { """{"date":"${day(offset)}","start":"$it","end":"${Dates.time(Dates.minutes(it) + 45)}","state":"free"}""" }
            }
        val mine = if (who == "admin") "" else listOf(
            lesson("l1", 1, "17:00", "17:45", "confirmed"),
            lesson("l2", 3, "18:00", "18:45", "pending", ""","note":"Prosím jive a samba.""""),
        ).joinToString(",")
        val manage = who == "admin"
        return """{"trainer":"jirka","trainerName":"Jirka","canManage":$manage,"isOwnCalendar":false,"viewerPartner":"Martin",
            "mine":[$mine],"slots":[${slots.joinToString(",")}],
            "requests":[${if (manage) lesson("r1", 2, "15:15", "16:00", "pending") else ""}],
            "lessons":[${if (manage) lesson("c1", 1, "17:00", "17:45", "confirmed") else ""}],
            "windows":[${if (manage) """{"id":"w","start":"14:00","end":"18:00","lessonMinutes":45,"weekday":2}""" else ""}]}"""
    }

    private fun schedule(who: String): String {
        fun label(offset: Long) = Dates.date(day(offset))!!.let { "${it.dayOfMonth}.${it.monthValue}." }
        val body = listOf(
            label(9),
            "10:00–10:45 – Novák / Dvořáková", "10:45–11:30 – Svoboda / Černá", "11:30–12:15 – Procházka / Veselá",
            "13:00–13:45 – Oběd", "13:45–14:30 – Novák / Dvořáková", "15:15–15:30 – Coffee break", "18:00–19:00 – GROUP LAT",
            label(10),
            "9:30–10:15 – Kučera / Horáková", "10:15–11:00 – Procházka / Veselá",
        ).joinToString("\\n")
        val mine = if (who == "dancer") ""","mine":["${day(9)}|10:00","${day(9)}|13:45"]""" else ""
        return """{"body":"$body","published":true,"title":"Externí trenér – Massimo"$mine}"""
    }

    private fun info(who: String) = """{"canEdit":${who == "admin"},
        "schedule":{"title":"Externí trenér – Massimo","from":"${day(9)}","to":"${day(10)}"},
        "today":[{"title":"Soustředění juniorů","kind":"block","start":"14:30","end":"16:00"},{"title":"Latino Ladies","kind":"cancelled","start":"20:30","end":"21:15"}],
        "upcoming":[{"title":"Zimní soustředění","eventType":"soustredeni","from":"${day(20)}","to":"${day(22)}"}],
        "announcements":[
            {"id":"1","title":"Je tu rozpis externího trenéra","body":"Massimo přijede za týden. Podívej se, kdy máš lekci.","kind":"schedule","audience":"all","pinned":true,"createdAt":"${day(0)}T08:00:00.000Z"},
            {"id":"2","title":"Vánoční provoz sálu","body":"Mezi svátky je sál otevřený každý den od 10:30.","kind":"hall","audience":"all","pinned":false,"createdAt":"${day(-3)}T10:00:00.000Z"}]}"""

    private fun users() = """{"trainerRequests":[{"username":"petr","firstName":"Petr","lastName":"Trenér","email":"petr@example.cz"}],"users":[
        {"username":"tereza","role":"viewer","displayName":"Tereza Nováková","email":"tereza@example.cz","preset":"viewer","permissions":{"hall":"view","lessons":"view","schedule":"view","news":"view","users":"none","stats":"none"}},
        {"username":"jirka","role":"trainer","displayName":"Jirka Trenér","email":"jirka@example.cz","preset":"trainer","permissions":{"hall":"own","lessons":"trainer","schedule":"view","news":"view","users":"none","stats":"none"}},
        {"username":"sarka","role":"manager","displayName":"Šárka","preset":null,"permissions":{"hall":"all","lessons":"view","schedule":"view","news":"edit","users":"none","stats":"view"}}]}"""
}
