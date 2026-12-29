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

    fun start(intent: Intent?) {
        intent?.getStringExtra("demo")?.let { account = it }
        isFull = intent?.getStringExtra("full") != null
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
            path == "/api/rozpis" -> SampleData.schedule(mine = who == "dancer")
            path == "/api/lesson-market" -> SampleData.market()
            path.startsWith("/api/info") -> SampleData.info(canEdit = who == "admin")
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
