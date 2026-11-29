package cz.tkkoskovi.sal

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

    fun open(path: String) {
        when {
            path.startsWith("/rozpis") -> lessonsSection = LessonsSection.Schedule
            path.startsWith("/lekce") -> lessonsSection = LessonsSection.Trainers
        }
        pending = path
    }

    fun done() {
        pending = null
    }

    fun lessonsSection(session: SessionModel): LessonsSection =
        if (!session.seesLessons) {
            LessonsSection.Schedule
        } else {
            lessonsSection ?: if (session.isSignedIn) LessonsSection.Trainers else LessonsSection.Schedule
        }
}

// Under the header of both parts of Lekce; an account without lessons has only
// the schedule, so there is nothing to switch.
@Composable
fun LessonsSwitcher(session: SessionModel) {
    if (!session.seesLessons) return
    Box(Modifier.fillMaxWidth().background(P.page).padding(horizontal = 16.dp, vertical = 10.dp)) {
        ChoicePills(
            LessonsSection.entries.map { it.name to it.title },
            AppNavigation.lessonsSection(session).name,
        ) { AppNavigation.lessonsSection = LessonsSection.valueOf(it) }
    }
}
