package cz.tkkoskovi.sal

import android.annotation.SuppressLint
import android.content.Context
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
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
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import org.json.JSONObject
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
    // The days as they are in the PDF, a page for TimetableSheet; an older web
    // does not have it.
    val list: String? = null,
    // The names of the others are not there yet, so there is nobody to look
    // for; the page in `list` says why.
    val isMasked: Boolean = false,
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
            timetable = Api.get<CampTimetable>("/api/soustredeni/${Api.segment(item.id)}/program?list=html&prihlasky=${Camps.tokens().joinToString(",")}")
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
        val list = timetable?.list
        // The sheet shows the chosen day; the found lessons are listed too.
        found.filter { searching || (list == null && (shown == "all" || it.dateKey == shown)) }.forEach { day ->
            item(key = "day-${day.dateKey}") { DayCard(day, today, now) }
        }
        if (list != null) {
            item(key = "sheet") { TimetableSheet(list, shown, if (searching) query else "") }
            item(key = "sheet-note") { FieldNote("Rozpis posuneš do stran a dvěma prsty přiblížíš.") }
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
                    mine = false,
                ) {}
            }
        }
    }
}

// The timetable as it is in the PDF (camp-sheet-page.ts on the web): shows the
// chosen day ("all": every one) and makes the lessons found stand out.
@SuppressLint("SetJavaScriptEnabled", "ClickableViewAccessibility")
@Composable
private fun TimetableSheet(html: String, day: String, query: String) {
    val state = remember { SheetState() }

    AndroidView(
        modifier = Modifier.fillMaxWidth().height(560.dp).clip(RoundedCornerShape(12.dp)),
        factory = { context ->
            WebView(context).apply {
                settings.javaScriptEnabled = true
                settings.useWideViewPort = true
                settings.builtInZoomControls = true
                settings.displayZoomControls = false
                setBackgroundColor(android.graphics.Color.WHITE)
                webViewClient = object : WebViewClient() {
                    override fun onPageFinished(view: WebView, url: String?) {
                        state.isReady = true
                        view.evaluateJavascript(state.script, null)
                    }

                    override fun onScaleChanged(view: WebView, oldScale: Float, newScale: Float) {
                        if (state.firstScale == 0f) state.firstScale = oldScale
                        state.isZoomed = newScale > state.firstScale * 1.05f
                    }
                }
                // Two fingers, and moving around the enlarged sheet, belong to
                // it and not to the scrolling screen.
                setOnTouchListener { view, event ->
                    if (event.pointerCount > 1 || state.isZoomed) view.parent?.requestDisallowInterceptTouchEvent(true)
                    false
                }
            }
        },
        update = { view ->
            val script = "showTimetable(${JSONObject.quote(day)}, ${JSONObject.quote(query)})"
            val isSame = state.script == script
            state.script = script
            if (state.html != html) {
                state.html = html
                state.isReady = false
                view.loadDataWithBaseURL(null, html, "text/html", "utf-8", null)
            } else if (state.isReady && !isSame) {
                view.evaluateJavascript(script, null)
            }
        },
        onRelease = { it.destroy() },
    )
}

private class SheetState {
    var html = ""
    var script = ""
    var isReady = false
    var firstScale = 0f
    var isZoomed = false
}
