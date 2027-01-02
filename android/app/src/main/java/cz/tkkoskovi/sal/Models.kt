package cz.tkkoskovi.sal

import kotlinx.serialization.Serializable

// --- Session ---

@Serializable
data class SessionInfo(
    val authenticated: Boolean = false,
    val displayName: String? = null,
    val role: String? = null,
    val username: String? = null,
    // How the dancer is written in the visiting trainer's schedule.
    val scheduleName: String? = null,
    // What the account may do (an older web sends only the role).
    val permissions: Permissions? = null,
    // "pending" while the trainer request from the registration waits.
    val trainerRequest: String? = null,
    // Labelled "TK Koškovi": a member of the club.
    val clubMember: Boolean? = null,
    // From a camp's registration: the last day before it is deleted.
    val temporaryUntil: String? = null,
)

// What an account may do, section by section (as permissions.ts on the web).
@Serializable
data class Permissions(
    val hall: String = "view",
    val lessons: String = "view",
    val schedule: String = "view",
    // Announcements in Info ("none": only the camps there).
    val news: String = "view",
    val users: String = "none",
    val stats: String = "none",
    // Training camps and the registrations for them.
    val camps: String = "none",
) {
    fun get(key: String) = when (key) {
        "hall" -> hall
        "lessons" -> lessons
        "schedule" -> schedule
        "news" -> news
        "users" -> users
        "camps" -> camps
        else -> stats
    }

    fun with(key: String, value: String) = when (key) {
        "hall" -> copy(hall = value)
        "lessons" -> copy(lessons = value)
        "schedule" -> copy(schedule = value)
        "news" -> copy(news = value)
        "users" -> copy(users = value)
        "camps" -> copy(camps = value)
        else -> copy(stats = value)
    }

    fun asMap() = mapOf("camps" to camps, "hall" to hall, "lessons" to lessons, "news" to news, "schedule" to schedule, "stats" to stats, "users" to users)

    data class Section(val key: String, val label: String, val options: List<Pair<String, String>>)

    companion object {
        fun preset(role: Role?) = when (role) {
            Role.admin -> Permissions("all", "all", "edit", "edit", "manage", "view", "manage")
            Role.manager -> Permissions("all", "view", "edit", "edit", "none", "view", "manage")
            Role.trainer -> Permissions("own", "trainer", "view", "view", "none", "none")
            else -> Permissions()
        }

        val sections = listOf(
            Section("hall", "Kalendář sálu", listOf("view" to "Vidí", "own" to "Přidává své", "all" to "Upravuje vše")),
            Section("lessons", "Lekce", listOf("none" to "Nevidí", "view" to "Vidí trenéry", "trainer" to "Vlastní kalendář", "all" to "Spravuje všechny")),
            Section("schedule", "Rozpis", listOf("view" to "Vidí", "edit" to "Upravuje")),
            Section("news", "Info (oznámení)", listOf("none" to "Jen soustředění", "view" to "Vidí", "edit" to "Přidává a upravuje")),
            Section("camps", "Soustředění", listOf("none" to "Nespravuje", "manage" to "Spravuje přihlášky")),
            Section("users", "Uživatelé", listOf("none" to "Nevidí", "manage" to "Spravuje")),
            Section("stats", "Přehled a historie", listOf("none" to "Nevidí", "view" to "Vidí")),
        )
    }
}

enum class Role(val label: String) {
    admin("Hlavní správce"),
    manager("Správa sálu"),
    trainer("Trenér"),
    viewer("Tanečník");

    companion object {
        fun of(value: String?) = entries.firstOrNull { it.name == value }
    }
}

// --- Hall calendar ---

@Serializable
data class Booking(
    val id: String,
    val title: String = "",
    val organizer: String? = null,
    val date: String,
    val start: String,
    val end: String,
    val status: String = "",
    val eventType: String? = null,
    val bookingKind: String? = null,
    val note: String? = null,
    val trainer: String? = null,
    val cleanupRequired: Boolean? = null,
    val cleanedAt: String? = null,
    val createdBy: String? = null,
) {
    val isTraining get() = id.startsWith("recurring-")
    val isBusy get() = status == "maintenance"
    // "Zavřeno": the hall is closed, not taken.
    val isClosed get() = isBusy && eventType == "zavreno"
    val waitsForCleanup get() = cleanupRequired == true && cleanedAt == null

    val kindLabel: String
        get() = when {
            isTraining -> "Trénink"
            // A block of a visiting trainer's schedule (its seminars stay seminars).
            id.startsWith("rozpis-") -> if ("-seminar-" in id) "Seminář" else "Externí trenér"
            isBusy -> if (isClosed) "Zavřeno" else "Obsazeno"
            eventType == "akce" -> "Klubová akce"
            eventType == "soustredeni" -> "Soustředění"
            eventType == "seminar" -> "Seminář"
            bookingKind == "individual-lesson" -> "Lekce"
            else -> "Akce"
        }
}

@Serializable
data class CancellationNotice(
    val id: String,
    val date: String,
    val start: String,
    val end: String,
    val title: String = "",
)

@Serializable
data class OpeningHours(val day: Int, val label: String = "", val start: String, val end: String)

@Serializable
data class HallSettings(val openingHours: List<OpeningHours> = emptyList())

@Serializable
data class AvailabilityResponse(
    val bookings: List<Booking> = emptyList(),
    val hall: HallSettings? = null,
    val recurringCancellations: List<CancellationNotice>? = null,
)

// --- Lessons with trainers ---

@Serializable
data class TrainerInfo(val name: String, val trainer: String)

@Serializable
data class TrainersResponse(val trainers: List<TrainerInfo> = emptyList())

@Serializable
data class LessonTime(val start: String = "", val end: String = "")

@Serializable
data class TrainerLesson(
    val id: String,
    val date: String,
    val start: String,
    val end: String,
    val requester: String = "",
    val status: String = "",
    val note: String? = null,
    val partner: String? = null,
    val guest: String? = null,
    val phone: String? = null,
    // Moved to fill a gap before it: the time before ("16:15–17:00"), until
    // when the dancer may confirm, "asked" | "confirmed" | "declined" | "expired".
    val movedFrom: String? = null,
    val moveState: String? = null,
    val moveUntil: String? = null,
    // Where the own lesson moves if the time before it stays free.
    val shiftTo: LessonTime? = null,
) {
    val isAskingMove
        get() = moveState == "asked" && (moveUntil?.let { Dates.instant(it) }?.isAfter(java.time.Instant.now()) ?: false)

    val statusLabel
        get() = when (status) {
            "confirmed" -> "Potvrzená"
            "pending" -> "Čeká na trenéra"
            "declined" -> "Odmítnutá"
            else -> "Zrušená"
        }
}

@Serializable
data class LessonSlot(
    val date: String,
    val start: String,
    val end: String,
    val state: String,
    val lessonId: String? = null,
    val requester: String? = null,
    // Free time before the lesson in it: it moves there 24 hours ahead.
    val gap: Boolean? = null,
    // A free time with free time before it: a lesson booked here moves there
    // 24 hours ahead, if nobody takes the earlier time.
    val shiftTo: LessonTime? = null,
)

// A time the trainer teaches: every week (weekday 1 = Monday … 7) or one day.
@Serializable
data class TrainerWindow(
    val id: String,
    val start: String,
    val end: String,
    val lessonMinutes: Int = 45,
    val weekday: Int? = null,
    val date: String? = null,
    val validFrom: String? = null,
    val validUntil: String? = null,
)

@Serializable
data class TrainerCalendar(
    // Only for the trainer (and whoever manages all calendars).
    val windows: List<TrainerWindow> = emptyList(),
    val canManage: Boolean = false,
    // The viewer is this trainer (an administrator who manages it may sign up).
    val isOwnCalendar: Boolean? = null,
    val lessons: List<TrainerLesson> = emptyList(),
    val mine: List<TrainerLesson> = emptyList(),
    val requests: List<TrainerLesson> = emptyList(),
    val slots: List<LessonSlot> = emptyList(),
    val trainer: String,
    val trainerName: String = "",
    val viewerPartner: String? = null,
)

// --- The visiting trainer's public schedule ---

@Serializable
data class PublicScheduleResponse(
    val body: String = "",
    val published: Boolean = false,
    val publishedAt: String? = null,
    val title: String = "",
    // For a signed-in dancer: their lessons ("date|start", partner's too) and,
    // until they answer, a row found by their name to confirm.
    val mine: List<String>? = null,
    val linkSuggestion: String? = null,
    // Swaps of lessons between couples (schedule-swaps-db.ts on the web).
    val swaps: List<ScheduleSwap>? = null,
    // Every trainer's schedule (more can come at once); null: an older web,
    // then the fields above are the only one.
    val schedules: List<ScheduleEntry>? = null,
    // The account's lessons it can still sign off from by itself ("date|start")
    // and whom it can sign up: the couple, one of them, children.
    val signOff: List<String>? = null,
    val signupNames: List<String>? = null,
)

// A swap of two lessons: valid once everybody with an account confirmed it.
@Serializable
data class ScheduleSwap(
    val id: String,
    val a: Side,
    val b: Side,
    val canAnswer: Boolean = false,
    val isRequester: Boolean = false,
    val people: List<Person> = emptyList(),
    val requesterName: String = "",
    // "pending" | "done" | "declined" | "cancelled"
    val status: String = "pending",
) {
    @Serializable
    data class Side(val date: String, val start: String, val end: String, val text: String = "")

    @Serializable
    data class Person(val name: String, val isConfirmed: Boolean = false)
}

@Serializable
data class ScheduleEntry(
    val id: Int,
    val title: String = "",
    val body: String = "",
    val published: Boolean = false,
    val cancelTrainings: Boolean? = null,
    // People sign up for the free times by themselves, for at most so many
    // lessons; the others' names are hidden until the first day. null: an older web.
    val signup: Boolean? = null,
    val signupLimit: Int? = null,
    val hideNames: Boolean? = null,
    // Who waits for a free time; null: an older web.
    val waitlist: ScheduleWaitlist? = null,
)

// --- Account ---

@Serializable
data class Profile(
    val displayName: String? = null,
    val firstName: String? = null,
    val lastName: String? = null,
    val email: String? = null,
    val partnerName: String? = null,
    val phone: String? = null,
    val scheduleName: String? = null,
)

@Serializable
data class ProfileResponse(
    val profile: Profile = Profile(),
    // The link to a ČSTS member (by IDT).
    val csts: CompetitionMe? = null,
)
