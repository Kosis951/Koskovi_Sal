package cz.tkkoskovi.sal

import android.content.Context
import android.content.SharedPreferences
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.compose.runtime.LaunchedEffect
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable

// A camp where the person teaches; the token leads to their lessons there.
@Serializable
data class CampTeaching(
    val token: String,
    val title: String = "",
    val from: String = "",
    val to: String = "",
    val trainer: String = "",
)

// Whom and when one trainer teaches at a camp (/api/soustredeni/trener/<token>).
@Serializable
data class TrainerSchedule(
    val camp: CampInfo = CampInfo(),
    val days: List<Day> = emptyList(),
    val trainer: String = "",
) {
    @Serializable
    data class CampInfo(val title: String = "", val from: String = "", val to: String = "")

    @Serializable
    data class Day(val dateKey: String? = null, val rows: List<Row> = emptyList())

    @Serializable
    data class Row(val kind: String = "", val start: String? = null, val end: String? = null, val text: String = "")

    val scheduleDays: List<ScheduleDay>
        get() = days.map { day ->
            ScheduleDay(
                day.dateKey,
                day.rows.map { row ->
                    val kind = when (row.kind) {
                        "break" -> RowKind.Pause
                        "group" -> RowKind.Group
                        else -> RowKind.Lesson
                    }
                    ScheduleRow(kind, row.start, row.end, row.text)
                }.toMutableList(),
            )
        }
}

// The trainers' links ("/soustredeni/trener/<token>", in the app
// "tkkoskovi://trener/<token>"). Somebody without an account then sees only
// their lessons, until they open the whole app.
object TrainerAccess {
    private lateinit var prefs: SharedPreferences
    private val link = Regex("""trener/([A-Za-z0-9_-]{16,})""")

    // The newest first.
    var tokens by mutableStateOf<List<String>>(emptyList())
        private set
    var only by mutableStateOf(false)
        private set

    // Just opened from a link: App() decides how to show it.
    var arriving by mutableStateOf<String?>(null)

    // The lessons open over the app.
    var opened by mutableStateOf<String?>(null)

    fun init(context: Context) {
        prefs = context.getSharedPreferences("trainer", Context.MODE_PRIVATE)
        tokens = prefs.getString("tokens", "").orEmpty().split(" ").filter { it.isNotEmpty() }
        only = prefs.getBoolean("only", false)
    }

    fun tokenIn(text: String): String? = link.find(text)?.groupValues?.get(1)

    fun remember(token: String) {
        tokens = (listOf(token) + tokens).distinct().take(8)
        prefs.edit().putString("tokens", tokens.joinToString(" ")).apply()
    }

    fun showOnly(value: Boolean) {
        only = value
        prefs.edit().putBoolean("only", value).apply()
    }
}

// The app of a trainer without an account: only their lessons.
@Composable
fun TrainerOnlyScreen(token: String) {
    TrainerPlanScreen(token, onBack = null) {
        SecondaryButton("Celá aplikace TK Koškovi") {
            TrainerAccess.showOnly(false)
            AppNavigation.open("/info")
        }
        FieldNote("Kalendář sálu, info a přihlášení. K tomuhle rozpisu se vrátíš v Infu, nebo znovu přes odkaz.")
    }
}

@Composable
fun TrainerPlanScreen(token: String, onBack: (() -> Unit)?, footer: @Composable () -> Unit = {}) {
    val scope = rememberCoroutineScope()
    var schedule by remember(token) { mutableStateOf<TrainerSchedule?>(null) }
    var error by remember(token) { mutableStateOf<String?>(null) }
    // The day shown (null: today or the next one; "all").
    var choice by remember(token) { mutableStateOf<String?>(null) }

    suspend fun load() {
        try {
            val found = Api.get<TrainerSchedule>("/api/soustredeni/trener/${Api.segment(token)}")
            schedule = found
            TrainerTimer.show(token, found)
            error = null
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (problem: Exception) {
            error = problem.message
        }
    }

    LaunchedEffect(token) { load() }
    // Changes made while the app was away.
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { scope.launch { load() } }
    if (onBack != null) BackHandler(onBack = onBack)

    val days = remember(schedule) { schedule?.scheduleDays.orEmpty() }
    val today = Dates.todayKey()
    val now = Dates.minutes(Dates.nowTime())
    val keys = days.mapNotNull { it.dateKey }
    val shown = when {
        keys.size < 2 -> "all"
        choice == "all" || choice in keys -> choice!!
        else -> keys.firstOrNull { it >= today } ?: "all"
    }

    ScreenScaffold(
        header = {
            val title = schedule?.trainer?.ifBlank { null } ?: "Můj rozpis"
            val subtitle = schedule?.camp?.let { "${it.title} · ${campRange(it.from, it.to)}" } ?: "Lekce na soustředění"
            if (onBack != null) SubHeader(title, subtitle, onBack) else BrandHeader(title, subtitle)
        },
        onRefresh = { load() },
    ) {
        error?.let { item { ErrorBanner(it) } }
        if (schedule != null && days.isEmpty()) {
            item { EmptyCard(Icons.Rounded.CalendarMonth, "Rozpis zatím není hotový", "Až budou lekce uložené, najdeš je tady.") }
        }
        days.firstOrNull { it.dateKey == today }?.let { item(key = "now") { TrainerNowCard(remember(it) { TimerStep.of(it) }) } }
        if (keys.any { it >= today }) item(key = "timer") { TrainerTimerCard(token) }
        if (keys.size > 1) {
            item(key = "days") {
                Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    keys.forEach { key -> DayChip(if (key == today) "Dnes" else Dates.shortDay(key), key == shown) { choice = key } }
                    DayChip("Všechny dny", shown == "all") { choice = "all" }
                }
            }
        }
        days.filter { shown == "all" || it.dateKey == shown }.forEachIndexed { index, day ->
            item(key = "day-${day.dateKey ?: index}") {
                Card {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            day.dateKey?.let { dayTitleCapital(it) } ?: "Rozpis",
                            color = P.ink,
                            fontSize = 20.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.weight(1f),
                        )
                        if (day.dateKey == today) Badge("Dnes", P.free)
                    }
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        day.rows.forEach { row ->
                            val date = day.dateKey
                            val end = row.end?.let { Dates.minutes(it) }
                            val start = row.start?.let { Dates.minutes(it) }
                            val past = date != null && (date < today || (date == today && end != null && end <= now))
                            val current = date == today && start != null && end != null && start <= now && now < end
                            ScheduleRowView(row, past, current, mine = false) {}
                        }
                    }
                }
            }
        }
        item(key = "footer") { Column(verticalArrangement = Arrangement.spacedBy(10.dp)) { footer() } }
    }
}

@Composable
internal fun DayChip(text: String, on: Boolean, onClick: () -> Unit) {
    Text(
        text,
        color = if (on) Color.White else P.ink,
        fontSize = 14.sp,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(if (on) P.accent else P.surface)
            .border(1.dp, if (on) P.accent else P.line, RoundedCornerShape(50))
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 10.dp),
    )
}

// The link that came in a message, pasted by hand (the login screen).
@Composable
fun TrainerLinkDialog(onDismiss: () -> Unit, onToken: (String) -> Unit) {
    var link by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Odkaz na tvůj rozpis", fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Vlož odkaz, který ti poslal organizátor soustředění. Účet k tomu nepotřebuješ.")
                Field("Odkaz", link, { link = it }, placeholder = "https://…")
                error?.let { ErrorBanner(it) }
            }
        },
        confirmButton = {
            TextButton(onClick = {
                val token = TrainerAccess.tokenIn(link)
                if (token != null) onToken(token) else error = "To není odkaz na rozpis trenéra. Vlož celý odkaz, který ti přišel."
            }) { Text("Otevřít rozpis", color = P.accent, fontWeight = FontWeight.Bold) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Zpět") } },
        containerColor = P.surface,
        titleContentColor = P.ink,
        textContentColor = P.inkMuted,
        shape = RoundedCornerShape(22.dp),
    )
}

@Composable
fun TeachingRow(item: CampTeaching, onClick: () -> Unit) {
    Card(Modifier.clip(RoundedCornerShape(18.dp)).clickable(onClick = onClick), padding = 14) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(item.title, color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                Muted("${campRange(item.from, item.to)} · koho a kdy učím", 13)
            }
            Spacer(Modifier.width(8.dp))
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = P.inkSoft)
        }
    }
}
