package cz.tkkoskovi.sal

import android.content.Context
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import java.text.Normalizer

// A camp whose timetable is out, for everybody.
@Serializable
data class CampTimetableLink(val id: String, val title: String = "", val from: String = "", val to: String = "")

// The timetable (/api/soustredeni/<id>/program). Before the camp starts, the web
// sends the names only in the person's own lessons.
@Serializable
data class CampTimetable(
    val camp: Info = Info(),
    val days: List<Day> = emptyList(),
    // The names of the others are not there yet, so there is nobody to look
    // for; the note says why.
    val isMasked: Boolean = false,
    val note: String = "",
) {
    @Serializable
    data class Info(val title: String = "", val from: String = "", val to: String = "")

    @Serializable
    data class Day(val dateKey: String, val rows: List<Row> = emptyList())

    // Without a trainer it is for everybody.
    @Serializable
    data class Row(
        val kind: String = "",
        val start: String = "",
        val end: String = "",
        val text: String = "",
        val trainer: String = "",
        // A lesson of the person who looks at it.
        val isMine: Boolean = false,
    )

    val own: List<Day> get() = days.map { it.copy(rows = it.rows.filter(Row::isMine)) }.filter { it.rows.isNotEmpty() }

    // The lessons of a dancer or a trainer. A couple is there by the surnames,
    // so "Jan Novák" looks for the surname when there is no such full name (as
    // camp-timetable.ts on the web).
    fun search(query: String): List<Day> {
        fun fold(value: String) =
            Normalizer.normalize(value, Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "").lowercase(Dates.czech)

        val words = fold(query).split(Regex("\\s+")).filter { it.isNotEmpty() }
        if (words.isEmpty()) return days
        for (wanted in listOf(words, words.takeLast(1), words.take(1))) {
            val found = days.map { day ->
                day.copy(rows = day.rows.filter { row ->
                    val text = fold("${row.text} ${row.trainer}")
                    row.kind == "lesson" && wanted.all { it in text }
                })
            }.filter { it.rows.isNotEmpty() }
            if (found.isNotEmpty()) return found
        }
        return emptyList()
    }
}

@Composable
fun CampTimetableRow(item: CampTimetableLink, onClick: () -> Unit) {
    Card(Modifier.clip(RoundedCornerShape(18.dp)).clickable(onClick = onClick), padding = 14) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(item.title, color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                Muted("${campRange(item.from, item.to)} · najdi svoje lekce", 13)
            }
            Spacer(Modifier.width(8.dp))
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = P.inkSoft)
        }
    }
}

@Composable
fun CampTimetableScreen(item: CampTimetableLink, onBack: () -> Unit) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    // Kept, so the person does not type their name again.
    val prefs = remember { context.getSharedPreferences("camps", Context.MODE_PRIVATE) }
    var query by remember { mutableStateOf(prefs.getString("timetableQuery", "").orEmpty()) }
    var timetable by remember(item.id) { mutableStateOf<CampTimetable?>(null) }
    var error by remember(item.id) { mutableStateOf<String?>(null) }
    var choice by remember(item.id) { mutableStateOf<String?>(null) }

    suspend fun load() {
        try {
            timetable = Api.get<CampTimetable>("/api/soustredeni/${Api.segment(item.id)}/program?prihlasky=${Camps.tokens().joinToString(",")}")
            error = null
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (problem: Exception) {
            error = problem.message
        }
    }

    // On opening, and the changes made while the app was away.
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { scope.launch { load() } }
    BackHandler(onBack = onBack)

    val masked = timetable?.isMasked == true
    val searching = !masked && query.isNotBlank()
    val found = remember(timetable, query) { timetable?.search(if (searching) query else "").orEmpty() }
    val own = timetable?.own.orEmpty()
    val today = Dates.todayKey()
    val now = Dates.nowTime()
    val keys = timetable?.days.orEmpty().map { it.dateKey }
    val shown = choice?.takeIf { it == "all" || it in keys } ?: keys.firstOrNull { it >= today } ?: "all"

    ScreenScaffold(
        header = {
            // Opened from a link before the camps are loaded: only the id is known.
            val title = item.title.ifEmpty { timetable?.camp?.title.orEmpty() }
            val from = item.from.ifEmpty { timetable?.camp?.from.orEmpty() }
            val to = item.to.ifEmpty { timetable?.camp?.to.orEmpty() }
            SubHeader("Rozpis soustředění", if (from.isEmpty()) title else "$title · ${campRange(from, to)}", onBack)
        },
        onRefresh = { load() },
    ) {
        error?.let { item { ErrorBanner(it) } }
        timetable?.note?.takeIf { it.isNotEmpty() }?.let { item(key = "note") { FieldNote(it) } }
        if (timetable != null && !masked) {
            item(key = "search") {
                Field("Najdi svoje jméno", query, {
                    query = it
                    prefs.edit().putString("timetableQuery", it).apply()
                }, placeholder = "Jméno nebo trenér", icon = Icons.Rounded.Search)
            }
        }
        if (timetable != null && searching) {
            item(key = "found") {
                val count = found.sumOf { it.rows.size }
                val word = if (count in 1..4) "lekce" else "lekcí"
                FieldNote(if (count > 0) "Nalezeno: $count $word" else "Nikoho takového v rozpisu není. Zkus jen příjmení.")
            }
        }
        if (!searching && own.isNotEmpty()) {
            item(key = "own") { Text("Tvoje lekce", color = P.ink, fontSize = 20.sp, fontWeight = FontWeight.Bold) }
            own.forEach { day -> item(key = "own-${day.dateKey}") { DayCard(day, today, now) } }
        }
        if (!searching && keys.size > 1) {
            item(key = "days") {
                Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    keys.forEach { key -> DayChip(if (key == today) "Dnes" else Dates.shortDay(key), key == shown) { choice = key } }
                    DayChip("Všechny dny", shown == "all") { choice = "all" }
                }
            }
        }
        found.filter { searching || shown == "all" || it.dateKey == shown }.forEach { day ->
            item(key = "day-${day.dateKey}") { DayCard(day, today, now) }
        }
    }
}

@Composable
private fun DayCard(day: CampTimetable.Day, today: String, now: String) {
    Card {
        Text(dayTitleCapital(day.dateKey), color = P.ink, fontSize = 20.sp, fontWeight = FontWeight.Bold)
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            day.rows.forEach { row ->
                val kind = when (row.kind) {
                    "break" -> RowKind.Pause
                    "group" -> RowKind.Group
                    else -> RowKind.Lesson
                }
                ScheduleRowView(
                    ScheduleRow(kind, row.start, row.end, if (row.trainer.isEmpty()) row.text else "${row.text}\n${row.trainer}"),
                    past = day.dateKey < today || (day.dateKey == today && row.end <= now),
                    current = day.dateKey == today && row.start <= now && now < row.end,
                    mine = row.isMine,
                ) {}
            }
        }
    }
}
