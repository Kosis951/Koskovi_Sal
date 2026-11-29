package cz.tkkoskovi.sal

import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.Box
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.PersonOff
import androidx.compose.material.icons.rounded.Inbox
import androidx.compose.material.icons.rounded.HourglassEmpty
import androidx.compose.material.icons.rounded.EmojiPeople
import androidx.compose.material.icons.rounded.EventAvailable
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.Add
import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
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
import kotlinx.coroutines.launch

@Composable
fun LessonsScreen(session: SessionModel, onSignIn: () -> Unit) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences("app", Context.MODE_PRIVATE) }
    var trainers by remember { mutableStateOf<List<TrainerInfo>>(emptyList()) }
    var selected by remember { mutableStateOf<String?>(null) }
    var calendar by remember { mutableStateOf<TrainerCalendar?>(null) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var notice by remember { mutableStateOf<String?>(null) }
    var requesting by remember { mutableStateOf<LessonSlot?>(null) }
    var addingWindow by remember { mutableStateOf(false) }
    var deletingWindow by remember { mutableStateOf<TrainerWindow?>(null) }

    suspend fun loadCalendar() {
        val trainer = selected ?: return
        runCatching { Api.get<TrainerCalendar>("/api/lessons/${Api.segment(trainer)}") }
            .onSuccess { calendar = it; error = null }
            .onFailure { error = it.message }
    }

    suspend fun loadTrainers() {
        if (!session.isSignedIn) {
            trainers = emptyList()
            calendar = null
            return
        }
        loading = true
        runCatching { Api.get<TrainersResponse>("/api/lessons").trainers }
            .onSuccess { list ->
                trainers = list
                val last = prefs.getString("lessons.trainer", null)
                selected = list.firstOrNull { it.trainer == last }?.trainer ?: list.firstOrNull()?.trainer
                error = null
                loadCalendar()
            }
            .onFailure { error = it.message }
        loading = false
    }

    fun change(lesson: TrainerLesson, action: String) {
        val trainer = calendar?.trainer ?: return
        scope.launch {
            runCatching {
                Api.send<MessageResponse>(
                    "PATCH",
                    "/api/lessons/${Api.segment(trainer)}/${Api.segment(lesson.id)}",
                    mapOf("action" to action),
                )
            }
                .onSuccess { notice = it.message; error = null }
                .onFailure { error = it.message }
            loadCalendar()
        }
    }

    LaunchedEffect(session.isSignedIn) { loadTrainers() }

    ScreenScaffold(header = {
        BrandHeader("Lekce", calendar?.trainerName?.takeIf { it.isNotBlank() })
        LessonsSwitcher(session)
    }, onRefresh = { if (trainers.isEmpty()) loadTrainers() else loadCalendar() }) {
        if (!session.isSignedIn) {
            item {
                SignInPrompt(
                    Icons.Rounded.EmojiPeople,
                    "Lekce u trenérů",
                    "Přihlas se a uvidíš volné termíny svého trenéra, objednáš lekci a budeš mít přehled o svých lekcích.",
                    onSignIn,
                )
            }
            return@ScreenScaffold
        }

        error?.let { item { ErrorBanner(it) } }
        notice?.let { item { NoticeBanner(it) } }

        if (trainers.size > 1) {
            item {
                ChoicePills(trainers.map { it.trainer to it.name }, selected.orEmpty()) { trainer ->
                    selected = trainer
                    prefs.edit().putString("lessons.trainer", trainer).apply()
                    scope.launch { loadCalendar() }
                }
            }
        }

        if (!loading && trainers.isEmpty() && error == null) {
            item { EmptyCard(Icons.Rounded.PersonOff, "Žádný trenér", "Zatím tu žádný trenér nemá kalendář lekcí.") }
        }

        val data = calendar ?: return@ScreenScaffold

        if (data.canManage && data.requests.isNotEmpty()) {
            item { SectionTitle("Žádosti o lekci (${data.requests.size})", Icons.Rounded.Inbox) }
            data.requests.forEach { lesson ->
                item(key = "request-${lesson.id}") {
                    LessonCard(lesson, showRequester = true) {
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                            SecondaryButton("Odmítnout", Modifier.weight(1f)) { change(lesson, "decline") }
                            PrimaryButton("Potvrdit", Modifier.weight(1f)) { change(lesson, "confirm") }
                        }
                    }
                }
            }
        }

        // When the trainer teaches; dancers then see the free slots.
        if (data.canManage) {
            item { SectionTitle("Časy výuky", Icons.Rounded.Schedule) }
            item { PrimaryButton("Přidat čas výuky", icon = Icons.Rounded.Add) { addingWindow = true } }
            if (data.windows.isEmpty()) {
                item {
                    EmptyCard(Icons.Rounded.Schedule, "Zatím žádné časy", "Přidej, kdy učíš – tanečníci pak uvidí volné lekce a objednají si je.")
                }
            }
            data.windows.forEach { window ->
                item(key = "window-${window.id}") { TrainerWindowCard(window) { deletingWindow = window } }
            }
        }

        if (data.canManage) {
            val upcoming = data.lessons.filter { it.status == "confirmed" && it.date >= Dates.todayKey() }
            if (upcoming.isNotEmpty()) {
                item { SectionTitle("Potvrzené lekce", Icons.Rounded.CalendarMonth) }
                upcoming.forEach { lesson ->
                    item(key = "lesson-${lesson.id}") {
                        LessonCard(lesson, showRequester = true) { CancelLesson(lesson) { change(lesson, "cancel") } }
                    }
                }
            }
        }

        // The trainer does not sign up in their own calendar; an administrator
        // managing someone else's may, like a dancer.
        if (data.canManage && data.isOwnCalendar != false) return@ScreenScaffold

        val mine = data.mine.filter { it.date >= Dates.todayKey() && (it.status == "confirmed" || it.status == "pending") }
        item { SectionTitle("Moje lekce", Icons.Rounded.EventAvailable) }
        if (mine.isEmpty()) {
            item { EmptyCard(Icons.Rounded.EventAvailable, "Zatím žádná lekce", "Vyber si volný termín níže.") }
        }
        mine.forEach { lesson ->
            item(key = "mine-${lesson.id}") {
                LessonCard(lesson, showRequester = false) { CancelLesson(lesson) { change(lesson, "cancel") } }
            }
        }

        val free = data.slots.filter { it.state == "free" && it.date >= Dates.todayKey() }.groupBy { it.date }
        item { SectionTitle("Volné termíny", Icons.Rounded.Schedule) }
        if (free.isEmpty()) {
            item { EmptyCard(Icons.Rounded.HourglassEmpty, "Teď nic volného", "Trenér zatím nemá volný termín. Zkus to později.") }
        }
        free.toSortedMap().forEach { (date, slots) ->
            item(key = "free-$date") {
                Card {
                    Text(dayTitleCapital(date), color = P.ink, fontWeight = FontWeight.SemiBold, fontSize = 17.sp)
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        slots.sortedBy { it.start }.chunked(3).forEach { row ->
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                row.forEach { slot ->
                                    Box(
                                        Modifier
                                            .weight(1f)
                                            .heightIn(min = 40.dp)
                                            .clip(RoundedCornerShape(12.dp))
                                            .background(P.free.background)
                                            .border(1.dp, P.free.line, RoundedCornerShape(12.dp))
                                            .clickable { requesting = slot },
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(
                                            "${slot.start}–${slot.end}",
                                            color = P.free.ink,
                                            fontSize = 15.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            maxLines = 1,
                                        )
                                    }
                                }
                                repeat(3 - row.size) { Spacer(Modifier.weight(1f)) }
                            }
                        }
                    }
                }
            }
        }
    }

    val trainerKey = calendar?.trainer
    if (addingWindow && trainerKey != null) {
        TrainerWindowSheet(trainerKey, onDismiss = { addingWindow = false }) { message ->
            notice = message
            addingWindow = false
            scope.launch { loadCalendar() }
        }
    }
    deletingWindow?.let { window ->
        ConfirmDialog(
            title = "Smazat čas výuky?",
            text = "${windowTitle(window)} ${window.start}–${window.end}. Objednané a potvrzené lekce zůstanou.",
            confirm = "Smazat",
            onDismiss = { deletingWindow = null },
        ) {
            scope.launch {
                runCatching {
                    Api.send<MessageResponse>("DELETE", "/api/lessons/${Api.segment(trainerKey.orEmpty())}/windows", mapOf("id" to window.id))
                }
                    .onSuccess { notice = it.message }
                    .onFailure { error = it.message }
                deletingWindow = null
                loadCalendar()
            }
        }
    }

    val slot = requesting
    val data = calendar
    if (slot != null && data != null) {
        LessonRequestSheet(slot, data, onDismiss = { requesting = null }) { message ->
            notice = message
            requesting = null
            scope.launch { loadCalendar() }
        }
    }
}

@Composable
private fun LessonCard(lesson: TrainerLesson, showRequester: Boolean, actions: @Composable () -> Unit) {
    val style = when (lesson.status) {
        "confirmed" -> P.training
        "pending" -> P.cleanup
        else -> P.closed
    }
    Card {
        Row {
            DayBox(lesson.date)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text("${lesson.start}–${lesson.end}", color = P.ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
                val partner = lesson.partner?.takeIf { it.isNotBlank() }
                if (showRequester) {
                    Text(
                        lesson.guest?.takeIf { it.isNotBlank() } ?: lesson.requester,
                        color = P.ink,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                } else if (partner != null) {
                    Muted("s partnerem/kou $partner", 15)
                }
                lesson.phone?.takeIf { showRequester && it.isNotBlank() }?.let { Muted("Tel. $it", 13) }
                lesson.note?.takeIf { it.isNotBlank() }?.let { Muted(it, 13) }
            }
            Spacer(Modifier.width(4.dp))
            Badge(lesson.statusLabel, style)
        }
        if (lesson.status == "confirmed" || lesson.status == "pending") actions()
    }
}

// Asks before the lesson is cancelled.
@Composable
private fun CancelLesson(lesson: TrainerLesson, onCancel: () -> Unit) {
    var confirming by remember { mutableStateOf(false) }
    DangerButton("Zrušit lekci") { confirming = true }
    if (confirming) {
        ConfirmDialog(
            title = "Zrušit lekci ${Dates.dayTitle(lesson.date)} ${lesson.start}?",
            confirm = "Zrušit lekci",
            onDismiss = { confirming = false },
            onConfirm = onCancel,
        )
    }
}

@Composable
private fun LessonRequestSheet(slot: LessonSlot, calendar: TrainerCalendar, onDismiss: () -> Unit, onDone: (String) -> Unit) {
    val scope = rememberCoroutineScope()
    var partner by remember { mutableStateOf(calendar.viewerPartner.orEmpty()) }
    var note by remember { mutableStateOf("") }
    var working by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    BrandSheet(
        title = "Objednat lekci",
        subtitle = calendar.trainerName,
        onDismiss = onDismiss,
        primaryTitle = "Objednat lekci",
        working = working,
        onPrimary = {
            working = true
            scope.launch {
                runCatching {
                    Api.send<MessageResponse>(
                        "POST",
                        "/api/lessons/${Api.segment(calendar.trainer)}",
                        mapOf(
                            "date" to slot.date,
                            "end" to slot.end,
                            "note" to note.trim(),
                            "partner" to partner.trim(),
                            "start" to slot.start,
                        ),
                    )
                }
                    .onSuccess { onDone(it.message ?: "Žádost je odeslaná.") }
                    .onFailure { error = it.message }
                working = false
            }
        },
    ) {
        HeroCard(P.free, "Volný termín", "${slot.start}–${slot.end}", dayTitleCapital(slot.date))
        Card {
            Field("Partner/ka (prázdné = sólo)", partner, { partner = it }, placeholder = "jméno")
            Field("Poznámka pro trenéra", note, { note = it }, placeholder = "na čem chcete pracovat", singleLine = false, minLines = 2)
        }
        FieldNote("Lekce platí, až ji trenér potvrdí.")
        error?.let { ErrorBanner(it) }
    }
}
