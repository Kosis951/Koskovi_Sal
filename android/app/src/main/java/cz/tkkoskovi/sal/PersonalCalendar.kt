package cz.tkkoskovi.sal

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material3.Icon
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.EmojiEvents
import androidx.compose.material.icons.rounded.EmojiPeople
import androidx.compose.material.icons.rounded.EventAvailable
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material3.IconButton
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.style.TextAlign
import kotlinx.serialization.Serializable

// What is the person's own in the hall's calendar: lessons, camps,
// competitions and the events they added (GET /api/kalendar).
@Serializable
data class PersonalItem(
    val id: String,
    // "lesson", "camp", "competition" or "event"
    val kind: String = "event",
    val title: String = "",
    val place: String = "",
    val dateFrom: String = "",
    val dateTo: String = "",
    // Missing for whole days.
    val start: String? = null,
    val end: String? = null,
    // Added by people: can be taken out again.
    val eventId: Int? = null,
    val link: String? = null,
    val people: List<String> = emptyList(),
) {
    val time
        get() = if (start != null && end != null) "$start–$end" else if (dateFrom == dateTo) "celý den" else campRange(dateFrom, dateTo)

    val icon: ImageVector
        get() = when (kind) {
            "lesson" -> Icons.Rounded.EmojiPeople
            "camp" -> Icons.Rounded.Groups
            "competition" -> Icons.Rounded.EmojiEvents
            else -> Icons.Rounded.Star
        }
}

@Serializable
data class PersonalCalendarResponse(val canAdd: Boolean = false, val url: String? = null, val items: List<PersonalItem> = emptyList())

// An event from outside the hall, there once for all who go.
@Serializable
data class SharedCalendarEvent(
    val id: Int,
    val title: String = "",
    val place: String = "",
    val dateFrom: String = "",
    val dateTo: String = "",
    val start: String? = null,
    val mine: Boolean = false,
    val people: List<String> = emptyList(),
) {
    val detail get() = listOf(campRange(dateFrom, dateTo), start.orEmpty(), place).filter { it.isNotEmpty() }.joinToString(" · ")
}

@Serializable
data class SharedEventsResponse(val events: List<SharedCalendarEvent> = emptyList(), val message: String? = null)

// Who comes to one training; the names only for trainers and managers.
@Serializable
data class AttendanceNames(val coming: List<String> = emptyList(), val notComing: List<String> = emptyList())

@Serializable
data class TrainingAttendance(
    val coming: Int = 0,
    val notComing: Int = 0,
    val mine: Boolean? = null,
    val names: AttendanceNames? = null,
)

@Serializable
data class AttendanceResponse(val canAnswer: Boolean = false, val items: Map<String, TrainingAttendance> = emptyMap())

object PersonalCalendar {
    var items by mutableStateOf<List<PersonalItem>>(emptyList())
        private set
    // null: nobody signed in, or an older web.
    var url by mutableStateOf<String?>(null)
        private set
    var canAdd by mutableStateOf(false)
        private set
    var attendance by mutableStateOf<Map<String, TrainingAttendance>>(emptyMap())
        private set
    var canAnswer by mutableStateOf(false)
        private set
    var events by mutableStateOf<List<SharedCalendarEvent>>(emptyList())
        private set

    suspend fun load(isSignedIn: Boolean) {
        if (!isSignedIn || Tour.isActive) {
            items = emptyList()
            url = null
            canAdd = false
            attendance = emptyMap()
            canAnswer = false
            events = emptyList()
            return
        }
        runCatching { Api.get<PersonalCalendarResponse>("/api/kalendar") }.onSuccess {
            items = it.items
            url = it.url
            canAdd = it.canAdd
        }
        runCatching { Api.get<AttendanceResponse>("/api/dochazka") }.onSuccess(::applyAttendance)
    }

    private fun applyAttendance(loaded: AttendanceResponse) {
        attendance = loaded.items
        canAnswer = loaded.canAnswer
    }

    fun items(day: String) = items.filter { it.dateFrom <= day && day <= it.dateTo }

    // null takes the answer back.
    suspend fun answer(bookingId: String, coming: Boolean?) {
        applyAttendance(Api.send("POST", "/api/dochazka", mapOf("bookingId" to bookingId, "coming" to coming)))
    }

    suspend fun loadEvents() {
        runCatching { Api.get<SharedEventsResponse>("/api/kalendar/akce") }.onSuccess { events = it.events }
    }

    // "POST" adds an event or goes to one, "DELETE" takes it out.
    suspend fun change(method: String, body: Map<String, Any?>): String {
        val answer = Api.send<SharedEventsResponse>(method, "/api/kalendar/akce", body)
        events = answer.events
        load(true)
        return answer.message ?: "Uloženo."
    }
}

// Under the calendar: the person's own things on the selected day. Nobody
// else sees them here.
@Composable
fun PersonalDayCard(day: String, onNotice: (String) -> Unit) {
    val url = PersonalCalendar.url ?: return
    val scope = rememberCoroutineScope()
    val uri = LocalUriHandler.current
    val items = PersonalCalendar.items(day)
    var adding by remember { mutableStateOf(false) }
    var phone by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    Card {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Moje v tento den", color = P.ink, fontSize = 17.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            if (PersonalCalendar.canAdd) {
                Text(
                    "+ Přidat akci",
                    color = P.accent,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.clickable { adding = true }.padding(vertical = 6.dp),
                )
            }
        }
        items.forEach { item ->
            val web = item.link?.takeIf { it.startsWith("http") }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    Modifier.size(36.dp).clip(RoundedCornerShape(10.dp)).background(P.mine),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(item.icon, contentDescription = null, tint = Color.White, modifier = Modifier.size(20.dp))
                }
                Spacer(Modifier.width(12.dp))
                Column(
                    Modifier.weight(1f).clickable(enabled = web != null) { runCatching { uri.openUri(web.orEmpty()) } },
                ) {
                    Text(item.title, color = P.ink, fontSize = 16.sp, lineHeight = 21.sp, fontWeight = FontWeight.SemiBold)
                    Muted(listOf(item.time, item.place).filter { it.isNotEmpty() }.joinToString(" · "))
                    if (item.people.isNotEmpty()) Muted(item.people.joinToString(", "), 12)
                }
                item.eventId?.let { eventId ->
                    IconButton(onClick = {
                        scope.launch {
                            runCatching { PersonalCalendar.change("DELETE", mapOf("eventId" to eventId)) }
                                .onSuccess {
                                    error = null
                                    onNotice(it)
                                }
                                .onFailure { error = it.message }
                        }
                    }) {
                        Icon(Icons.Rounded.Close, contentDescription = "Odebrat z mého kalendáře: ${item.title}", tint = P.inkMuted)
                    }
                }
            }
        }
        error?.let { ErrorBanner(it) }
        // An empty day takes two lines only: the hall's day is below.
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (items.isEmpty()) {
                Muted("Nic tu nemáš.", 13)
                Spacer(Modifier.weight(1f))
            }
            Text(
                "Mít to i v kalendáři telefonu",
                color = P.accent,
                fontSize = if (items.isEmpty()) 13.sp else 15.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.clickable { phone = true }.padding(vertical = 4.dp),
            )
        }
    }

    if (adding) {
        PersonalEventSheet(maxOf(day, Dates.todayKey()), onDismiss = { adding = false }) {
            adding = false
            onNotice(it)
        }
    }
    if (phone) PhoneCalendarSheet(url) { phone = false }
}

// Going to an event somebody added already, or adding another one.
@Composable
private fun PersonalEventSheet(day: String, onDismiss: () -> Unit, onDone: (String) -> Unit) {
    val scope = rememberCoroutineScope()
    var title by remember { mutableStateOf("") }
    var place by remember { mutableStateOf("") }
    var from by remember { mutableStateOf(day) }
    var to by remember { mutableStateOf(day) }
    var hasTime by remember { mutableStateOf(false) }
    var start by remember { mutableStateOf("10:00") }
    var end by remember { mutableStateOf("12:00") }
    var working by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val others = PersonalCalendar.events.filter { !it.mine }

    LaunchedEffect(Unit) { PersonalCalendar.loadEvents() }

    fun save(body: Map<String, Any?>) {
        working = true
        scope.launch {
            runCatching { PersonalCalendar.change("POST", body) }
                .onSuccess { onDone(it) }
                .onFailure { error = it.message }
            working = false
        }
    }

    BrandSheet(
        title = "Přidat svoji akci",
        subtitle = "Do mého kalendáře",
        onDismiss = onDismiss,
        primaryTitle = "Přidat do mého kalendáře",
        primaryEnabled = title.isNotBlank(),
        working = working,
        onPrimary = {
            val times = if (from == to && hasTime) mapOf("start" to start, "end" to end) else emptyMap()
            save(mapOf("dateFrom" to from, "dateTo" to to, "place" to place.trim(), "title" to title.trim()) + times)
        },
    ) {
        if (others.isNotEmpty()) {
            Card {
                CardTitle("Už někdo přidal")
                others.forEach { event ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(event.title, color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                            Muted(event.detail)
                            Muted(event.people.joinToString(", "), 12)
                        }
                        Text(
                            "Jdu taky",
                            color = P.accent,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.clickable(enabled = !working) { save(mapOf("eventId" to event.id)) }.padding(10.dp),
                        )
                    }
                }
            }
        }
        Card {
            Field("Název", title, { title = it.take(80) }, placeholder = "Soutěž, workshop…")
            Field("Místo (nepovinné)", place, { place = it.take(80) }, placeholder = "město nebo sál")
            DateField("Od", from) {
                // A one-day event stays one; the end never comes first.
                if (from == to || to < it) to = it
                from = it
            }
            DateField("Do", to) { to = maxOf(it, from) }
            if (from == to) {
                ToggleRow("Zadat čas", hasTime, "Bez něj je akce na celý den.") { hasTime = it }
                if (hasTime) {
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        TimePicker("Začátek", start, Modifier.weight(1f)) { start = it }
                        TimePicker("Konec", end, Modifier.weight(1f)) { end = it }
                    }
                }
            }
        }
        FieldNote("Akci i to, kdo na ni jde, uvidí členové klubu, aby se mohli přidat. Soutěže z ČSTS přidáš jedním klepnutím v Info → Soutěže.")
        error?.let { ErrorBanner(it) }
    }
}

// Subscribing to the person's calendar in the phone.
@Composable
private fun PhoneCalendarSheet(url: String, onDismiss: () -> Unit) {
    val uri = LocalUriHandler.current
    val clipboard = LocalClipboardManager.current
    var copied by remember { mutableStateOf(false) }

    BrandSheet(title = "Kalendář v telefonu", subtitle = "Lekce, soustředění a soutěže", onDismiss = onDismiss) {
        Card {
            Text(
                "Tvoje lekce, soustředění, soutěže a přidané akce se ukážou v Kalendáři Google a samy se obnovují.",
                color = P.ink,
                fontSize = 15.sp,
                lineHeight = 21.sp,
            )
            PrimaryButton("Přidat do Kalendáře Google", icon = Icons.Rounded.EventAvailable) {
                runCatching { uri.openUri(googleCalendar(url)) }
            }
            SecondaryButton(if (copied) "Zkopírováno" else "Zkopírovat odkaz", icon = Icons.Rounded.ContentCopy) {
                clipboard.setText(AnnotatedString(url))
                copied = true
            }
            FieldNote("Google obnovuje kalendář jednou za pár hodin. Odkaz je jen tvůj, nikomu ho neposílej.")
        }
    }
}

// Google Calendar subscribes to the link (webcal).
fun googleCalendar(url: String) =
    "https://calendar.google.com/calendar/r?cid=" + java.net.URLEncoder.encode(url.replace("https://", "webcal://"), "UTF-8")

// In a training's detail: Přijdu / Nepřijdu and how many come. Trainers and
// managers also see who.
@Composable
fun TrainingAttendanceCard(booking: Booking) {
    val scope = rememberCoroutineScope()
    val today = Dates.todayKey()
    val ended = booking.date < today || (booking.date == today && booking.end <= Dates.nowTime())
    val item = PersonalCalendar.attendance[booking.id]
    val canAnswer = PersonalCalendar.canAnswer && !ended
    var working by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    if (!canAnswer && item == null) return

    Card {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(if (ended) "Docházka" else "Přijdeš?", color = P.ink, fontSize = 17.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            if (item != null && item.coming + item.notComing > 0) {
                Muted("${if (ended) "přišlo" else "přijde"} ${item.coming}" + if (item.notComing > 0) ", ne ${item.notComing}" else "")
            }
        }
        if (canAnswer) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(
                    Triple(true, "Přijdu", Icons.Rounded.Check),
                    Triple(false, "Nepřijdu", Icons.Rounded.Close),
                ).forEach { (coming, label, icon) ->
                    val on = item?.mine == coming
                    val style = if (coming) P.free else P.busy
                    val shape = RoundedCornerShape(50)
                    Row(
                        Modifier
                            .weight(1f)
                            .heightIn(min = 44.dp)
                            .clip(shape)
                            .background(if (on) style.background else P.subtle)
                            .border(if (on) 1.5.dp else 1.dp, if (on) style.line else P.line, shape)
                            .clickable(enabled = !working) {
                                working = true
                                scope.launch {
                                    runCatching { PersonalCalendar.answer(booking.id, if (on) null else coming) }
                                        .onSuccess { error = null }
                                        .onFailure { error = it.message }
                                    working = false
                                }
                            },
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        val color = if (on) style.ink else P.ink
                        Icon(icon, contentDescription = null, tint = color, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(label, color = color, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
                    }
                }
            }
        }
        item?.names?.let { names ->
            if (names.coming.isNotEmpty()) Muted("Přijde: ${names.coming.joinToString(", ")}")
            if (names.notComing.isNotEmpty()) Muted("Nepřijde: ${names.notComing.joinToString(", ")}")
        }
        error?.let { ErrorBanner(it) }
    }
}
