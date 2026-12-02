package cz.tkkoskovi.sal

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Book
import androidx.compose.material.icons.rounded.ChatBubbleOutline
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.EventNote
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material.icons.rounded.ListAlt
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable

// The couple's training diary (as diary.ts on the web): what they trained and
// how hard, the trainers' plans and notes. One diary per couple; the trainers
// the couple chose may read it and write to it.

@Serializable
data class DiaryPerson(val name: String = "", val username: String = "")

@Serializable
data class DiaryEntry(
    val author: String = "",
    val authorName: String = "",
    val coachAt: String? = null,
    val coachName: String? = null,
    val coachNote: String? = null,
    val date: String = "",
    val editors: List<String> = emptyList(),
    val id: Int = 0,
    val intensity: Int = 0,
    val isTrainer: Boolean = false,
    val kind: String = "jine",
    val minutes: Int = 0,
    val note: String = "",
    val source: String? = null,
    val style: String = "none",
)

@Serializable
data class DiaryItem(
    val date: String = "",
    val end: String = "",
    val source: String = "",
    val start: String = "",
    val title: String = "",
) {
    val minutes get() = if (start.isEmpty() || end.isEmpty()) 0 else (Dates.minutes(end) - Dates.minutes(start)).coerceAtLeast(0)
}

@Serializable
data class DiaryWeek(val lat: Double = 0.0, val minutes: Int = 0, val start: String = "", val stt: Double = 0.0, val units: Int = 0)

@Serializable
data class DiaryStats(
    val averageIntensity: Double = 0.0,
    val lat: Double = 0.0,
    val load: Int = 0,
    val minutes: Int = 0,
    val stt: Double = 0.0,
    val units: Int = 0,
    val weeks: List<DiaryWeek> = emptyList(),
) {
    val share: String?
        get() {
            val total = stt + lat
            if (total <= 0) return null
            val standard = Math.round(stt / total * 100)
            return "$standard % standard, ${100 - standard} % latina"
        }
}

@Serializable
data class DiaryCouple(val isMember: Boolean = false, val key: String = "", val name: String = "")

@Serializable
data class Diary(
    val couple: DiaryCouple = DiaryCouple(),
    val entries: List<DiaryEntry> = emptyList(),
    val stats: DiaryStats = DiaryStats(),
    val toLog: List<DiaryItem> = emptyList(),
    val upcoming: List<DiaryItem> = emptyList(),
    val trainers: List<DiaryPerson> = emptyList(),
    val trainerOptions: List<DiaryPerson> = emptyList(),
    val username: String = "",
    val message: String? = null,
)

@Serializable
data class DiaryStudent(val key: String = "", val last: String? = null, val name: String = "", val stats: DiaryStats = DiaryStats())

@Serializable
data class DiaryStudents(val students: List<DiaryStudent> = emptyList())

private val diaryKinds = listOf(
    "trenink" to "Trénink",
    "lekce" to "Lekce",
    "soutez" to "Soutěž",
    "kondice" to "Kondice",
    "plan" to "Tréninkový plán",
    "jine" to "Jiné",
)
private val diaryStyles = listOf("stt" to "Standard", "lat" to "Latina", "both" to "Obojí", "none" to "Bez tance")

private fun kindLabel(kind: String) = diaryKinds.firstOrNull { it.first == kind }?.second ?: "Jiné"
private fun styleLabel(style: String) = diaryStyles.firstOrNull { it.first == style }?.second.orEmpty()

fun diaryHours(total: Int): String {
    val hours = total / 60
    val minutes = total % 60
    return if (hours == 0) "$minutes min" else if (minutes == 0) "$hours h" else "$hours h $minutes min"
}

private val latina = Color(0xFFE2803C)

private data class DiaryDraft(
    val id: Int? = null,
    val date: String = Dates.todayKey(),
    val kind: String = "trenink",
    val style: String = "both",
    val minutes: Int = 90,
    val intensity: Int = 6,
    val note: String = "",
    val source: String? = null,
)

// Info → Tréninkový deník.
@Composable
fun DiaryLinkCard(onOpen: () -> Unit) {
    Card(Modifier.clip(RoundedCornerShape(18.dp)).clickable(onClick = onOpen), padding = 14) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier.size(40.dp).clip(RoundedCornerShape(12.dp)).background(Brush.linearGradient(P.gradient)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Rounded.Book, contentDescription = null, tint = Color.White, modifier = Modifier.size(21.dp))
            }
            Spacer(Modifier.width(14.dp))
            Column(Modifier.weight(1f)) {
                Text("Tréninkový deník", color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                Text("Tréninky, lekce a zátěž vašeho páru", color = P.inkMuted, fontSize = 13.sp)
            }
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = P.inkSoft)
        }
    }
}

// Info → Žáci: the couples who let the trainer see their diary.
@Composable
fun StudentsSection(onOpen: (DiaryStudent) -> Unit) {
    var students by remember { mutableStateOf<List<DiaryStudent>?>(null) }
    LaunchedEffect(Unit) {
        students = runCatching { Api.get<DiaryStudents>("/api/denik/zaci").students }.getOrNull() ?: students
    }
    val list = students ?: return
    if (list.isEmpty()) return

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        SectionTitle("Žáci", Icons.Rounded.Groups)
        list.forEach { student ->
            Card(Modifier.clip(RoundedCornerShape(18.dp)).clickable { onOpen(student) }, padding = 14) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(student.name, color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                        Text(
                            listOfNotNull(
                                "4 týdny: ${student.stats.units}× · ${diaryHours(student.stats.minutes)}",
                                student.stats.share,
                                student.last?.let { "naposledy ${Dates.shortDay(it)}" },
                            ).joinToString(" · "),
                            color = P.inkMuted,
                            fontSize = 13.sp,
                        )
                    }
                    Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = P.inkSoft)
                }
            }
        }
    }
}

// The diary itself: the own couple's (coupleKey null) or a student's.
@Composable
fun DiaryScreen(coupleKey: String?, title: String, onBack: () -> Unit) {
    val scope = rememberCoroutineScope()
    var diary by remember { mutableStateOf<Diary?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var notice by remember { mutableStateOf<String?>(null) }
    var draft by remember { mutableStateOf<DiaryDraft?>(null) }
    var coaching by remember { mutableStateOf<DiaryEntry?>(null) }
    var deleting by remember { mutableStateOf<DiaryEntry?>(null) }
    var choosing by remember { mutableStateOf(false) }
    val par = coupleKey?.let { "?par=${Api.segment(it)}" }.orEmpty()

    suspend fun load() {
        runCatching { Api.get<Diary>("/api/denik$par") }
            .onSuccess {
                diary = it
                error = null
            }
            .onFailure { error = it.message }
    }

    // Saves and takes the diary the answer brings.
    suspend fun send(method: String, path: String, body: Map<String, Any?>?): Boolean =
        runCatching { Api.send<Diary>(method, path, body) }
            .onSuccess {
                diary = it
                notice = it.message
                error = null
            }
            .onFailure { error = it.message }
            .isSuccess

    LaunchedEffect(coupleKey) { load() }
    BackHandler(onBack = onBack)

    ScreenScaffold(
        header = {
            SubHeader(diary?.couple?.name?.takeIf { coupleKey != null } ?: title, if (coupleKey == null) diary?.couple?.name else "Deník žáků", onBack)
        },
        onRefresh = { load() },
    ) {
        notice?.let { item { NoticeBanner(it) } }
        val current = diary
        if (current == null) {
            item {
                if (error != null) EmptyCard(Icons.Rounded.Groups, "Deník je pro pár", error.orEmpty())
                else ListState(loading = true, error = null, empty = true, emptyText = "")
            }
            return@ScreenScaffold
        }
        error?.let { item { ErrorBanner(it) } }

        val isMember = current.couple.isMember
        val notes = current.entries.filter { !it.coachNote.isNullOrBlank() }

        if (notes.isNotEmpty()) {
            item {
                Card {
                    CardTitle("Od trenérů", Icons.Rounded.ChatBubbleOutline)
                    notes.take(4).forEach { entry -> CoachNote(entry) }
                }
            }
        }

        item { StatsCard(current.stats) }

        item {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                PrimaryButton(if (isMember) "Zapsat trénink" else "Přidat záznam", Modifier.weight(1f), icon = Icons.Rounded.Add) {
                    draft = if (isMember) DiaryDraft() else DiaryDraft(kind = "plan", minutes = 0, intensity = 0)
                }
                SecondaryButton("Plán", Modifier.width(120.dp), icon = Icons.Rounded.ListAlt) {
                    draft = DiaryDraft(kind = "plan", minutes = 0, intensity = 0, style = "both")
                }
            }
        }

        if (isMember && current.toLog.isNotEmpty()) {
            item {
                Card {
                    CardTitle("Zapsat do deníku", Icons.Rounded.EventNote)
                    current.toLog.forEach { item ->
                        ItemRow(item, action = "Zapsat") {
                            draft = DiaryDraft(
                                date = item.date,
                                kind = if (item.title.startsWith("Lekce")) "lekce" else "trenink",
                                minutes = item.minutes.takeIf { it > 0 } ?: 60,
                                note = item.title,
                                source = item.source,
                            )
                        }
                    }
                }
            }
        }

        if (current.upcoming.isNotEmpty()) {
            item {
                Card {
                    CardTitle("Co nás čeká", Icons.Rounded.EventNote)
                    current.upcoming.forEach { item -> ItemRow(item, action = null) {} }
                }
            }
        }

        if (isMember) {
            item {
                Card(Modifier.clip(RoundedCornerShape(18.dp)).clickable { choosing = true }, padding = 14) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Rounded.Person, contentDescription = null, tint = P.accent, modifier = Modifier.size(21.dp))
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text("Trenéři", color = P.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                            Text(
                                current.trainers.joinToString(", ") { it.name }.ifEmpty { "Deník zatím nevidí žádný trenér" },
                                color = P.inkMuted,
                                fontSize = 13.sp,
                            )
                        }
                        Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = P.inkSoft)
                    }
                }
            }
        }

        if (current.entries.isEmpty()) {
            item { EmptyCard(Icons.Rounded.Book, "Zatím žádný záznam", "Zapiš první trénink tlačítkem nahoře.") }
        }

        current.entries.groupBy { Dates.weekStart(it.date) }.forEach { (week, entries) ->
            item(key = "week-$week") { SectionTitle("Týden od ${Dates.shortDay(week)}") }
            entries.forEach { entry ->
                item(key = "entry-${entry.id}") {
                    val isOwn = entry.author.equals(current.username, ignoreCase = true)
                    val canEdit = if (isMember) !entry.isTrainer else isOwn
                    EntryCard(
                        entry,
                        onEdit = if (canEdit) ({
                            draft = DiaryDraft(entry.id, entry.date, entry.kind, entry.style, entry.minutes, entry.intensity, entry.note)
                        }) else null,
                        onCoach = if (!isMember && !isOwn) ({ coaching = entry }) else null,
                        onDelete = if (canEdit && (isOwn || isMember)) ({ deleting = entry }) else null,
                    )
                }
            }
        }
    }

    draft?.let { value ->
        DiaryEditor(value, isMember = diary?.couple?.isMember ?: true, onDismiss = { draft = null }) { body ->
            val entry = mapOf(
                "date" to body.date,
                "intensity" to body.intensity,
                "kind" to body.kind,
                "minutes" to body.minutes,
                "note" to body.note,
                "style" to body.style,
                "source" to body.source,
            )
            scope.launch {
                val payload = mapOf("entry" to entry, "par" to coupleKey)
                val ok = if (body.id == null) send("POST", "/api/denik", payload) else send("PUT", "/api/denik/${body.id}", payload)
                if (ok) draft = null
            }
        }
    }

    coaching?.let { entry ->
        CoachSheet(entry, onDismiss = { coaching = null }) { text ->
            scope.launch {
                if (send("PUT", "/api/denik/${entry.id}", mapOf("coachNote" to text, "par" to coupleKey))) coaching = null
            }
        }
    }

    if (choosing) {
        diary?.let { current ->
            TrainersSheet(current, onDismiss = { choosing = false }) { chosen ->
                scope.launch {
                    if (send("PUT", "/api/denik/treneri", mapOf("trainers" to chosen))) choosing = false
                }
            }
        }
    }

    deleting?.let { entry ->
        ConfirmDialog(
            title = "Smazat záznam?",
            confirm = "Smazat",
            text = "${kindLabel(entry.kind)} z ${Dates.shortDay(entry.date)} zmizí z deníku.",
            onDismiss = { deleting = null },
        ) {
            scope.launch { send("DELETE", "/api/denik/${entry.id}$par", null) }
        }
    }
}

@Composable
private fun CoachNote(entry: DiaryEntry) {
    Column(
        Modifier
            .fillMaxWidth()
            .padding(top = 8.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(P.training.background)
            .padding(horizontal = 12.dp, vertical = 9.dp),
    ) {
        Text(
            "${entry.coachName ?: "Trenér"} · ${Dates.shortDay(entry.date)}",
            color = P.training.ink,
            fontSize = 12.sp,
            fontWeight = FontWeight.Bold,
        )
        Text(entry.coachNote.orEmpty(), color = P.training.ink, fontSize = 14.sp, lineHeight = 19.sp)
    }
}

@Composable
private fun StatsCard(stats: DiaryStats) {
    Card {
        CardTitle("Poslední 4 týdny")
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Metric("Čas", diaryHours(stats.minutes), Modifier.weight(1f))
            Metric("Jednotek", "${stats.units}", Modifier.weight(1f))
            Metric("Náročnost", if (stats.averageIntensity > 0) String.format(Dates.czech, "%.1f", stats.averageIntensity) else "–", Modifier.weight(1f))
        }
        val total = stats.stt + stats.lat
        if (total > 0) {
            Row(
                Modifier.fillMaxWidth().padding(top = 12.dp).height(10.dp).clip(RoundedCornerShape(5.dp)).background(P.subtle),
            ) {
                if (stats.stt > 0) Box(Modifier.weight(stats.stt.toFloat()).height(10.dp).background(P.accent))
                if (stats.lat > 0) Box(Modifier.weight(stats.lat.toFloat()).height(10.dp).background(latina))
            }
            Text(stats.share.orEmpty(), color = P.inkMuted, fontSize = 12.sp, modifier = Modifier.padding(top = 4.dp))
        }
        if (stats.weeks.isNotEmpty()) {
            val most = maxOf(60, stats.weeks.maxOf { it.minutes })
            Row(
                Modifier.fillMaxWidth().padding(top = 12.dp).height(90.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.Bottom,
            ) {
                stats.weeks.forEach { week ->
                    val other = (week.minutes - week.stt - week.lat).coerceAtLeast(0.0)
                    Column(Modifier.weight(1f).height(90.dp).clip(RoundedCornerShape(5.dp)).background(P.subtle), verticalArrangement = Arrangement.Bottom) {
                        if (week.lat > 0) Box(Modifier.fillMaxWidth().height((90 * week.lat / most).dp).background(latina))
                        if (week.stt > 0) Box(Modifier.fillMaxWidth().height((90 * week.stt / most).dp).background(P.accent))
                        if (other > 0) Box(Modifier.fillMaxWidth().height((90 * other / most).dp).background(P.inkSoft))
                    }
                }
            }
        }
    }
}

@Composable
private fun Metric(label: String, value: String, modifier: Modifier) {
    Column(modifier.clip(RoundedCornerShape(10.dp)).background(P.subtle).padding(horizontal = 10.dp, vertical = 8.dp)) {
        Text(label, color = P.inkMuted, fontSize = 11.sp)
        Text(value, color = P.ink, fontSize = 17.sp, fontWeight = FontWeight.ExtraBold)
    }
}

@Composable
private fun ItemRow(item: DiaryItem, action: String?, onClick: () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(item.title, color = P.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
            Text(
                listOf(Dates.shortDay(item.date), if (item.start.isNotEmpty()) "${item.start}–${item.end}" else "").filter { it.isNotEmpty() }.joinToString(" · "),
                color = P.inkMuted,
                fontSize = 12.sp,
            )
        }
        if (action != null) {
            Text(
                action,
                color = P.accent,
                fontSize = 14.sp,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.clip(RoundedCornerShape(8.dp)).clickable(onClick = onClick).padding(8.dp),
            )
        }
    }
}

@Composable
private fun EntryCard(entry: DiaryEntry, onEdit: (() -> Unit)?, onCoach: (() -> Unit)?, onDelete: (() -> Unit)?) {
    val isPlan = entry.kind == "plan"
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(if (isPlan) P.training.background else P.surface)
            .padding(14.dp),
    ) {
        Row(verticalAlignment = Alignment.Top) {
            Column(Modifier.weight(1f)) {
                Text(kindLabel(entry.kind), color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                Text(
                    listOf(
                        dayTitleCapital(entry.date),
                        if (entry.minutes > 0) diaryHours(entry.minutes) else "",
                        if (entry.style != "none") styleLabel(entry.style) else "",
                        if (entry.intensity > 0) "náročnost ${entry.intensity}/10" else "",
                    ).filter { it.isNotEmpty() }.joinToString(" · "),
                    color = P.inkMuted,
                    fontSize = 12.sp,
                )
            }
            if (onCoach != null) {
                IconButton(onClick = onCoach) { Icon(Icons.Rounded.ChatBubbleOutline, "Poznámka trenéra", tint = P.accent) }
            }
            if (onEdit != null) {
                IconButton(onClick = onEdit) { Icon(Icons.Rounded.Edit, "Upravit", tint = P.inkSoft) }
            }
            if (onDelete != null) {
                IconButton(onClick = onDelete) { Icon(Icons.Rounded.Delete, "Smazat", tint = P.inkSoft) }
            }
        }
        if (entry.note.isNotBlank()) {
            Text(entry.note, color = P.ink, fontSize = 14.sp, lineHeight = 20.sp, modifier = Modifier.padding(top = 6.dp))
        }
        Text(
            "Zapsal/a ${entry.authorName}" + if (entry.editors.isNotEmpty()) " · doplnil/a ${entry.editors.joinToString(", ")}" else "",
            color = P.inkSoft,
            fontSize = 12.sp,
            modifier = Modifier.padding(top = 6.dp),
        )
        if (!entry.coachNote.isNullOrBlank()) {
            Column(
                Modifier
                    .fillMaxWidth()
                    .padding(top = 10.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(if (isPlan) P.surface else P.training.background)
                    .padding(horizontal = 12.dp, vertical = 9.dp),
            ) {
                Text("Poznámka trenéra · ${entry.coachName.orEmpty()}", color = P.training.ink, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                Text(entry.coachNote, color = P.training.ink, fontSize = 14.sp, lineHeight = 19.sp)
            }
        }
    }
}

@Composable
private fun DiaryEditor(start: DiaryDraft, isMember: Boolean, onDismiss: () -> Unit, onSave: (DiaryDraft) -> Unit) {
    var value by remember { mutableStateOf(start) }
    var minutes by remember { mutableStateOf(if (start.minutes > 0) start.minutes.toString() else "") }
    val kinds = if (isMember) diaryKinds else diaryKinds.filter { it.first == "plan" || it.first == "jine" || it.first == "kondice" }

    BrandSheet(
        title = if (value.id == null) "Nový záznam" else "Upravit záznam",
        subtitle = "Tréninkový deník",
        onDismiss = onDismiss,
        primaryTitle = "Uložit",
        onPrimary = { onSave(value.copy(minutes = minutes.toIntOrNull() ?: 0)) },
    ) {
        Card {
            Text("Co to bylo", color = P.inkMuted, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
            DiaryChips(kinds, value.kind) { value = value.copy(kind = it) }
            Spacer(Modifier.height(12.dp))
            DateField("Den", value.date) { value = value.copy(date = it) }
            Spacer(Modifier.height(12.dp))
            Text("Tanec", color = P.inkMuted, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
            DiaryChips(diaryStyles, value.style) { value = value.copy(style = it) }
            Spacer(Modifier.height(12.dp))
            Field("Délka v minutách", minutes, { text -> minutes = text.filter { it.isDigit() }.take(3) }, keyboard = KeyboardType.Number)
            Spacer(Modifier.height(12.dp))
            Text("Náročnost ${if (value.intensity > 0) "${value.intensity}/10" else "(nevyplněno)"}", color = P.inkMuted, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
            DiaryChips((1..10).map { "$it" to "$it" }, "${value.intensity}") { picked ->
                value = value.copy(intensity = if (picked == "${value.intensity}") 0 else picked.toInt())
            }
            Spacer(Modifier.height(12.dp))
            Field("Poznámka", value.note, { value = value.copy(note = it.take(3000)) }, singleLine = false, minLines = 4)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun DiaryChips(
    options: List<Pair<String, String>>,
    selected: String,
    isOn: ((String) -> Boolean)? = null,
    onSelect: (String) -> Unit,
) {
    FlowRow(
        Modifier.fillMaxWidth().padding(top = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        options.forEach { (key, label) ->
            val on = isOn?.invoke(key) ?: (key == selected)
            Text(
                label,
                color = if (on) Color.White else P.ink,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier
                    .clip(RoundedCornerShape(50))
                    .background(if (on) P.accent else P.subtle)
                    .clickable { onSelect(key) }
                    .padding(horizontal = 13.dp, vertical = 8.dp),
            )
        }
    }
}

@Composable
private fun CoachSheet(entry: DiaryEntry, onDismiss: () -> Unit, onSave: (String) -> Unit) {
    var text by remember { mutableStateOf(entry.coachNote.orEmpty()) }
    BrandSheet(
        title = "Poznámka trenéra",
        subtitle = "${kindLabel(entry.kind)} · ${Dates.shortDay(entry.date)}",
        onDismiss = onDismiss,
        primaryTitle = "Uložit",
        onPrimary = { onSave(text) },
    ) {
        Card {
            if (entry.note.isNotBlank()) {
                Text(entry.note, color = P.inkMuted, fontSize = 14.sp)
                Spacer(Modifier.height(12.dp))
            }
            Field("Poznámka pro pár", text, { text = it.take(3000) }, singleLine = false, minLines = 5)
            FieldNote("Pár ji uvidí u záznamu a nahoře v deníku v části Od trenérů.")
        }
    }
}

@Composable
private fun TrainersSheet(diary: Diary, onDismiss: () -> Unit, onSave: (List<String>) -> Unit) {
    var chosen by remember { mutableStateOf(diary.trainers.map { it.username.lowercase() }.toSet()) }
    BrandSheet(
        title = "Trenéři",
        subtitle = "Kdo vidí váš deník",
        onDismiss = onDismiss,
        primaryTitle = "Uložit",
        onPrimary = { onSave(chosen.toList()) },
    ) {
        Card {
            FieldNote("Vybraní trenéři uvidí váš deník a můžou do něj psát, třeba tréninkový plán.")
            if (diary.trainerOptions.isEmpty()) FieldNote("Zatím tu není žádný trenér s účtem.")
            DiaryChips(
                diary.trainerOptions.map { it.username.lowercase() to it.name },
                "",
                isOn = { it in chosen },
            ) { key -> chosen = if (key in chosen) chosen - key else chosen + key }
            if (chosen.isNotEmpty()) {
                Text(
                    "Vybráno: " + diary.trainerOptions.filter { it.username.lowercase() in chosen }.joinToString(", ") { it.name },
                    color = P.ink,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.padding(top = 10.dp),
                )
            }
        }
    }
}
