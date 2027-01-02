package cz.tkkoskovi.sal

import android.content.Intent

// Made-up data instead of the web, for screenshots (android/screenshots/run.sh):
//   adb shell am start -n cz.tkkoskovi.sal/.MainActivity --es demo dancer --es url /info
// demo: "dancer", "admin", "guest" (from a camp's registration) or "anonymous". Only in the debug build.
object Demo {
    private var account: String? = null
    private var offersUpdate = false

    // The camp's accommodation is taken.
    private var isFull = false

    // "waitlist" (nothing free), "waiting", "offer" or "interest".
    private var part: String? = null

    fun start(intent: Intent?) {
        intent?.getStringExtra("demo")?.let { account = it }
        isFull = intent?.getStringExtra("full") != null
        part = intent?.getStringExtra("part")
        offersUpdate = intent?.getStringExtra("update") != null
    }

    fun update(): AppUpdate? = if (offersUpdate) AppUpdate(999, "1.0.999") else null

    fun response(method: String, path: String): String? {
        val who = account ?: return null
        if (method != "GET") return """{"message":"Ukázka"}"""
        return when {
            path == "/api/auth/session" -> session(who)
            path == "/api/availability" || path.startsWith("/api/availability?") -> availability()
            path == "/api/lessons" -> SampleData.TRAINERS
            path.startsWith("/api/lessons/") -> SampleData.calendar(manage = who == "admin")
            path == "/api/rozpis" -> schedule(who)
            path == "/api/rozpis/platby" -> payments()
            path == "/api/kalendar" -> personalCalendar()
            path == "/api/kalendar/akce" ->
                """{"events":[{"id":2,"title":"Ples v Brně","place":"Brno","dateFrom":"${day(14)}","dateTo":"${day(14)}","start":"19:00","mine":false,"people":["Jana Bílá","Petr Malý"]}]}"""
            path == "/api/dochazka" ->
                """{"canAnswer":true,"items":{"recurring-t2":{"coming":3,"notComing":1,"mine":true,"names":{"coming":["Jana Bílá","Petr Malý","Tereza Nováková"],"notComing":["Eva Žlutá"]}}}}"""
            path == "/api/lesson-market" -> SampleData.market()
            path.startsWith("/api/info") -> info(who)
            path == "/api/account/partners" -> SampleData.PARTNERS
            path.startsWith("/api/account/partners/search") ->
                """{"people":[{"name":"Martin Dvořák","username":"martin"},{"name":"Kateřina Dvořáková","username":"kata"}]}"""
            path == "/api/account/profile" ->
                """{"profile":{"displayName":"Tereza Nováková","firstName":"Tereza","lastName":"Nováková","email":"tereza@example.cz"}}"""
            path.startsWith("/api/soustredeni/platba/") -> SampleData.campPayment()
            path.endsWith("/prihlasky") -> SampleData.campRegistrations()
            path.startsWith("/api/soustredeni/") -> SampleData.campDetail(full = isFull)
            path.startsWith("/api/soustredeni") -> SampleData.camps(full = isFull)
            path == "/api/admin-users" -> users()
            path == "/api/recurring-trainings" -> """{"trainings":[{"key":"a","title":"Děti","weekday":1,"start":"15:15","end":"17:00","trainer":"Šárka"},{"key":"b","title":"Junioři","weekday":2,"start":"16:30","end":"17:15"}]}"""
            else -> "{}"
        }
    }

    private fun day(offset: Long) = Dates.addDays(offset, Dates.todayKey())

    private fun schedule(who: String): String {
        val sample = SampleData.schedule(mine = who == "dancer")
        val isFull = part in listOf("waitlist", "waiting", "offer")
        val offer = if (part == "offer") {
            ""","offer":{"date":"${day(9)}","start":"11:30","end":"12:15","until":"${java.time.Instant.now().plusSeconds(6000)}"}"""
        } else {
            ""
        }
        val mine = if (part == "waiting" || part == "offer") ""","mine":{"name":"Martin Novák / Tereza Nováková","position":${if (part == "offer") 1 else 2}$offer}""" else ""
        return (if (isFull) sample.replace("volno", "Malý / Bílá") else sample)
            .replace(""""hideNames":false}""", """"hideNames":false,"waitlist":{"count":${if (isFull) 3 else 0},"held":[]$mine}}""")
    }

    private fun payments() = """{"schedules":[{"id":1,"title":"Externí trenér – Massimo","price":1200,"people":[
        {"key":"a","name":"Novák / Dvořáková","lessons":2,"paid":2,"times":["so 9. 1. 10:00","so 9. 1. 13:45"]},
        {"key":"b","name":"Svoboda / Černá","lessons":2,"paid":1,"times":["so 9. 1. 10:45","so 9. 1. 15:30"]},
        {"key":"c","name":"Kučera / Horáková","lessons":2,"paid":0,"times":["so 9. 1. 12:15","ne 10. 1. 9:30"]}]}]}"""

    private fun personalCalendar() = """{"canAdd":true,"url":"https://sal.tkkoskovi.cz/api/kalendar/ukazka.ics","items":[
        {"id":"l1","kind":"lesson","title":"Lekce: Jirka","place":"Sál TK Koškovi","dateFrom":"${day(0)}","dateTo":"${day(0)}","start":"16:00","end":"16:45"},
        {"id":"e1","kind":"event","title":"Workshop samby s Marií","place":"Praha","dateFrom":"${day(0)}","dateTo":"${day(0)}","eventId":1,"people":["Tereza Nováková","Petr Malý"]},
        {"id":"s1","kind":"competition","title":"Cena Plzně","place":"Plzeň","dateFrom":"${day(7)}","dateTo":"${day(7)}"},
        {"id":"c1","kind":"camp","title":"Zimní soustředění","place":"Penzion U Lesa","dateFrom":"${day(20)}","dateTo":"${day(22)}"}]}"""

    private fun info(who: String): String {
        val sample = SampleData.info(canEdit = who == "admin")
        if (part != "interest") return sample
        val voters = if (who == "admin") {
            ""","voters":[{"choice":1,"name":"Novák / Dvořáková","times":["${day(9)}:am","${day(10)}:am","${day(10)}:pm"]},{"choice":0,"name":"Jana Bílá"}]"""
        } else {
            ""","partner":"Martin Novák""""
        }
        return sample.replace(
            """"announcements":[""",
            """"announcements":[{"id":"0","title":"Přijede Massimo","body":"Lekce po 45 minutách. Dej vědět, kolik jich chceš a kdy můžeš.","kind":"info","audience":"all","pinned":true,"createdAt":"${day(0)}T09:00:00.000Z",
                "poll":{"options":["1","2","3","4"],"counts":[1,3,0,1],"mine":1,"lessons":4,"totalLessons":11,"people":8,"days":["${day(9)}","${day(10)}"],"myTimes":["${day(9)}:am"]$voters}},""",
        )
    }

    private fun session(who: String) = when (who) {
        "anonymous" -> """{"authenticated":false}"""
        "admin" -> """{"authenticated":true,"displayName":"Petr Správce","role":"admin","username":"spravce"}"""
        "guest" -> """{"authenticated":true,"displayName":"Karel Cizí","role":"viewer","username":"karel","temporaryUntil":"${Dates.addDays(22, Dates.todayKey())}",
            "permissions":{"hall":"view","lessons":"none","schedule":"view","news":"none","users":"none","stats":"none","camps":"none"}}"""
        else -> """{"authenticated":true,"displayName":"Tereza Nováková","role":"viewer","username":"tereza","scheduleName":"Novák"}"""
    }

    private fun availability(): String {
        val today = Dates.todayKey()
        return SampleData.availability(
            listOf(
                SampleData.booking("t1", today, "14:30", "16:00", "Soustředění juniorů", ""","eventType":"soustredeni","trainer":"Šárka","note":"Rumba a cha-cha, s sebou pití.","cleanupRequired":true"""),
                SampleData.booking("recurring-t2", today, "16:30", "18:00", "Společná LAT"),
                SampleData.booking("t3", today, "19:00", "20:00", "Obsazeno – zkouška", ""","status":"maintenance""""),
            ),
            cancelledToday = true,
        )
    }

    private fun users() = """{"trainerRequests":[{"username":"petr","firstName":"Petr","lastName":"Trenér","email":"petr@example.cz"}],"users":[
        {"username":"tereza","role":"viewer","clubMember":true,"displayName":"Tereza Nováková","email":"tereza@example.cz","preset":"viewer","permissions":{"hall":"view","lessons":"view","schedule":"view","news":"view","users":"none","stats":"none"}},
        {"username":"jirka","role":"trainer","clubMember":false,"displayName":"Jirka Trenér","email":"jirka@example.cz","preset":"trainer","permissions":{"hall":"own","lessons":"trainer","schedule":"view","news":"view","users":"none","stats":"none"}},
        {"username":"sarka","role":"manager","clubMember":true,"displayName":"Šárka","preset":null,"permissions":{"hall":"all","lessons":"view","schedule":"view","news":"edit","users":"none","stats":"view"}}]}"""
}
