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

// Lekce holds the club's trainers, the visiting trainer's schedule and, when
// there are some, the training camps.
enum class LessonsSection(val title: String) {
    Trainers("Trenéři"),
    Schedule("Externí trenér"),
    Camps("Soustředění"),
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
            path.startsWith("/soustredeni") -> {
                lessonsSection = LessonsSection.Camps
                Camps.pending = path.removePrefix("/soustredeni").trim('/').takeIf { it.isNotEmpty() && '/' !in it }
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
        LessonsSection.Camps.takeIf { Camps.isVisible },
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
