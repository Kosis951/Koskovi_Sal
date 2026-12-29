package cz.tkkoskovi.sal

import androidx.compose.ui.text.input.KeyboardType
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
    var addingGuest by remember { mutableStateOf(false) }
    // A free slot tapped in the week calendar (the lesson is written there).
    var guestSlot by remember { mutableStateOf<LessonBlock?>(null) }
    // A lesson tapped in the week calendar: confirm, decline or cancel it.
    var blockAction by remember { mutableStateOf<LessonBlock?>(null) }
    // Requests the trainer unticked "move it" for: confirmed at their time.
    var keepTimes by remember { mutableStateOf(setOf<String>()) }
    var trainerView by remember { mutableStateOf(prefs.getString("lessons.trainerView", null) ?: "calendar") }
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

    fun change(lesson: TrainerLesson, action: String, keepTime: Boolean = false) {
        val trainer = calendar?.trainer ?: return
        scope.launch {
            runCatching {
                Api.send<MessageResponse>(
                    "PATCH",
                    "/api/lessons/${Api.segment(trainer)}/${Api.segment(lesson.id)}",
                    mapOf("action" to action, "keepTime" to keepTime),
                )
            }
                .onSuccess { notice = it.message; error = null }
                .onFailure { error = it.message }
            loadCalendar()
        }
    }

    LaunchedEffect(session.isSignedIn, Tour.isActive) { loadTrainers() }

    // Whose lessons an announcement asks for; it waits until the trainers load.
    LaunchedEffect(AppNavigation.trainer, trainers) {
        val wanted = AppNavigation.trainer ?: return@LaunchedEffect
        if (trainers.isEmpty()) return@LaunchedEffect
        if (trainers.any { it.trainer == wanted }) {
            selected = wanted
            prefs.edit().putString("lessons.trainer", wanted).apply()
            loadCalendar()
        }
        AppNavigation.trainer = null
    }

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

        if (data.canManage) {
            item {
                PrimaryButton("Zapsat lekci", icon = Icons.Rounded.Add) {
                    guestSlot = null
                    addingGuest = true
                }
            }
        }

        if (data.canManage && data.requests.isNotEmpty()) {
            item { SectionTitle("Žádosti o lekci (${data.requests.size})", Icons.Rounded.Inbox) }
            data.requests.forEach { lesson ->
                item(key = "request-${lesson.id}") {
                    LessonCard(lesson, showRequester = true) {
                        lesson.shiftTo?.let { shift ->
                            ToggleRow(
                                "Posunout na ${shift.start}–${shift.end}, pokud se dřívější čas nezaplní",
                                lesson.id !in keepTimes,
                                "Když vypneš, lekce zůstane v tomhle čase a tanečník to uvidí.",
                            ) { move -> keepTimes = if (move) keepTimes - lesson.id else keepTimes + lesson.id }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                            SecondaryButton("Odmítnout", Modifier.weight(1f)) { change(lesson, "decline") }
                            PrimaryButton("Potvrdit", Modifier.weight(1f)) {
                                change(lesson, "confirm", keepTime = lesson.shiftTo != null && lesson.id in keepTimes)
                            }
                        }
                    }
                }
            }
        }

        if (data.canManage) {
            item { SectionTitle(if (trainerView == "calendar") "Kalendář lekcí" else "Potvrzené lekce", Icons.Rounded.CalendarMonth) }
            item {
                ChoicePills(listOf("calendar" to "Kalendář", "list" to "Seznam"), trainerView) {
                    trainerView = it
                    prefs.edit().putString("lessons.trainerView", it).apply()
                }
            }
        }

        if (data.canManage && trainerView == "calendar") {
            item(key = "week") {
                LessonsWeek(data.weekBlocks()) { block ->
                    if (block.state == "free") {
                        guestSlot = block
                        addingGuest = true
                    } else {
                        blockAction = block
                    }
                }
            }
            item { FieldNote("Ťukni na volný čas a zapíšeš do něj lekci, na lekci a potvrdíš ji nebo zrušíš.") }
        }

        if (data.canManage && trainerView == "list") {
            val upcoming = data.lessons.filter { it.status == "confirmed" && it.date >= Dates.todayKey() }
            if (upcoming.isEmpty()) {
                item { EmptyCard(Icons.Rounded.CalendarMonth, "Žádné potvrzené lekce", "Až někdo lekci objedná a ty ji potvrdíš, bude tady.") }
            } else {
                upcoming.forEach { lesson ->
                    item(key = "lesson-${lesson.id}") {
                        LessonCard(lesson, showRequester = true) { CancelLesson(lesson) { change(lesson, "cancel") } }
                    }
                }
            }
        }

        // When the trainer teaches; dancers then see the free slots.
        if (data.canManage) {
            item { SectionTitle("Časy výuky", Icons.Rounded.Schedule) }
            item { SecondaryButton("Přidat čas výuky", icon = Icons.Rounded.Add) { addingWindow = true } }
            if (data.windows.isEmpty()) {
                item {
                    EmptyCard(Icons.Rounded.Schedule, "Zatím žádné časy", "Přidej, kdy učíš – tanečníci pak uvidí volné lekce a objednají si je.")
                }
            }
            data.windows.forEach { window ->
                item(key = "window-${window.id}") { TrainerWindowCard(window) { deletingWindow = window } }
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
                LessonCard(lesson, showRequester = false) {
                    if (lesson.isAskingMove) {
                        Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            PrimaryButton("Potvrdit posun", Modifier.weight(1f)) { change(lesson, "accept-move") }
                            SecondaryButton("Nechci", Modifier.weight(1f)) { change(lesson, "decline-move") }
                        }
                    }
                    CancelLesson(lesson) { change(lesson, "cancel") }
                }
            }
        }

        val free = data.slots.filter { it.state == "free" && it.date >= Dates.todayKey() }.groupBy { it.date }
        item { SectionTitle("Volné termíny", Icons.Rounded.Schedule) }
        if (free.isEmpty()) {
            item { EmptyCard(Icons.Rounded.HourglassEmpty, "Teď nic volného", "Trenér zatím nemá volný termín. Zkus to později.") }
        }
        val firstDay = free.keys.minOrNull()
        free.toSortedMap().forEach { (date, slots) ->
            item(key = "free-$date") {
                Card(if (date == firstDay) Modifier.tourTarget(TourTarget.Lessons) else Modifier) {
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
                                            (if (slot.shiftTo != null) "❗" else "") + "${slot.start}–${slot.end}",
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
    if (addingGuest && trainerKey != null) {
        GuestLessonSheet(trainerKey, guestSlot, onDismiss = { addingGuest = false }) { message ->
            notice = message
            addingGuest = false
            scope.launch { loadCalendar() }
        }
    }
    blockAction?.let { block ->
        LessonBlockDialog(block, onDismiss = { blockAction = null }) { lesson, action ->
            if (action == "confirm-keep") change(lesson, "confirm", keepTime = true) else change(lesson, action)
        }
    }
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
        moveText(lesson, showRequester)?.let { text ->
            Text(
                "! $text",
                color = P.cleanup.ink,
                fontSize = 13.sp,
                lineHeight = 18.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 10.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(P.cleanup.background)
                    .padding(horizontal = 12.dp, vertical = 8.dp),
            )
        }
        if (lesson.status == "confirmed" || lesson.status == "pending") actions()
    }
}

// Lessons follow each other from the start of the trainer's time: one with
// free time before it moves there 24 hours ahead; the dancer confirms it
// within an hour.
private fun moveText(lesson: TrainerLesson, isTrainer: Boolean): String? {
    if (lesson.moveState == "kept") {
        return if (isTrainer) "Potvrzeno bez posunu." else "Trenér ti potvrdil tenhle čas, lekce se posouvat nebude."
    }
    lesson.shiftTo?.takeIf { !isTrainer }?.let {
        return "Vaše lekce bude posunuta na ${it.start}–${it.end}, pokud se dřívější časy nezaplní (rozhodne se 24 h předem)."
    }
    lesson.shiftTo?.takeIf { isTrainer }?.let {
        return "Před lekcí je volno – 24 h předem se posune na ${it.start}–${it.end}, pokud se dřívější časy nezaplní."
    }
    val from = lesson.movedFrom ?: return null
    return when {
        lesson.moveState == "declined" -> null
        lesson.isAskingMove ->
            if (isTrainer) "Posunuto z $from, čeká na potvrzení."
            else "Lekce se posunula z $from. Potvrď to do hodiny, jinak se domluv přímo s trenérem."
        lesson.moveState == "confirmed" -> "Posunuto z $from."
        else ->
            if (isTrainer) "Posunuto z $from, nepotvrzeno – domluvte se."
            else "Lekce se posunula z $from a nestihl/a jsi to potvrdit. Domluv se přímo s trenérem."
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
        slot.shiftTo?.let { shift ->
            WarningBanner(
                "Před tímto časem je ještě volno. Lekce se obsazují od začátku, takže pokud se dřívější čas nezaplní, " +
                    "posune se tvoje lekce 24 h předem na ${shift.start}–${shift.end} a dostaneš hodinu na potvrzení.",
            )
        }
        Card {
            Field("Partner/ka (prázdné = sólo)", partner, { partner = it }, placeholder = "jméno")
            Field("Poznámka pro trenéra", note, { note = it }, placeholder = "na čem chcete pracovat", singleLine = false, minLines = 2)
        }
        FieldNote("Lekce platí, až ji trenér potvrdí.")
        error?.let { ErrorBanner(it) }
    }
}

// The trainer writes a lesson in for somebody without an account (as on the
// web: any free time, confirmed right away).
@Composable
private fun GuestLessonSheet(trainer: String, slot: LessonBlock?, onDismiss: () -> Unit, onDone: (String) -> Unit) {
    val scope = rememberCoroutineScope()
    var guest by remember { mutableStateOf("") }
    var partner by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    // A free slot picked in the week calendar fills in the day and time.
    var day by remember { mutableStateOf(slot?.date ?: Dates.todayKey()) }
    var start by remember { mutableStateOf(slot?.start ?: "17:00") }
    var end by remember { mutableStateOf(slot?.end ?: "17:45") }
    var working by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    BrandSheet(
        title = "Zapsat lekci",
        subtitle = "Pro hosta bez účtu",
        onDismiss = onDismiss,
        primaryTitle = "Zapsat lekci",
        primaryEnabled = guest.isNotBlank(),
        working = working,
        onPrimary = {
            if (Dates.minutes(start) >= Dates.minutes(end)) {
                error = "Konec musí být později než začátek."
            } else {
                working = true
                scope.launch {
                    runCatching {
                        Api.send<MessageResponse>(
                            "POST",
                            "/api/lessons/${Api.segment(trainer)}",
                            mapOf(
                                "date" to day,
                                "end" to end,
                                "guest" to guest.trim(),
                                "note" to note.trim(),
                                "partner" to partner.trim(),
                                "phone" to phone.trim(),
                                "start" to start,
                            ),
                        )
                    }
                        .onSuccess { onDone(it.message ?: "Lekce je zapsaná.") }
                        .onFailure { error = it.message }
                    working = false
                }
            }
        },
    ) {
        Card {
            Field("Jméno", guest, { guest = it }, placeholder = "kdo přijde")
            Field("Partner/ka (nepovinné)", partner, { partner = it }, placeholder = "jméno")
            Field("Telefon (nepovinné)", phone, { phone = it }, placeholder = "pro WhatsApp", keyboard = KeyboardType.Phone)
        }
        Card {
            DateField("Den", day) { day = it }
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                TimePicker("Od", start, Modifier.weight(1f)) {
                    start = it
                    if (Dates.minutes(end) <= Dates.minutes(it)) {
                        end = Dates.time(minOf(Dates.minutes(it) + 45, 24 * 60 - 15))
                    }
                }
                TimePicker("Do", end, Modifier.weight(1f)) { end = it }
            }
            Field("Poznámka", note, { note = it }, placeholder = "nepovinné", singleLine = false, minLines = 2)
        }
        error?.let { ErrorBanner(it) }
    }
}
