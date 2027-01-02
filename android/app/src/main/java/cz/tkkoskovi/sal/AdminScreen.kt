package cz.tkkoskovi.sal

import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.material.icons.rounded.Email

import androidx.compose.material.icons.rounded.Campaign
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.material.icons.rounded.Search
import androidx.activity.compose.BackHandler
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.material3.TextButton
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CreditCard
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.BeachAccess
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.EventAvailable
import androidx.compose.material.icons.rounded.Print
import androidx.compose.ui.platform.LocalContext
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.EditNote
import androidx.compose.material.icons.rounded.EventNote
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Inbox
import androidx.compose.material.icons.rounded.Lightbulb
import androidx.compose.material.icons.rounded.MailOutline
import androidx.compose.material.icons.rounded.ManageAccounts
import androidx.compose.material.icons.rounded.PersonAdd
import androidx.compose.material.icons.rounded.Repeat
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch

// Hall administration in the app (as Správa on the web and in the iPhone
// app): for the hall's managers; users only for the main administrator.
enum class AdminPage(val title: String) {
    Bookings("Akce"),
    Trainings("Pravidelné tréninky"),
    Holidays("Prázdniny"),
    Schedule("Rozpis"),
    Requests("Žádosti z rozpisu"),
    Camps("Soustředění"),
    Users("Uživatelé"),
    History("Historie změn"),
    Feedback("Problémy a nápady"),
    Mails("Maily"),
}

@Composable
fun AdminScreen(session: SessionModel) {
    var page by rememberSaveable { mutableStateOf<AdminPage?>(null) }
    val back = { page = null }

    BackHandler(enabled = page != null) { page = null }

    when (page) {
        null -> AdminHome(session) { page = it }
        AdminPage.Bookings -> AdminBookings(session, back)
        AdminPage.Trainings -> AdminTrainings(back)
        AdminPage.Holidays -> AdminHolidays(back)
        AdminPage.Schedule -> AdminSchedule(session, back)
        AdminPage.Requests -> AdminRequests(back)
        AdminPage.Camps -> AdminCamps(back)
        AdminPage.Users -> AdminUsers(back)
        AdminPage.History -> AdminHistory(back)
        AdminPage.Feedback -> AdminFeedback(back)
        AdminPage.Mails -> AdminMails(back)
    }
}

@Composable
private fun AdminHome(session: SessionModel, open: (AdminPage) -> Unit) {
    ScreenScaffold(header = { BrandHeader("Správa", session.role?.label) }) {
        if (session.canManageHall) {
            item { SectionTitle("Sál", Icons.Rounded.CalendarMonth) }
            item {
                Card(padding = 6) { Column {
                    AdminLink(Icons.Rounded.CalendarMonth, "Akce", "Nadcházející akce v sále") { open(AdminPage.Bookings) }
                    AdminDivider()
                    AdminLink(Icons.Rounded.Repeat, "Pravidelné tréninky", "Přidat, upravit, pozastavit") { open(AdminPage.Trainings) }
                    AdminDivider()
                    AdminLink(Icons.Rounded.BeachAccess, "Prázdniny", "Období bez tréninků") { open(AdminPage.Holidays) }
                } }
            }
        }
        if (session.canEditSchedule) {
            item { SectionTitle("Externí trenér", Icons.Rounded.EditNote) }
            item {
                Card(padding = 6) { Column {
                    AdminLink(Icons.Rounded.EditNote, "Rozpis", "Text rozpisu a zveřejnění") { open(AdminPage.Schedule) }
                    AdminDivider()
                    AdminLink(Icons.Rounded.Inbox, "Žádosti o zrušení a přesun", "Z veřejného rozpisu") { open(AdminPage.Requests) }
                } }
            }
        }
        if (session.canManageCamps) {
            item { SectionTitle("Soustředění", Icons.Rounded.EventNote) }
            item {
                Card(padding = 6) {
                    AdminLink(Icons.Rounded.EventNote, "Soustředění", "Dny, ceny, přihlášky a platby") { open(AdminPage.Camps) }
                }
            }
        }
        if (session.canManageUsers || session.canSeeStats) {
            item { SectionTitle("Lidé a historie", Icons.Rounded.ManageAccounts) }
            item {
                Card(padding = 6) { Column {
                    if (session.canManageUsers) {
                        AdminLink(Icons.Rounded.ManageAccounts, "Uživatelé", "Práva, žádosti trenérů, hesla") { open(AdminPage.Users) }
                        AdminDivider()
                        AdminLink(Icons.Rounded.Lightbulb, "Problémy a nápady", "Hlášení s prioritou a chatem") { open(AdminPage.Feedback) }
                        AdminDivider()
                        AdminLink(Icons.Rounded.MailOutline, "Maily", "Co se odeslalo a co ne") { open(AdminPage.Mails) }
                    }
                    if (session.canManageUsers && session.canSeeStats) AdminDivider()
                    if (session.canSeeStats) {
                        AdminLink(Icons.Rounded.History, "Historie změn", "Kdo co změnil, vrácení změny") { open(AdminPage.History) }
                    }
                } }
            }
        }
    }
}

@Composable
private fun AdminDivider() {
    HorizontalDivider(color = P.line, modifier = Modifier.padding(start = 58.dp))
}

@Composable
private fun AdminLink(icon: ImageVector, title: String, detail: String, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier.size(36.dp).clip(RoundedCornerShape(10.dp)).background(Brush.linearGradient(P.gradient)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(icon, contentDescription = null, tint = Color.White, modifier = Modifier.size(20.dp))
        }
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            Text(title, color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
            Text(detail, color = P.inkMuted, fontSize = 12.sp)
        }
        Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = P.inkSoft)
    }
}

// --- Upcoming one-off bookings ---

@Composable
private fun AdminBookings(session: SessionModel, onBack: () -> Unit) {
    val hall = remember { HallModel() }
    var detail by remember { mutableStateOf<Booking?>(null) }
    var adding by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf<String?>(null) }
    val today = Dates.todayKey()
    val upcoming = hall.bookings
        .filter { !it.isTraining && it.date >= today }
        .sortedWith(compareBy({ it.date }, { it.start }))

    LaunchedEffect(Unit) { hall.load() }

    ScreenScaffold(
        header = {
            SubHeader(AdminPage.Bookings.title, "Správa", onBack) {
                HeaderButton(Icons.Rounded.Add, "Přidat akci") { adding = true }
            }
        },
        onRefresh = { hall.load() },
    ) {
        notice?.let { item { NoticeBanner(it) } }
        item { ListState(hall.isLoading, hall.error, upcoming.isEmpty(), "Žádné nadcházející akce.") }
        upcoming.forEach { booking ->
            item(key = booking.id) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    DayBox(booking.date)
                    Spacer(Modifier.width(12.dp))
                    Box(Modifier.weight(1f)) {
                        DayItemRow(DayItem.Reserved(booking)) { detail = booking }
                    }
                }
            }
        }
    }

    detail?.let { booking ->
        BookingDetailSheet(booking, hall, session, onDismiss = { detail = null }, onSignIn = {}) { message ->
            notice = message
            detail = null
        }
    }

    if (adding) {
        AddBookingSheet(hall, today, onDismiss = { adding = false }) {
            notice = "Akce je v kalendáři."
            adding = false
        }
    }
}

// --- Regular trainings ---

@Composable
private fun AdminTrainings(onBack: () -> Unit) {
    var trainings by remember { mutableStateOf<List<RecurringTraining>>(emptyList()) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var notice by remember { mutableStateOf<String?>(null) }
    var editing by remember { mutableStateOf<RecurringTraining?>(null) }
    var adding by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    suspend fun load() {
        loading = true
        runCatching { Api.get<TrainingsResponse>("/api/recurring-trainings").trainings }
            .onSuccess {
                trainings = it
                error = null
            }
            .onFailure { error = it.message }
        loading = false
    }

    LaunchedEffect(Unit) { load() }

    ScreenScaffold(
        header = {
            SubHeader(AdminPage.Trainings.title, "Správa", onBack) {
                HeaderButton(Icons.Rounded.Add, "Přidat trénink") { adding = true }
            }
        },
        onRefresh = { load() },
    ) {
        notice?.let { item { NoticeBanner(it) } }
        item { ListState(loading, error, trainings.isEmpty(), "Žádné pravidelné tréninky.") }
        (1..7).forEach { weekday ->
            val day = trainings.filter { it.weekday == weekday }.sortedBy { it.start }
            if (day.isNotEmpty()) {
                item(key = "day-$weekday") {
                    Card {
                        Text(weekdayNames[weekday], color = P.ink, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                        day.forEach { training -> TrainingRow(training) { editing = training } }
                    }
                }
            }
        }
    }

    val done: (String) -> Unit = { message ->
        notice = message
        editing = null
        adding = false
        scope.launch { load() }
    }

    editing?.let { training -> TrainingSheet(training, onDismiss = { editing = null }, onDone = done) }
    if (adding) TrainingSheet(null, onDismiss = { adding = false }, onDone = done)
}

@Composable
private fun TrainingRow(training: RecurringTraining, onClick: () -> Unit) {
    val style = P.training
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(style.background)
            .clickable(onClick = onClick)
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.width(54.dp)) {
            Text(training.start, color = style.ink, fontSize = 14.sp, fontWeight = FontWeight.Bold)
            Text(training.end, color = style.ink.copy(alpha = 0.75f), fontSize = 12.sp)
        }
        Column(Modifier.weight(1f)) {
            Text(
                training.alternateTitle?.takeIf { it.isNotBlank() }?.let { "${training.title} / $it" } ?: training.title,
                color = style.ink,
                fontSize = 15.sp,
                fontWeight = FontWeight.SemiBold,
            )
            training.trainer?.takeIf { it.isNotBlank() }?.let { Text(it, color = style.ink, fontSize = 12.sp) }
        }
        val status = training.status
        if (status != null && status.state != "active") {
            Badge(status.label, if (status.state == "paused") P.cleanup else P.closed)
        }
    }
}

@Composable
private fun TrainingSheet(training: RecurringTraining?, onDismiss: () -> Unit, onDone: (String) -> Unit) {
    val scope = rememberCoroutineScope()
    val today = Dates.todayKey()
    var title by remember { mutableStateOf(training?.title.orEmpty()) }
    var alternateTitle by remember { mutableStateOf(training?.alternateTitle.orEmpty()) }
    var trainer by remember { mutableStateOf(training?.trainer.orEmpty()) }
    var weekday by remember { mutableIntStateOf(training?.weekday ?: 1) }
    var start by remember { mutableStateOf(training?.start ?: "17:00") }
    var end by remember { mutableStateOf(training?.end ?: "18:00") }
    var hasPeriod by remember { mutableStateOf(training?.validFrom != null || training?.validUntil != null) }
    var validFrom by remember { mutableStateOf(training?.validFrom ?: today) }
    var validUntil by remember { mutableStateOf(training?.validUntil ?: today) }
    var isCourse by remember { mutableStateOf(training?.lessonCount != null) }
    var lessonCount by remember { mutableIntStateOf(training?.lessonCount ?: 10) }
    var isPaused by remember { mutableStateOf(training?.pausedFrom != null) }
    var pausedFrom by remember { mutableStateOf(training?.pausedFrom ?: today) }
    var pausedUntil by remember { mutableStateOf(training?.pausedUntil ?: today) }
    var working by remember { mutableStateOf(false) }
    var confirmingDelete by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    BrandSheet(
        title = if (training == null) "Nový trénink" else "Upravit trénink",
        subtitle = training?.title,
        onDismiss = onDismiss,
        primaryTitle = "Uložit",
        primaryEnabled = title.isNotBlank(),
        working = working,
        onPrimary = {
            working = true
            val payload = mutableMapOf<String, Any?>(
                "alternateTitle" to alternateTitle.trim(),
                "end" to end,
                "start" to start,
                "title" to title.trim(),
                "trainer" to trainer.trim(),
                "weekday" to weekday,
            )
            if (hasPeriod || isCourse) payload["validFrom"] = validFrom
            if (hasPeriod && !isCourse) payload["validUntil"] = validUntil
            if (isCourse) payload["lessonCount"] = lessonCount
            if (isPaused) {
                payload["pausedFrom"] = pausedFrom
                payload["pausedUntil"] = pausedUntil
            }
            training?.let { payload["key"] = it.key }
            scope.launch {
                runCatching { Api.send<MessageResponse>(if (training == null) "POST" else "PUT", "/api/recurring-trainings", payload) }
                    .onSuccess { onDone(if (training == null) "Trénink je přidaný." else "Trénink je uložený.") }
                    .onFailure { error = it.message }
                working = false
            }
        },
    ) {
        Card {
            Field("Název", title, { title = it }, placeholder = "např. Junioři")
            Field("Střídavý název (každý druhý týden)", alternateTitle, { alternateTitle = it }, placeholder = "nepovinné")
            Field("Trenér", trainer, { trainer = it }, placeholder = "nepovinné")
        }
        Card {
            Text("Den", color = P.inkMuted, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
            ChoicePills((1..7).map { it.toString() to weekdayNames[it].take(2) }, weekday.toString()) { weekday = it.toInt() }
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                TimePicker("Od", start, Modifier.weight(1f)) { start = it }
                TimePicker("Do", end, Modifier.weight(1f)) { end = it }
            }
        }
        Card {
            ToggleRow("Jen v určitém období", hasPeriod) { hasPeriod = it }
            if (hasPeriod || isCourse) DateField("Od", validFrom) { validFrom = it }
            if (hasPeriod && !isCourse) DateField("Do", validUntil) { validUntil = it }
            ToggleRow("Kurz na počet lekcí", isCourse) { isCourse = it }
            if (isCourse) CountStepper("Lekcí", lessonCount, 1..200) { lessonCount = it }
            training?.status?.let { FieldNote(statusText(it)) }
        }
        Card {
            ToggleRow("Pozastavit", isPaused, "Trénink v tom období neproběhne.") { isPaused = it }
            if (isPaused) {
                DateField("Od", pausedFrom) { pausedFrom = it }
                DateField("Do", pausedUntil) { pausedUntil = it }
            }
        }
        error?.let { ErrorBanner(it) }
        if (training != null) {
            DangerButton("Smazat trénink", icon = Icons.Rounded.Delete) { confirmingDelete = true }
        }
    }

    if (confirmingDelete && training != null) {
        ConfirmDialog(
            title = "Smazat trénink ${training.title}?",
            text = "Trénink zmizí z kalendáře ve všech týdnech.",
            confirm = "Smazat",
            onDismiss = { confirmingDelete = false },
        ) {
            scope.launch {
                runCatching { Api.send<MessageResponse>("DELETE", "/api/recurring-trainings", mapOf("key" to training.key)) }
                    .onSuccess { onDone("Trénink je smazaný.") }
                    .onFailure { error = it.message }
            }
        }
    }
}

private fun statusText(status: TrainingStatus): String {
    val parts = mutableListOf("Stav: ${status.label.lowercase()}")
    if (status.heldLessons != null && status.remainingLessons != null) {
        parts += "proběhlo ${status.heldLessons}, zbývá ${status.remainingLessons}"
    }
    status.lastDate?.let { parts += "poslední ${Dates.dayTitle(it)}" }
    return parts.joinToString(" · ")
}

// --- Holidays ---

@Composable
private fun AdminHolidays(onBack: () -> Unit) {
    var holidays by remember { mutableStateOf<List<Holiday>>(emptyList()) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var adding by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf<Holiday?>(null) }
    val scope = rememberCoroutineScope()

    suspend fun load() {
        loading = true
        runCatching { Api.get<HolidaysResponse>("/api/recurring-holidays").holidays }
            .onSuccess {
                holidays = it
                error = null
            }
            .onFailure { error = it.message }
        loading = false
    }

    LaunchedEffect(Unit) { load() }

    ScreenScaffold(
        header = {
            SubHeader(AdminPage.Holidays.title, "Správa", onBack) {
                HeaderButton(Icons.Rounded.Add, "Přidat prázdniny") { adding = true }
            }
        },
        onRefresh = { load() },
    ) {
        item { ListState(loading, error, holidays.isEmpty(), "Žádné prázdniny. Tréninky běží každý týden.") }
        holidays.sortedBy { it.start }.forEach { holiday ->
            item(key = holiday.id) {
                Card(padding = 14) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Rounded.BeachAccess, contentDescription = null, tint = P.cleanup.ink)
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text(holiday.label, color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                            Muted("${Dates.dayTitle(holiday.start)} – ${Dates.dayTitle(holiday.end)}", 13)
                        }
                        IconButton(onClick = { deleting = holiday }) {
                            Icon(Icons.Rounded.Delete, contentDescription = "Smazat prázdniny", tint = P.busy.ink)
                        }
                    }
                }
            }
        }
    }

    if (adding) {
        HolidaySheet(onDismiss = { adding = false }) {
            adding = false
            scope.launch { load() }
        }
    }

    deleting?.let { holiday ->
        ConfirmDialog(
            title = "Smazat ${holiday.label}?",
            text = "Tréninky v tom období se zase objeví.",
            confirm = "Smazat",
            onDismiss = { deleting = null },
        ) {
            scope.launch {
                runCatching { Api.send<MessageResponse>("DELETE", "/api/recurring-holidays", mapOf("id" to holiday.id)) }
                    .onFailure { error = it.message }
                load()
            }
        }
    }
}

@Composable
private fun HolidaySheet(onDismiss: () -> Unit, onDone: () -> Unit) {
    val scope = rememberCoroutineScope()
    var label by remember { mutableStateOf("Prázdniny") }
    var start by remember { mutableStateOf(Dates.todayKey()) }
    var end by remember { mutableStateOf(Dates.todayKey()) }
    var working by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    BrandSheet(
        title = "Nové prázdniny",
        subtitle = "Tréninky v tom období neproběhnou",
        onDismiss = onDismiss,
        primaryTitle = "Přidat",
        primaryEnabled = label.isNotBlank(),
        working = working,
        onPrimary = {
            if (end < start) {
                error = "Konec musí být stejný den nebo po začátku."
            } else {
                working = true
                scope.launch {
                    runCatching {
                        Api.send<MessageResponse>(
                            "POST",
                            "/api/recurring-holidays",
                            mapOf("end" to end, "label" to label.trim(), "start" to start),
                        )
                    }
                        .onSuccess { onDone() }
                        .onFailure { error = it.message }
                    working = false
                }
            }
        },
    ) {
        Card {
            Field("Název", label, { label = it })
            DateField("Od", start) {
                start = it
                if (end < it) end = it
            }
            DateField("Do", end) { end = it }
        }
        error?.let { ErrorBanner(it) }
    }
}

// --- The visiting trainer's schedule ---

private data class ScheduleDraftState(
    val title: String,
    val text: String,
    val published: Boolean,
    val cancelTrainings: Boolean,
    // People sign up for the free times by themselves (limit 0: as many as they like).
    val signup: Boolean = false,
    val signupLimit: Int = 0,
    val hideNames: Boolean = false,
)

// A trainer's schedule in the list of schedules.
@Composable
private fun ScheduleChip(text: String, detail: String?, on: Boolean, onClick: () -> Unit) {
    Column(
        Modifier
            .clip(RoundedCornerShape(50))
            .background(if (on) P.accent else P.surface)
            .border(1.dp, if (on) P.accent else P.line, RoundedCornerShape(50))
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 7.dp),
    ) {
        Text(text, color = if (on) Color.White else P.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
        detail?.let { Text(it, color = if (on) Color.White.copy(alpha = 0.8f) else P.inkMuted, fontSize = 11.sp) }
    }
}

// The text is edited in its own full-screen window, so the page never scrolls
// inside the text; saving stays at the bottom of the screen.
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AdminSchedule(session: SessionModel, onBack: () -> Unit) {
    val scope = rememberCoroutineScope()
    var title by remember { mutableStateOf("") }
    var text by remember { mutableStateOf("") }
    var published by remember { mutableStateOf(false) }
    var cancelTrainings by remember { mutableStateOf(false) }
    var signup by remember { mutableStateOf(false) }
    var signupLimit by remember { mutableIntStateOf(0) }
    var hideNames by remember { mutableStateOf(false) }
    // The text as it came from the web: who signs up meanwhile is kept.
    var base by remember { mutableStateOf("") }
    var addingSlots by remember { mutableStateOf(false) }
    var printing by remember { mutableStateOf(false) }
    var sheets by remember { mutableStateOf<ScheduleSheets?>(null) }
    // Announcements with interest in lessons, to fill the free times from.
    var interests by remember { mutableStateOf<List<ScheduleInterest>>(emptyList()) }
    var filling by remember { mutableStateOf(false) }
    var saved by remember { mutableStateOf<ScheduleDraftState?>(null) }
    var saving by remember { mutableStateOf(false) }
    var editingText by remember { mutableStateOf(false) }
    var preview by remember { mutableStateOf(false) }
    var announcing by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var notice by remember { mutableStateOf<String?>(null) }
    // More schedules at once (one per trainer); the one edited, null = new.
    var entries by remember { mutableStateOf<List<ScheduleEntry>?>(null) }
    var selectedId by remember { mutableStateOf<Int?>(null) }
    var switchTo by remember { mutableStateOf<ScheduleEntry?>(null) }
    var switchToNew by remember { mutableStateOf(false) }
    var paying by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf(false) }
    val days = remember(text) { ScheduleParser.parse(text, Dates.todayKey()) }
    val lessonCount = days.sumOf { day -> day.rows.count { it.kind == RowKind.Lesson } }
    val freeCount = days.sumOf { day -> day.rows.count { it.kind == RowKind.Free } }
    // An older web does not know signing up yet.
    val knowsSignup = entries?.let { list -> list.isEmpty() || list.any { it.signup != null } } == true
    val current = ScheduleDraftState(title, text, published, cancelTrainings, signup, signupLimit, hideNames)
    val loaded = saved != null
    val hasChanges = loaded && saved != current

    fun open(entry: ScheduleEntry?) {
        selectedId = entry?.id
        title = entry?.title.orEmpty()
        text = entry?.body.orEmpty()
        published = entry?.published ?: false
        cancelTrainings = entry?.cancelTrainings ?: false
        signup = entry?.signup ?: false
        signupLimit = entry?.signupLimit ?: 0
        hideNames = entry?.hideNames ?: false
        base = text
        saved = ScheduleDraftState(title, text, published, cancelTrainings, signup, signupLimit, hideNames)
    }

    suspend fun load(select: Int? = selectedId) {
        runCatching { Api.get<ScheduleDraft>("/api/rozpis") }
            .onSuccess {
                val list = it.schedules
                entries = list
                if (list != null) {
                    open(list.firstOrNull { entry -> entry.id == select } ?: list.firstOrNull())
                } else {
                    // An older web: one schedule.
                    title = it.title
                    text = it.body
                    published = it.published
                    cancelTrainings = it.cancelTrainings ?: false
                    saved = ScheduleDraftState(it.title, it.body, it.published, it.cancelTrainings ?: false)
                }
                error = null
            }
            .onFailure { error = it.message }
    }

    fun select(entry: ScheduleEntry?) {
        if (entry?.id == selectedId) return
        if (hasChanges) {
            switchTo = entry
            switchToNew = entry == null
        } else {
            open(entry)
        }
    }

    LaunchedEffect(Unit) { load() }
    // An older web does not know it: no button then.
    LaunchedEffect(Unit) {
        runCatching { Api.get<ScheduleInterests>("/api/rozpis/zajem") }.onSuccess { interests = it.interests }
    }

    val saveTitle = when {
        published && saved?.published == false -> "Uložit a zveřejnit"
        !published && saved?.published == true -> "Uložit a skrýt"
        else -> "Uložit"
    }

    ScreenScaffold(
        header = { SubHeader(AdminPage.Schedule.title, "Správa", onBack) },
        bottomBar = {
            Column(
                Modifier
                    .fillMaxWidth()
                    .background(P.page)
                    .padding(horizontal = 16.dp, vertical = 10.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                if (hasChanges) {
                    Text("Máš neuložené změny", color = P.cleanup.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
                PrimaryButton(saveTitle, enabled = hasChanges, working = saving) {
                    saving = true
                    val sending = current
                    scope.launch {
                        runCatching {
                            Api.send<ScheduleSaved>(
                                "PUT",
                                "/api/rozpis",
                                mapOf(
                                    "body" to sending.text,
                                    "cancelTrainings" to sending.cancelTrainings,
                                    "published" to sending.published,
                                    "title" to sending.title.trim(),
                                ) + (if (entries != null) mapOf("id" to (selectedId ?: "new")) else emptyMap()) +
                                    (if (knowsSignup) mapOf(
                                        "base" to base,
                                        "signup" to sending.signup,
                                        "signupLimit" to sending.signupLimit.takeIf { it > 0 },
                                        "hideNames" to sending.hideNames,
                                    ) else emptyMap()),
                            )
                        }
                            .onSuccess {
                                saved = sending
                                notice = it.message ?: "Uloženo."
                                error = null
                                if (entries != null) load(it.schedule?.id)
                            }
                            .onFailure { error = it.message }
                        saving = false
                    }
                }
            }
        },
    ) {
        notice?.let { item { NoticeBanner(it) } }
        error?.let { item { ErrorBanner(it) } }
        if (saved?.published == true && session.canEditNews) {
            item { SecondaryButton("Oznámit lidem v Info", icon = Icons.Rounded.Campaign) { announcing = true } }
        }
        entries?.let { list ->
            item {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    list.forEach { entry ->
                        ScheduleChip(entry.title, if (entry.published) "zveřejněno" else "koncept", entry.id == selectedId) { select(entry) }
                    }
                    ScheduleChip(if (selectedId == null) "Nový rozpis" else "+ Další", null, selectedId == null) { select(null) }
                }
            }
        }
        item {
            Card {
                Field("Nadpis", title, { title = it }, placeholder = "Externí trenér")
                ToggleRow("Zveřejnit", published, "Uvidí ho všichni i bez přihlášení, propíše se do kalendáře sálu.") { published = it }
                ToggleRow("Zrušit tréninky v té době", cancelTrainings, "Jinak poběží tréninky vedle bloku trenéra.") { cancelTrainings = it }
            }
        }
        if (knowsSignup) {
            item {
                Card {
                    ToggleRow(
                        "Lidé se zapisují sami",
                        signup,
                        "U volných časů uvidí Zapsat se, jméno se do rozpisu doplní samo. Potřebují účet. Odepsat se můžou do týdne před prvním dnem, potom jen do hodiny po zápisu.",
                    ) {
                        signup = it
                        // Before the first day nobody is to compare who has how many.
                        if (it) hideNames = true
                    }
                    if (signup) {
                        ToggleRow("Omezit počet lekcí na jednoho", signupLimit > 0, "Pár se počítá jako jeden.") { signupLimit = if (it) 2 else 0 }
                        if (signupLimit > 0) CountStepper("Nejvíc lekcí", signupLimit, 1..20) { signupLimit = it }
                    }
                    ToggleRow(
                        "Skrýt jména ostatních do prvního dne",
                        hideNames,
                        "Každý uvidí svoje lekce a volné časy, u ostatních jen „obsazeno“. První den se ukáže celý rozpis. Ty vidíš jména pořád.",
                    ) { hideNames = it }
                    if (signup && freeCount + lessonCount > 0) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Badge("Obsazeno $lessonCount z ${freeCount + lessonCount}", P.training)
                            Badge("Volných $freeCount", P.free)
                        }
                    }
                }
            }
        }
        item {
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(18.dp))
                    .background(P.surface)
                    .border(1.dp, P.line, RoundedCornerShape(18.dp))
                    .clickable(enabled = loaded) { editingText = true }
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Text rozpisu", color = P.ink, fontSize = 17.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                    Text(if (text.isEmpty()) "Vložit" else "Upravit", color = P.accent, fontWeight = FontWeight.Bold)
                }
                Text(
                    if (text.isEmpty()) "Zatím prázdný. Klepni a vlož rozpis, jak ho trenér poslal." else text,
                    color = if (text.isEmpty()) P.inkSoft else P.inkMuted,
                    fontFamily = FontFamily.Monospace,
                    fontSize = 13.sp,
                    maxLines = 5,
                )
                if (text.isNotEmpty()) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Badge(if (days.size == 1) "1 den" else "${days.size} dní", P.training)
                        Badge("$lessonCount lekcí", P.event)
                        if (freeCount > 0) Badge("$freeCount volných", P.free)
                    }
                }
            }
        }
        if (knowsSignup) {
            item { SecondaryButton("Vypsat volné časy", icon = Icons.Rounded.EventAvailable) { if (loaded) addingSlots = true } }
            if (interests.isNotEmpty()) {
                item { SecondaryButton("Doplnit zájemce", icon = Icons.Rounded.PersonAdd) { if (loaded) filling = true } }
            }
            if (days.any { it.dateKey != null && it.rows.isNotEmpty() }) {
                item {
                    SecondaryButton(if (printing) "Připravuji…" else "Rozpis k tisku (PDF)", icon = Icons.Rounded.Print) {
                        if (!printing) {
                            printing = true
                            scope.launch {
                                runCatching {
                                    Api.send<ScheduleSheets>(
                                        "POST",
                                        "/api/rozpis/tisk",
                                        mapOf("base" to base, "body" to text, "id" to selectedId, "title" to title.trim()),
                                    )
                                }
                                    .onSuccess {
                                        sheets = it
                                        error = null
                                    }
                                    .onFailure { error = it.message }
                                printing = false
                            }
                        }
                    }
                }
            }
        }
        // Only a web with the waiting list has the payments too.
        if (selectedId != null && lessonCount > 0 && entries.orEmpty().any { it.waitlist != null }) {
            item { SecondaryButton("Lekce a platby", icon = Icons.Rounded.CreditCard) { paying = true } }
        }
        if (days.isNotEmpty()) {
            item {
                Card {
                    Row(
                        Modifier.fillMaxWidth().clickable { preview = !preview },
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Náhled, jak ho uvidí tanečníci", color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                        Text(if (preview) "Skrýt" else "Ukázat", color = P.accent, fontWeight = FontWeight.SemiBold)
                    }
                    if (preview) {
                        days.forEach { day ->
                            day.dateKey?.let {
                                Text(
                                    Dates.dayTitle(it).replaceFirstChar { c -> c.titlecase(Dates.czech) },
                                    color = P.ink,
                                    fontSize = 16.sp,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.padding(top = 6.dp),
                                )
                            }
                            day.rows.forEach { row -> ScheduleRowView(row, past = false, current = false, mine = false) {} }
                        }
                    }
                }
            }
        }
        if (entries != null && selectedId != null) {
            item { SecondaryButton("Smazat rozpis", icon = Icons.Rounded.Delete) { deleting = true } }
        }
    }

    if (switchTo != null || switchToNew) {
        ConfirmDialog(
            title = "Rozpis má neuložené změny. Zahodit je?",
            confirm = "Zahodit změny",
            onDismiss = {
                switchTo = null
                switchToNew = false
            },
        ) {
            open(switchTo)
            switchTo = null
            switchToNew = false
        }
    }

    if (deleting) {
        ConfirmDialog(
            title = "Smazat rozpis „$title“?",
            confirm = "Smazat",
            text = "Zmizí i jeho bloky z kalendáře sálu.",
            onDismiss = { deleting = false },
        ) {
            deleting = false
            val id = selectedId
            scope.launch {
                runCatching { Api.send<MessageResponse>("DELETE", "/api/rozpis?id=$id") }
                    .onSuccess {
                        notice = it.message ?: "Smazáno."
                        error = null
                        load(null)
                    }
                    .onFailure { error = it.message }
            }
        }
    }

    if (announcing) {
        AnnouncementSheet(AnnouncementDraft.schedule(title, saved?.signup == true), onDismiss = { announcing = false }) { message ->
            notice = message
            announcing = false
        }
    }

    if (editingText) {
        ScheduleTextEditor(text, onDone = {
            text = it
            editingText = false
        })
    }

    if (addingSlots) {
        ScheduleSlotsSheet(text, onDismiss = { addingSlots = false }) { text = it }
    }

    if (filling) {
        ScheduleInterestSheet(text, freeCount, interests, onDismiss = { filling = false }) { text = it }
    }

    if (paying) selectedId?.let { SchedulePaymentsSheet(it) { paying = false } }

    sheets?.let { SchedulePrintSheet(it, title.trim().ifEmpty { "Externí trenér" }) { sheets = null } }
}

// When the trainer teaches → free times written into the schedule's text, day
// by day.
@Composable
private fun ScheduleSlotsSheet(text: String, onDismiss: () -> Unit, onChange: (String) -> Unit) {
    val scope = rememberCoroutineScope()
    var date by remember { mutableStateOf(Dates.todayKey()) }
    var from by remember { mutableStateOf("10:00") }
    var to by remember { mutableStateOf("18:00") }
    var minutes by remember { mutableStateOf("45") }
    var hasPause by remember { mutableStateOf(true) }
    var pauseFrom by remember { mutableStateOf("13:00") }
    var pauseTo by remember { mutableStateOf("14:00") }
    var working by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    val length = minutes.toIntOrNull() ?: 0

    BrandSheet(
        title = "Vypsat volné časy",
        subtitle = "Od kdy do kdy trenér učí",
        onDismiss = onDismiss,
        primaryTitle = "Přidat časy do rozpisu",
        primaryEnabled = Dates.minutes(from) < Dates.minutes(to) && length in 10..240,
        working = working,
        onPrimary = {
            working = true
            scope.launch {
                runCatching {
                    Api.send<ScheduleSlots>(
                        "POST",
                        "/api/rozpis/casy",
                        mapOf("body" to text, "date" to date, "from" to from, "minutes" to length, "to" to to) +
                            (if (hasPause && Dates.minutes(pauseFrom) < Dates.minutes(pauseTo)) mapOf("pauseFrom" to pauseFrom, "pauseTo" to pauseTo) else emptyMap()),
                    )
                }
                    .onSuccess {
                        onChange(it.body)
                        notice = "${Dates.shortDay(date)}: volných časů přidáno ${it.added}."
                        error = null
                        // The next day, usually with the same hours.
                        date = Dates.addDays(1, date)
                    }
                    .onFailure {
                        notice = null
                        error = it.message
                    }
                working = false
            }
        },
    ) {
        notice?.let { NoticeBanner(it) }
        error?.let { ErrorBanner(it) }
        Card {
            DateField("Den", date) { date = it }
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                TimePicker("Od", from, Modifier.weight(1f)) { from = it }
                TimePicker("Do", to, Modifier.weight(1f)) { to = it }
            }
            Field("Délka lekce (min)", minutes, { minutes = it.filter(Char::isDigit).take(3) }, keyboard = KeyboardType.Number)
        }
        Card {
            ToggleRow("Pauza na oběd", hasPause) { hasPause = it }
            if (hasPause) {
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    TimePicker("Pauza od", pauseFrom, Modifier.weight(1f)) { pauseFrom = it }
                    TimePicker("Pauza do", pauseTo, Modifier.weight(1f)) { pauseTo = it }
                }
            }
        }
        FieldNote("Časy se rozepíšou do textu rozpisu. Můžeš přidat víc dní za sebou, potom rozpis ulož.")
    }
}

// Who gave "Mám zájem" under an announcement → names in the free times.
@Composable
private fun ScheduleInterestSheet(
    text: String,
    freeCount: Int,
    interests: List<ScheduleInterest>,
    onDismiss: () -> Unit,
    onChange: (String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var picked by remember { mutableStateOf(interests.first()) }
    var working by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }

    BrandSheet(
        title = "Doplnit zájemce",
        subtitle = "Do volných časů v rozpisu",
        onDismiss = onDismiss,
        primaryTitle = "Doplnit zájemce do rozpisu",
        primaryEnabled = freeCount > 0,
        working = working,
        onPrimary = {
            working = true
            scope.launch {
                runCatching { Api.send<InterestAnswer>("POST", "/api/rozpis/zajem", mapOf("body" to text, "id" to picked.id)) }
                    .onSuccess {
                        onChange(it.body)
                        notice = it.message
                        error = null
                    }
                    .onFailure {
                        notice = null
                        error = it.message
                    }
                working = false
            }
        },
    ) {
        notice?.let { NoticeBanner(it) }
        error?.let { ErrorBanner(it) }
        interests.forEach { item ->
            val on = item.id == picked.id
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(if (on) P.training.background else P.surface)
                    .border(if (on) 2.dp else 1.dp, if (on) P.accent else P.line, RoundedCornerShape(14.dp))
                    .clickable { picked = item }
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(item.title, color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                Muted("Zájemců (pár je jeden): ${item.people}, chtějí ${lessonsText(item.lessons)}", 13)
            }
        }
        FieldNote(
            if (freeCount == 0 && notice == null) {
                "V rozpisu není volný čas. Nejdřív ho přidej tlačítkem Vypsat volné časy."
            } else {
                "Volných časů v rozpisu: $freeCount. Když nestačí, dostane každý nejdřív jednu lekci. Lekce páru ve stejný den dáme za sebe. Potom rozpis zkontroluj a ulož."
            },
        )
    }
}

// The pages the web drew, with the names or only with "Lekce" instead of them.
@Composable
private fun SchedulePrintSheet(sheets: ScheduleSheets, title: String, onDismiss: () -> Unit) {
    val context = LocalContext.current
    var nameless by remember { mutableStateOf(false) }

    BrandSheet(
        title = "Rozpis k tisku",
        subtitle = title,
        onDismiss = onDismiss,
        primaryTitle = "Vytisknout nebo uložit PDF",
        onPrimary = {
            SheetPrint.print(context, if (nameless) sheets.namelessSheets else sheets.sheets, "$title rozpis${if (nameless) " bez jmen" else ""}")
        },
    ) {
        Card {
            ToggleRow("Bez jmen", nameless, "Místo jmen bude v rozpisu jen Lekce.") { nameless = it }
        }
        FieldNote("Otevře se okno tisku. Pro soubor v něm vyber Uložit jako PDF.")
    }
}

// The schedule's text on the whole screen: only the text scrolls here.
@Composable
private fun ScheduleTextEditor(initial: String, onDone: (String) -> Unit) {
    var value by remember { mutableStateOf(initial) }
    val clipboard = LocalClipboardManager.current

    Dialog(
        onDismissRequest = { onDone(value) },
        properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
    ) {
        Column(
            Modifier
                .fillMaxSize()
                .background(P.surface)
                .systemBarsPadding()
                .imePadding(),
        ) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                TextButton(onClick = { clipboard.getText()?.text?.let { value = it } }) {
                    Text("Vložit ze schránky", color = P.accent, fontWeight = FontWeight.SemiBold)
                }
                Text(
                    "Text rozpisu",
                    color = P.ink,
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.weight(1f),
                    textAlign = TextAlign.Center,
                )
                TextButton(onClick = { onDone(value) }) {
                    Text("Hotovo", color = P.accent, fontWeight = FontWeight.Bold)
                }
            }
            Text(
                "Řádek s datem (5.11.) začíná den, „10:00–10:45 – Jméno“ je lekce, „10:00–10:45 – volno“ volný čas. Oběd a pauza se poznají, GROUP je seminář.",
                color = P.inkMuted,
                fontSize = 12.sp,
                modifier = Modifier.fillMaxWidth().background(P.subtle).padding(horizontal = 16.dp, vertical = 10.dp),
            )
            OutlinedTextField(
                value = value,
                onValueChange = { value = it },
                textStyle = androidx.compose.ui.text.TextStyle(fontFamily = FontFamily.Monospace, fontSize = 14.sp, color = P.ink),
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.None, autoCorrectEnabled = false),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = Color.Transparent,
                    unfocusedBorderColor = Color.Transparent,
                    focusedContainerColor = P.surface,
                    unfocusedContainerColor = P.surface,
                    cursorColor = P.accent,
                ),
                modifier = Modifier.fillMaxWidth().weight(1f),
            )
        }
    }
}

// --- Requests to cancel or move a lesson from the schedule ---

@Composable
private fun AdminRequests(onBack: () -> Unit) {
    val scope = rememberCoroutineScope()
    val uri = LocalUriHandler.current
    var requests by remember { mutableStateOf<List<ScheduleRequest>>(emptyList()) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var showAll by remember { mutableStateOf(false) }
    val shown = requests
        .filter { showAll || it.status == "pending" }
        .sortedWith(compareBy({ it.date }, { it.start }))

    suspend fun load() {
        loading = true
        runCatching { Api.get<ScheduleRequestsResponse>("/api/rozpis/zadosti").requests }
            .onSuccess {
                requests = it
                error = null
            }
            .onFailure { error = it.message }
        loading = false
    }

    LaunchedEffect(Unit) { load() }

    ScreenScaffold(header = { SubHeader(AdminPage.Requests.title, "Správa", onBack) }, onRefresh = { load() }) {
        item {
            ChoicePills(listOf("pending" to "Čekající", "all" to "Všechny"), if (showAll) "all" else "pending") {
                showAll = it == "all"
            }
        }
        item { ListState(loading, error, shown.isEmpty(), "Žádné žádosti.") }
        shown.forEach { request ->
            item(key = request.id) {
                Card {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Badge(if (request.kind == "move") "Přesun" else "Zrušení", if (request.kind == "move") P.event else P.busy)
                        Spacer(Modifier.weight(1f))
                        if (request.status == "done") Badge("Vyřízeno", P.free)
                    }
                    Text(
                        "${request.lessonName} · ${Dates.dayTitle(request.date)} ${request.start}–${request.end}",
                        color = P.ink,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Muted("Žádá: ${request.requesterName}")
                    if (request.kind == "move") {
                        Muted("Kam: ${request.preferred?.takeIf { it.isNotBlank() } ?: "neuvedeno, zeptej se"}")
                    }
                    request.note?.takeIf { it.isNotBlank() }?.let { Muted(it, 13) }
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        val phone = request.phone?.filter { it.isDigit() }.orEmpty()
                        if (phone.isNotEmpty()) {
                            Box(
                                Modifier
                                    .weight(1f)
                                    .height(44.dp)
                                    .clip(CapsuleShape)
                                    .background(Color(0xFF26AD61))
                                    .clickable { uri.openUri("https://wa.me/$phone") },
                                contentAlignment = Alignment.Center,
                            ) {
                                Text("WhatsApp", color = Color.White, fontWeight = FontWeight.SemiBold)
                            }
                        }
                        SecondaryButton(if (request.status == "done") "Vrátit" else "Vyřízeno", Modifier.weight(1f)) {
                            scope.launch {
                                runCatching {
                                    Api.send<MessageResponse>(
                                        "PATCH",
                                        "/api/rozpis/zadosti/${Api.segment(request.id)}",
                                        mapOf("status" to if (request.status == "done") "pending" else "done"),
                                    )
                                }.onFailure { error = it.message }
                                load()
                            }
                        }
                    }
                }
            }
        }
    }
}

// --- Users (main administrator only) ---

@Composable
private fun AdminUsers(onBack: () -> Unit) {
    val scope = rememberCoroutineScope()
    var users by remember { mutableStateOf<List<AdminUser>>(emptyList()) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var notice by remember { mutableStateOf<String?>(null) }
    var search by remember { mutableStateOf("") }
    var editing by remember { mutableStateOf<AdminUser?>(null) }
    var adding by remember { mutableStateOf(false) }
    var requests by remember { mutableStateOf<List<TrainerRequest>>(emptyList()) }
    val query = search.trim().lowercase()
    val found = if (query.isEmpty()) users else users.filter {
        listOf(it.username, it.displayName.orEmpty(), it.firstName.orEmpty(), it.lastName.orEmpty(), it.email.orEmpty())
            .joinToString(" ").lowercase().contains(query)
    }
    var group by remember { mutableStateOf("all") }
    var mailOn by remember { mutableStateOf(false) }
    fun matches(user: AdminUser, value: String) = when (value) {
        "all" -> true
        "noSurname" -> user.lacksSurname
        else -> (user.clubMember == true) == (value == "club")
    }
    val filtered = found.filter { matches(it, group) }

    suspend fun load() {
        loading = true
        runCatching { Api.get<AdminUsersResponse>("/api/admin-users") }
            .onSuccess {
                users = it.users
                requests = it.trainerRequests
                mailOn = it.mailOn == true
                error = null
            }
            .onFailure { error = it.message }
        loading = false
    }

    LaunchedEffect(Unit) { load() }

    ScreenScaffold(
        header = {
            SubHeader("${AdminPage.Users.title} (${users.size})", "Správa", onBack) {
                HeaderButton(Icons.Rounded.PersonAdd, "Přidat uživatele") { adding = true }
            }
        },
        onRefresh = { load() },
    ) {
        notice?.let { item { NoticeBanner(it) } }
        item { Field("Hledat", search, { search = it }, placeholder = "jméno nebo e-mail", icon = Icons.Rounded.Search) }
        item { ListState(loading, error, users.isEmpty(), "Zatím žádní uživatelé.") }
        if (requests.isNotEmpty()) {
            item { SectionTitle("Žádosti o trenérský účet (${requests.size})") }
            requests.forEach { request ->
                item(key = "request-${request.username}") {
                    Card {
                        Text(request.name, color = P.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                        Muted(listOfNotNull(request.username, request.email, request.requestedAt?.let { Dates.dateTime(it) }).joinToString(" · "), 12)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            listOf(false to "Zamítnout", true to "Schválit").forEach { (approve, label) ->
                                val action = {
                                    scope.launch {
                                        runCatching {
                                            Api.send<MessageResponse>(
                                                "PATCH",
                                                "/api/admin-users",
                                                mapOf("trainerRequest" to if (approve) "approve" else "decline", "username" to request.username),
                                            )
                                        }
                                            .onSuccess { notice = it.message }
                                            .onFailure { error = it.message }
                                        load()
                                    }
                                    Unit
                                }
                                if (approve) PrimaryButton(label, Modifier.weight(1f), onClick = action)
                                else SecondaryButton(label, Modifier.weight(1f), onClick = action)
                            }
                        }
                    }
                }
            }
        }
        // To find who still lacks the label or the surname.
        if (users.any { it.clubMember != null }) {
            item {
                ChoicePills(
                    listOf("all" to "Všichni", "club" to "TK", "others" to "Bez TK", "noSurname" to "Bez příjmení")
                        .map { (value, label) -> value to "$label (${found.count { matches(it, value) }})" },
                    group,
                ) { group = it }
            }
        }
        filtered.forEach { user ->
            item(key = user.username) {
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(18.dp))
                        .background(P.surface)
                        .border(1.dp, P.line, RoundedCornerShape(18.dp))
                        .clickable { editing = user }
                        .padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(
                        Modifier.size(40.dp).clip(CircleShape).background(Brush.linearGradient(P.gradient)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(user.fullName.take(1).uppercase(), color = Color.White, fontWeight = FontWeight.Bold)
                    }
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text(user.fullName, color = P.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                        Text(
                            listOfNotNull(user.username, user.email).joinToString(" · "),
                            color = P.inkMuted,
                            fontSize = 12.sp,
                            maxLines = 1,
                        )
                        user.temporaryUntil?.let {
                            Text("dočasný, smaže se po ${Dates.shortDay(it)}", color = P.cleanup.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                        user.partner?.let { Text("v páru: ${it.name}", color = P.inkMuted, fontSize = 12.sp, maxLines = 1) }
                        user.children?.takeIf { it.isNotEmpty() }?.let {
                            Text("děti: ${it.joinToString(", ")}", color = P.inkMuted, fontSize = 12.sp, maxLines = 1)
                        }
                        if (user.lacksSurname) {
                            Text("bez příjmení", color = P.cleanup.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                    if (user.clubMember == true) {
                        Badge("TK", P.training)
                        Spacer(Modifier.width(6.dp))
                    }
                    val custom = user.roleValue != Role.admin && user.permissions != null && user.preset == null
                    Badge(
                        if (custom) "Vlastní práva" else (Role.of(user.preset)?.label ?: user.roleValue?.label ?: user.role),
                        if (custom) P.cleanup else roleStyle(user.roleValue),
                    )
                }
            }
        }
    }

    val done: (String) -> Unit = { message ->
        notice = message
        editing = null
        adding = false
        scope.launch { load() }
    }

    editing?.let { user -> UserSheet(user, users, mailOn, onDismiss = { editing = null }, onDone = done) }
    if (adding) UserSheet(null, users, mailOn, onDismiss = { adding = false }, onDone = done)
}

@Composable
private fun roleStyle(role: Role?): KindStyle = when (role) {
    Role.admin -> P.busy
    Role.manager -> P.event
    Role.trainer -> P.free
    else -> P.training
}

// Edit an account (role, new password, delete) or add one (user == null).
@Composable
private fun UserSheet(user: AdminUser?, users: List<AdminUser>, mailOn: Boolean, onDismiss: () -> Unit, onDone: (String) -> Unit) {
    val scope = rememberCoroutineScope()
    var username by remember { mutableStateOf("") }
    var role by remember { mutableStateOf(user?.role ?: "viewer") }
    val initialPermissions = user?.permissions ?: Permissions.preset(user?.roleValue)
    var permissions by remember { mutableStateOf(initialPermissions) }
    var password by remember { mutableStateOf("") }
    var working by remember { mutableStateOf(false) }
    var confirmingDelete by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var clubMember by remember { mutableStateOf(user?.clubMember == true) }
    var email by remember { mutableStateOf(user?.email.orEmpty()) }
    var firstName by remember { mutableStateOf(user?.firstName.orEmpty()) }
    var lastName by remember { mutableStateOf(user?.lastName.orEmpty()) }
    // The account's partner once saved (empty: none).
    val currentPartner = user?.partner?.username.orEmpty()
    var partner by remember { mutableStateOf(currentPartner) }
    // The children's names, separated by commas.
    val currentChildren = user?.children.orEmpty().joinToString(", ")
    var children by remember { mutableStateOf(currentChildren) }
    var linkMessage by remember { mutableStateOf<String?>(null) }
    val isMainAdmin = user?.roleValue == Role.admin

    BrandSheet(
        title = if (user == null) "Nový uživatel" else user.fullName,
        subtitle = user?.username,
        onDismiss = onDismiss,
        primaryTitle = "Uložit",
        primaryEnabled = user != null || (username.trim().length >= 3 && password.length >= 8),
        working = working,
        onPrimary = {
            val name = user?.username ?: username.trim()
            // An existing account: its sections (PATCH); a new one gets the
            // preset with its password (POST).
            val changesRights = user != null && !isMainAdmin && (role != user.role || permissions != initialPermissions)
            val changesMember = user?.clubMember != null && clubMember != user.clubMember
            val wantedEmail = email.trim().lowercase()
            val changesEmail = user != null && !isMainAdmin && wantedEmail != user.email.orEmpty()
            val wantedFirst = firstName.trim().replace(Regex("\\s+"), " ")
            val wantedLast = lastName.trim().replace(Regex("\\s+"), " ")
            val changesName = user != null && (wantedFirst != user.firstName.orEmpty() || wantedLast != user.lastName.orEmpty())
            val changesPartner = user?.partnerAsked != null && partner != currentPartner
            val wantedChildren = children.trim().replace(Regex("\\s+"), " ")
            val changesChildren = user?.children != null && wantedChildren != currentChildren
            val post = mutableMapOf<String, Any?>("username" to name)
            if (user == null) post["role"] = role
            if (password.isNotEmpty()) post["password"] = password

            if (password.isNotEmpty() && password.length < 8) {
                error = "Heslo musí mít aspoň 8 znaků."
            } else if (!changesRights && !changesMember && !changesEmail && !changesName && !changesPartner && !changesChildren && post.size == 1) {
                onDismiss()
            } else {
                working = true
                scope.launch {
                    runCatching {
                        val messages = mutableListOf<String>()
                        if (changesRights) {
                            messages += Api.send<MessageResponse>(
                                "PATCH",
                                "/api/admin-users",
                                mapOf("permissions" to permissions.asMap(), "role" to role, "username" to name),
                            ).message ?: "Práva jsou uložená."
                        }
                        if (changesMember) {
                            messages += Api.send<MessageResponse>(
                                "PATCH",
                                "/api/admin-users",
                                mapOf("clubMember" to clubMember, "username" to name),
                            ).message ?: "Označení je uložené."
                        }
                        if (changesName) {
                            messages += Api.send<MessageResponse>(
                                "PATCH",
                                "/api/admin-users",
                                mapOf("firstName" to wantedFirst, "lastName" to wantedLast, "username" to name),
                            ).message ?: "Jméno je uložené."
                        }
                        if (changesEmail) {
                            messages += Api.send<MessageResponse>(
                                "PATCH",
                                "/api/admin-users",
                                mapOf("email" to wantedEmail, "username" to name),
                            ).message ?: "E-mail je uložený."
                        }
                        if (changesPartner) {
                            // Apart first, then together with the other one.
                            listOfNotNull("".takeIf { currentPartner.isNotEmpty() }, partner.takeIf { it.isNotEmpty() }).forEach { wanted ->
                                messages += Api.send<MessageResponse>(
                                    "PATCH",
                                    "/api/admin-users",
                                    mapOf("partner" to wanted, "username" to name),
                                ).message ?: "Pár je uložený."
                            }
                        }
                        if (changesChildren) {
                            messages += Api.send<MessageResponse>(
                                "PATCH",
                                "/api/admin-users",
                                mapOf("children" to wantedChildren, "username" to name),
                            ).message ?: "Děti jsou uložené."
                        }
                        if (post.size > 1) {
                            messages += Api.send<MessageResponse>("POST", "/api/admin-users", post).message ?: "Uloženo."
                        }
                        messages.joinToString(" ")
                    }
                        .onSuccess { onDone(it) }
                        .onFailure { error = it.message }
                    working = false
                }
            }
        },
    ) {
        if (user != null) {
            Card {
                InfoLine("Přihlašovací jméno", user.username)
                if (isMainAdmin) user.email?.let { InfoLine("E-mail", it) }
                user.createdAt?.let { InfoLine("Vytvořen", Dates.dateTime(it)) }
                user.createdBy?.let { InfoLine("Kým / jak", it) }
                user.temporaryUntil?.let {
                    InfoLine("Smaže se po", Dates.shortDay(it))
                    FieldNote("Natrvalo zůstane, když ho označíš TK Koškovi nebo mu změníš práva.")
                }
            }
            Card {
                Field("Jméno", firstName, { firstName = it }, placeholder = "Jana")
                Field("Příjmení", lastName, { lastName = it }, placeholder = "Nováková")
                if (user.lacksSurname) FieldNote("Účet nemá vyplněné příjmení.")
            }
        } else {
            Card { Field("Přihlašovací jméno", username, { username = it }, placeholder = "jméno") }
        }
        if (user?.partnerAsked != null) PartnerPicker(user, users, partner) { partner = it }
        if (user?.children != null) {
            Card {
                Field("Děti (jméno a příjmení)", children, { children = it }, placeholder = "Jana Malá, Petr Malý")
                FieldNote("Rodič uvidí v rozpisu soustředění i lekce svých dětí, druhý účet nepotřebuje. Jméno napiš tak, jak je v přihlášce, víc dětí odděl čárkou.")
            }
        }
        if (user != null && !isMainAdmin) {
            Card {
                Field("E-mail", email, { email = it }, placeholder = "jana@seznam.cz", keyboard = KeyboardType.Email)
                if (user.email.isNullOrBlank()) FieldNote("Účet nemá e-mail, odkaz na nové heslo mu nepůjde poslat.")
                SecondaryButton(
                    "Poslat odkaz na nové heslo",
                    enabled = mailOn && !user.email.isNullOrBlank(),
                    icon = Icons.Rounded.Email,
                ) {
                    scope.launch {
                        runCatching {
                            Api.send<MessageResponse>("POST", "/api/admin-users/odkaz", mapOf("username" to user.username))
                        }
                            .onSuccess { linkMessage = it.message ?: "Odkaz je odeslaný." }
                            .onFailure { linkMessage = it.message }
                    }
                }
                when {
                    linkMessage != null -> FieldNote(linkMessage.orEmpty())
                    !mailOn -> FieldNote("Půjde to, až bude na serveru zapnuté posílání e-mailů.")
                }
            }
        }
        if (user?.clubMember != null) {
            Card {
                ToggleRow("TK Koškovi", clubMember, "Člen klubu, vidí i soustředění jen pro TK Koškovi.") { clubMember = it }
            }
        }
        if (!isMainAdmin) {
            Card {
                Text("Předvolba", color = P.inkMuted, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                ChoicePills(listOf("viewer" to "Tanečník", "trainer" to "Trenér", "manager" to "Správa sálu"), role) {
                    role = it
                    permissions = Permissions.preset(Role.of(it))
                }
                if (user != null) {
                    Text("Práva po sekcích", color = P.inkMuted, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    Permissions.sections.forEach { section ->
                        MenuField(section.label, section.options, permissions.get(section.key)) {
                            permissions = permissions.with(section.key, it)
                        }
                    }
                    FieldNote("Předvolba nastaví sekce, pak je můžeš upravit.")
                }
            }
        }
        Card {
            Field(
                if (user == null) "Heslo (aspoň 8 znaků)" else "Nové heslo",
                password,
                { password = it },
                placeholder = if (user == null) "heslo" else "nevyplněno = beze změny",
                password = true,
            )
            if (user != null) FieldNote("Nové heslo předej uživateli osobně, dosavadní přestane platit.")
        }
        error?.let { ErrorBanner(it) }
        if (user != null && !isMainAdmin) {
            DangerButton("Smazat účet", icon = Icons.Rounded.Delete) { confirmingDelete = true }
        }
    }

    if (confirmingDelete && user != null) {
        ConfirmDialog(
            title = "Smazat účet ${user.username}?",
            text = "Účet se smaže i s údaji. Potvrzené lekce u trenérů a akce v sále zůstanou.",
            confirm = "Smazat",
            onDismiss = { confirmingDelete = false },
        ) {
            scope.launch {
                runCatching { Api.send<MessageResponse>("DELETE", "/api/admin-users", mapOf("username" to user.username)) }
                    .onSuccess { onDone(it.message ?: "Účet je smazaný.") }
                    .onFailure { error = it.message }
            }
        }
    }
}

private fun folded(text: String) =
    java.text.Normalizer.normalize(text, java.text.Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "").lowercase().trim()

// Whose partner the account is: found by name and put together on saving,
// without their request and confirmation.
@Composable
private fun PartnerPicker(user: AdminUser, users: List<AdminUser>, partner: String, onChange: (String) -> Unit) {
    var query by remember { mutableStateOf("") }
    val asked = user.partnerAsked.orEmpty().map { it.username }
    val words = folded(query).split(" ").filter { it.isNotEmpty() }
    // Before anything is typed: those with a request that nobody confirmed.
    val found = users
        .filter { other ->
            other.username != user.username &&
                if (words.isEmpty()) other.username in asked else words.all { it in folded("${other.fullName} ${other.username}") }
        }
        .sortedBy { folded(it.lastName.orEmpty()) }
        .take(8)

    Card {
        CardHead("Partner / partnerka")
        if (partner.isNotEmpty()) {
            val known = user.partner?.takeIf { it.username == partner }?.name
            InfoLine("V páru", known ?: users.firstOrNull { it.username == partner }?.fullName ?: partner)
            SecondaryButton("Rozpojit") { onChange("") }
            if (known == null) FieldNote("Spojí se po uložení.")
        } else {
            user.partner?.let { FieldNote("Po uložení se rozpojí: ${it.name}. Přestanou vidět lekce toho druhého a společný deník.") }
            Field("Najít partnera", query, { query = it }, placeholder = "Jméno nebo příjmení", icon = Icons.Rounded.Search)
            found.forEach { other ->
                val theirs = other.partner?.takeIf { it.username != user.username }
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(other.fullName, color = P.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                        Muted(
                            when {
                                theirs != null -> "už je v páru: ${theirs.name}"
                                other.username in asked -> "žádost čeká na potvrzení"
                                else -> other.username
                            },
                            12,
                        )
                    }
                    if (theirs == null) {
                        TextButton(onClick = {
                            onChange(other.username)
                            query = ""
                        }) { Text("Spárovat", color = P.accent, fontWeight = FontWeight.Bold) }
                    }
                }
            }
            if (found.isEmpty() && words.isNotEmpty()) FieldNote("Takový účet tu není.")
            FieldNote("Nikdo nic nepotvrzuje. Oba pak vidí lekce toho druhého a mají společný tréninkový deník.")
        }
    }
}

// --- History with undo ---

@Composable
private fun AdminHistory(onBack: () -> Unit) {
    val scope = rememberCoroutineScope()
    var entries by remember { mutableStateOf<List<AuditEntry>>(emptyList()) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var notice by remember { mutableStateOf<String?>(null) }
    var undoing by remember { mutableStateOf<AuditEntry?>(null) }

    suspend fun load() {
        loading = true
        runCatching { Api.get<AuditLogResponse>("/api/audit-log").entries }
            .onSuccess {
                entries = it
                error = null
            }
            .onFailure { error = it.message }
        loading = false
    }

    LaunchedEffect(Unit) { load() }

    ScreenScaffold(header = { SubHeader(AdminPage.History.title, "Správa", onBack) }, onRefresh = { load() }) {
        notice?.let { item { NoticeBanner(it) } }
        item { ListState(loading, error, entries.isEmpty(), "Zatím žádné změny.") }
        entries.forEachIndexed { index, entry ->
            item(key = "$index-${entry.timestamp}") {
                Card(padding = 12) {
                    Row(verticalAlignment = Alignment.Top) {
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text("${entry.actor} · ${entry.actionLabel}", color = P.inkMuted, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                            Text(entry.detail("title") ?: entry.bookingId.orEmpty(), color = P.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                            entry.detail("date")?.let {
                                Muted("${Dates.dayTitle(it)} ${entry.detail("start").orEmpty()}–${entry.detail("end").orEmpty()}", 13)
                            }
                            Text(Dates.dateTime(entry.timestamp), color = P.inkSoft, fontSize = 11.sp)
                        }
                        if (entry.canUndo) {
                            Text(
                                "Vrátit",
                                color = P.accent,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(50))
                                    .background(P.subtle)
                                    .clickable { undoing = entry }
                                    .padding(horizontal = 12.dp, vertical = 6.dp),
                            )
                        }
                    }
                }
            }
        }
    }

    undoing?.let { entry ->
        ConfirmDialog(
            title = "Vrátit tuhle změnu?",
            confirm = "Vrátit změnu",
            destructive = false,
            onDismiss = { undoing = null },
        ) {
            scope.launch {
                runCatching { Api.send<MessageResponse>("POST", "/api/audit-log/undo", mapOf("timestamp" to entry.timestamp)) }
                    .onSuccess { notice = it.message ?: "Změna je vrácená." }
                    .onFailure { error = it.message }
                load()
            }
        }
    }
}
