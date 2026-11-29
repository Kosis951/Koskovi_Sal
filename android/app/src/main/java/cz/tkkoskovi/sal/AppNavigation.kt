package cz.tkkoskovi.sal

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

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
    val current = AppNavigation.lessonsSection(session)

    Row(
        Modifier
            .fillMaxWidth()
            .background(P.page)
            .padding(horizontal = 16.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        LessonsSection.entries.forEach { section ->
            val on = section == current
            Box(
                Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(50))
                    .background(if (on) P.brand else P.subtle)
                    .border(1.dp, if (on) P.brand else P.line, RoundedCornerShape(50))
                    .clickable { AppNavigation.lessonsSection = section }
                    .padding(vertical = 10.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(section.title, color = if (on) Color.White else P.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
            }
        }
    }
}
