package cz.tkkoskovi.sal

import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

// Lekce holds the club's trainers and the visiting trainer's schedule.
enum class LessonsSection(val title: String) {
    Trainers("Trenéři"),
    Schedule("Externí trenér"),
    Market("Burza"),
}

// Lets notifications and links inside the app open a screen by its web
// address ("/rozpis", "/info"…); App() switches to it.
object AppNavigation {
    var pending by mutableStateOf<String?>(null)
        private set

    // The full-screen sign-in is open.
    var signingIn by mutableStateOf(false)

    // null until somebody chooses: the trainers for signed-in people, the
    // public schedule for the others.
    var lessonsSection by mutableStateOf<LessonsSection?>(null)

    // The trainer whose lessons Lekce should open.
    var trainer by mutableStateOf<String?>(null)

    // The problem or idea whose chat is open over the app.
    var ticket by mutableStateOf<String?>(null)

    // Správa → Maily over the app, from a notification.
    var showingMails by mutableStateOf(false)

    fun open(path: String) {
        // "/profil?zprava=<id>" for its sender, "/admin/napady?zprava=<id>" for
        // the managers.
        Uri.parse(path).getQueryParameter("zprava")?.takeIf { it.isNotEmpty() }?.let { ticket = it }
        if (path.startsWith("/admin/maily")) showingMails = true
        when {
            path.startsWith("/burza-lekci") -> lessonsSection = LessonsSection.Market
            path.startsWith("/rozpis") -> lessonsSection = LessonsSection.Schedule
            // "/lekce/<trainer>"
            path.startsWith("/lekce") -> {
                lessonsSection = LessonsSection.Trainers
                path.trim('/').split("/").takeIf { it.size == 2 }?.let { trainer = Uri.decode(it[1]) }
            }
            // "/soustredeni/<id>", "/soustredeni/<id>/rozpis",
            // "/soustredeni/platba/<token>" or "/soustredeni/trener/<token>"
            path.startsWith("/soustredeni") -> {
                val parts = path.trim('/').split("/")
                if (parts.size == 2) Camps.pending = parts[1]
                if (parts.size == 3 && parts[2] == "rozpis") {
                    Camps.openedTimetable = Camps.timetables.firstOrNull { it.id == parts[1] } ?: CampTimetableLink(parts[1])
                }
                if (parts.size == 3 && parts[1] == "platba") Camps.pendingRegistration = parts[2]
                if (parts.size == 3 && parts[1] == "trener") TrainerAccess.opened = parts[2]
            }
        }
        pending = path
    }

    fun done() {
        pending = null
    }

    fun lessonsSections(session: SessionModel): List<LessonsSection> = listOfNotNull(
        LessonsSection.Trainers.takeIf { session.seesLessons },
        LessonsSection.Schedule,
        LessonsSection.Market.takeIf { session.isSignedIn && session.seesLessons },
    )

    fun lessonsSection(session: SessionModel): LessonsSection =
        lessonsSection?.takeIf { it in lessonsSections(session) }
            ?: if (session.isSignedIn && session.seesLessons) LessonsSection.Trainers else LessonsSection.Schedule
}

// Under the header of the parts of Lekce, when there is something to switch
// (an account without lessons does not have the trainers).
@Composable
fun LessonsSwitcher(session: SessionModel) {
    val sections = AppNavigation.lessonsSections(session)
    if (sections.size < 2) return
    Box(Modifier.fillMaxWidth().background(P.page).padding(horizontal = 16.dp, vertical = 10.dp)) {
        ChoicePills(
            sections.map { it.name to it.title },
            AppNavigation.lessonsSection(session).name,
        ) { AppNavigation.lessonsSection = LessonsSection.valueOf(it) }
    }
}
