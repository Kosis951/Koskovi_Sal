package cz.tkkoskovi.sal

import androidx.compose.foundation.border
import androidx.compose.material.icons.rounded.NotificationsActive
import androidx.compose.material.icons.rounded.CheckCircleOutline
import androidx.compose.material.icons.rounded.Campaign
import android.Manifest
import android.content.Context
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.NotificationsActive
import androidx.compose.material.icons.rounded.EditNote
import androidx.compose.material.icons.rounded.EventNote
import androidx.compose.material.icons.rounded.TaskAlt
import androidx.compose.material.icons.rounded.EmojiPeople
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withLink
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import java.time.Instant

// --- Data (as GET /api/info on the web) ---

@Serializable
data class Announcement(
    val id: String,
    val title: String = "",
    val body: String = "",
    // "info", "schedule", "lessons", "hall" or "camp".
    val kind: String = "info",
    // "all" or "members" (signed-in people only).
    val audience: String = "all",
    val pinned: Boolean = false,
    val createdAt: String = "",
)

@Serializable
data class InfoSchedule(val title: String = "", val from: String = "", val to: String = "")

// kind: "block" or "cancelled" (a regular training).
@Serializable
data class InfoToday(val title: String = "", val kind: String = "", val start: String = "", val end: String = "")

@Serializable
data class InfoEvent(val title: String = "", val eventType: String = "", val from: String = "", val to: String = "")

// A camp, a seminar… that is coming; label: "Přihlášky jsou spuštěné",
// "Seminář"…; link: where it leads ("/soustredeni/<id>"), if anywhere.
@Serializable
data class PlannedItem(
    val title: String = "",
    val from: String = "",
    val to: String = "",
    val label: String = "",
    val isWarning: Boolean = false,
    val link: String? = null,
)

@Serializable
data class InfoOverview(
    val announcements: List<Announcement> = emptyList(),
    val canEdit: Boolean = false,
    val schedule: InfoSchedule? = null,
    val today: List<InfoToday> = emptyList(),
    val upcoming: List<InfoEvent> = emptyList(),
    // null: an older web, which has only `upcoming`.
    val planned: List<PlannedItem>? = null,
) {
    val plannedItems
        get() = planned ?: upcoming.map {
            PlannedItem(it.title, it.from, it.to, if (it.eventType == "seminar") "Seminář" else "Soustředění")
        }
}

class InfoModel(context: Context) {
    private val prefs = context.getSharedPreferences("app", Context.MODE_PRIVATE)

    var overview by mutableStateOf<InfoOverview?>(null)
        private set
    var error by mutableStateOf<String?>(null)

    // When the newest announcement the person has seen was added; on a new
    // installation only what was added in the last week is new.
    private var seen by mutableStateOf(
        prefs.getString("info.seen", null) ?: Instant.now().minusSeconds(7 * 24 * 3600).toString(),
    )

    // The number on the tab.
    val unread get() = if (Tour.isActive) 0 else overview?.announcements?.count { it.createdAt > seen } ?: 0

    suspend fun load() {
        runCatching { Api.get<InfoOverview>("/api/info") }
            .onSuccess {
                overview = it
                error = null
            }
            .onFailure { error = it.message }
    }

    fun markSeen() {
        // Not the guide's made-up ones.
        if (Tour.isActive) return
        val newest = overview?.announcements?.maxOfOrNull { it.createdAt } ?: return
        if (newest > seen) {
            seen = newest
            prefs.edit().putString("info.seen", newest).apply()
        }
    }
}

// What a new or changed announcement starts with (`id`: an existing one).
data class AnnouncementDraft(
    val id: String? = null,
    val title: String = "",
    val body: String = "",
    val kind: String = "info",
    val audience: String = "all",
    val pinned: Boolean = false,
) {
    companion object {
        // What Správa → Rozpis offers once the schedule is published.
        fun schedule(title: String) = AnnouncementDraft(
            title = "Je tu rozpis externího trenéra",
            body = listOf(title.trim(), "Podívej se, kdy máš lekci.").filter { it.isNotEmpty() }.joinToString("\n"),
            kind = "schedule",
        )
    }
}

private val announcementKinds = listOf(
    "info" to "Oznámení",
    "schedule" to "Rozpis",
    "lessons" to "Lekce",
    "hall" to "Sál",
    "camp" to "Soustředění",
)

private fun kindIcon(kind: String): ImageVector = when (kind) {
    "schedule" -> Icons.Rounded.EditNote
    "lessons" -> Icons.Rounded.EmojiPeople
    "hall" -> Icons.Rounded.CalendarMonth
    "camp" -> Icons.Rounded.EventNote
    else -> Icons.Rounded.Campaign
}

private fun range(from: String, to: String) =
    if (from == to) Dates.dayTitle(from) else "${Dates.dayTitle(from)} – ${Dates.dayTitle(to)}"

// What goes on in the club: today in the hall, the visiting trainer, what is
// coming, and announcements from the club's managers.
@Composable
fun InfoScreen(model: InfoModel, session: SessionModel) {
    val scope = rememberCoroutineScope()
    var editing by remember { mutableStateOf<AnnouncementDraft?>(null) }
    var deleting by remember { mutableStateOf<Announcement?>(null) }
    // An announcement whose notification goes out again (a reminder).
    var resending by remember { mutableStateOf<Announcement?>(null) }
    var notice by remember { mutableStateOf<String?>(null) }
    // The diary open over Info: "" the own one, else a student's couple.
    var diary by remember { mutableStateOf<Pair<String, String>?>(null) }
    val overview = model.overview
    val canEdit = session.canEditNews && overview?.canEdit == true

    diary?.let { (key, name) ->
        DiaryScreen(key.ifEmpty { null }, name.ifEmpty { "Tréninkový deník" }) { diary = null }
        return
    }

    LaunchedEffect(Unit) { model.load() }
    LaunchedEffect(overview) { model.markSeen() }

    ScreenScaffold(
        header = {
            BrandHeader("Info", "Co se děje v klubu") {
                if (canEdit) HeaderButton(Icons.Rounded.Add, "Přidat oznámení") { editing = AnnouncementDraft() }
            }
        },
        onRefresh = { model.load() },
    ) {
        notice?.let { item { NoticeBanner(it) } }
        model.error?.let { item { ErrorBanner(it) } }

        if (overview == null) return@ScreenScaffold

        item {
            Column(Modifier.tourTarget(TourTarget.Info), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                overview.schedule?.let { schedule ->
                    NowCard(kindIcon("schedule"), schedule.title, range(schedule.from, schedule.to)) { AppNavigation.open("/rozpis") }
                }
                if (overview.today.isNotEmpty()) {
                    NowCard(
                        kindIcon("hall"),
                        "Dnes v sále",
                        overview.today.joinToString("\n") {
                            "${if (it.kind == "cancelled") "Odpadá " else ""}${it.start}–${it.end} ${it.title}"
                        },
                    ) { AppNavigation.open("/") }
                }
                if (overview.schedule == null && overview.today.isEmpty()) {
                    EmptyCard(Icons.Rounded.CheckCircleOutline, "Dnes nic mimořádného", "Žádný externí trenér se teď nechystá.")
                }
                if (!Tour.isActive && Camps.mine.isNotEmpty()) {
                    SectionTitle("Moje přihlášky", Icons.Rounded.TaskAlt)
                    Camps.mine.forEach { mine -> MyCampRow(mine) { Camps.pendingRegistration = mine.token } }
                }
                if (overview.plannedItems.isNotEmpty()) SectionTitle("Plánované akce", Icons.Rounded.EventNote)
                overview.plannedItems.forEach { event ->
                    NowCard(
                        kindIcon("camp"),
                        event.title,
                        "${range(event.from, event.to)}\n${event.label}",
                        warning = event.isWarning,
                        onClick = event.link?.let { link -> { AppNavigation.open(link) } },
                    )
                }
            }
        }

        if (session.isSignedIn) {
            item { DiaryLinkCard { diary = "" to "" } }
            item { StudentsSection { student -> diary = student.key to student.name } }
        }

        if (!session.isSignedIn) {
            item { FieldNote("Některá soustředění jsou nejdřív jen pro členy TK Koškovi nebo pro přihlášené. Přihlásíš se v Účtu.") }
        }

        item { SectionTitle("Oznámení", Icons.Rounded.Campaign) }
        if (overview.announcements.isEmpty()) {
            item { EmptyCard(Icons.Rounded.Campaign, "Zatím nic", "Až správce klubu něco oznámí, najdeš to tady.") }
        }
        overview.announcements.forEach { announcement ->
            item(key = announcement.id) {
                AnnouncementCard(
                    announcement,
                    onEdit = if (!canEdit) null else ({
                        editing = AnnouncementDraft(
                            announcement.id,
                            announcement.title,
                            announcement.body,
                            announcement.kind,
                            announcement.audience,
                            announcement.pinned,
                        )
                    }),
                    onDelete = if (!canEdit) null else ({ deleting = announcement }),
                    onResend = if (!canEdit) null else ({ resending = announcement }),
                )
            }
        }

        if (Push.isAvailable && PushTopic.news !in Push.topics) {
            item { NewsPushCard() }
        }
    }

    CampSheets(session)

    editing?.let { draft ->
        AnnouncementSheet(draft, onDismiss = { editing = null }) { message ->
            notice = message
            editing = null
            scope.launch { model.load() }
        }
    }

    resending?.let { announcement ->
        ConfirmDialog(
            title = "Poslat znovu upozornění?",
            confirm = "Poslat",
            text = "„${announcement.title}“ přijde znovu jako upozornění do telefonů.",
            destructive = false,
            onDismiss = { resending = null },
        ) {
            scope.launch {
                runCatching {
                    Api.send<MessageResponse>("POST", "/api/info/${Api.segment(announcement.id)}", mapOf("action" to "notify"))
                }
                    .onSuccess { notice = it.message }
                    .onFailure { model.error = it.message }
            }
        }
    }

    deleting?.let { announcement ->
        ConfirmDialog(
            title = "Smazat oznámení?",
            confirm = "Smazat",
            text = "„${announcement.title}“ zmizí z Info všem.",
            onDismiss = { deleting = null },
        ) {
            scope.launch {
                runCatching { Api.send<MessageResponse>("DELETE", "/api/info/${Api.segment(announcement.id)}") }
                    .onSuccess { notice = it.message }
                    .onFailure { model.error = it.message }
                model.load()
            }
        }
    }
}

// One thing that goes on now; tapping it opens where it belongs.
@Composable
private fun NowCard(icon: ImageVector, title: String, text: String, warning: Boolean = false, onClick: (() -> Unit)?) {
    Card(
        modifier = if (onClick != null) Modifier.clip(RoundedCornerShape(18.dp)).clickable(onClick = onClick) else Modifier,
        padding = 14,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier.size(40.dp).clip(RoundedCornerShape(12.dp)).background(Brush.linearGradient(P.gradient)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(icon, contentDescription = null, tint = Color.White, modifier = Modifier.size(21.dp))
            }
            Spacer(Modifier.width(14.dp))
            Column(Modifier.weight(1f)) {
                Text(title, color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                if (warning) {
                    Text(text, color = P.busy.ink, fontSize = 13.sp, lineHeight = 18.sp, fontWeight = FontWeight.SemiBold)
                } else {
                    Muted(text, 13)
                }
            }
            if (onClick != null) {
                Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = P.inkSoft)
            }
        }
    }
}

@Composable
private fun AnnouncementCard(item: Announcement, onEdit: (() -> Unit)?, onDelete: (() -> Unit)?, onResend: (() -> Unit)? = null) {
    Card(
        if (item.pinned) Modifier.border(1.5.dp, P.accent, RoundedCornerShape(18.dp)) else Modifier,
    ) {
        Row(verticalAlignment = Alignment.Top) {
            Icon(kindIcon(item.kind), contentDescription = null, tint = P.accent, modifier = Modifier.size(22.dp))
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(item.title, color = P.ink, fontSize = 17.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold)
                Text(
                    listOfNotNull(
                        Dates.dateTime(item.createdAt),
                        "Připnuté".takeIf { item.pinned },
                        "Jen pro přihlášené".takeIf { item.audience == "members" },
                        "Jen TK Koškovi".takeIf { item.audience == "club" },
                    ).joinToString(" · "),
                    color = P.inkSoft,
                    fontSize = 12.sp,
                )
            }
            if (onEdit != null) {
                IconButton(onClick = onEdit, modifier = Modifier.size(36.dp)) {
                    Icon(Icons.Rounded.EditNote, contentDescription = "Upravit oznámení", tint = P.inkMuted)
                }
            }
            if (onResend != null) {
                IconButton(onClick = onResend, modifier = Modifier.size(36.dp)) {
                    Icon(Icons.Rounded.NotificationsActive, contentDescription = "Poslat znovu upozornění", tint = P.inkMuted)
                }
            }
            if (onDelete != null) {
                IconButton(onClick = onDelete, modifier = Modifier.size(36.dp)) {
                    Icon(Icons.Rounded.Delete, contentDescription = "Smazat oznámení", tint = P.inkMuted)
                }
            }
        }
        if (item.body.isNotEmpty()) {
            Text(withLinks(item.body, P.accent), color = P.inkMuted, fontSize = 15.sp, lineHeight = 21.sp)
        }
        val link = when (item.kind) {
            "schedule" -> "Otevřít rozpis" to "/rozpis"
            "lessons" -> "Otevřít lekce" to "/lekce"
            // Several camps are right above, among the planned events.
            "camp" -> Camps.camps.singleOrNull()?.let { "Přihláška na soustředění" to "/soustredeni/${it.id}" }
            "hall" -> "Otevřít kalendář" to "/"
            else -> null
        }
        link?.let { (label, path) ->
            Text(
                label,
                color = P.accent,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.clickable { AppNavigation.open(path) }.padding(vertical = 4.dp),
            )
        }
    }
}

private val webAddress = Regex("""https?://[^\s<>"]*[^\s<>".,;:!?)]""")

// Web addresses in the text open in the browser.
private fun withLinks(text: String, color: Color): AnnotatedString = buildAnnotatedString {
    var position = 0
    webAddress.findAll(text).forEach { match ->
        append(text.substring(position, match.range.first))
        withLink(LinkAnnotation.Url(match.value, TextLinkStyles(SpanStyle(color = color, fontWeight = FontWeight.SemiBold)))) {
            append(match.value)
        }
        position = match.range.last + 1
    }
    append(text.substring(position))
}

// Offers the notifications to those who do not have them.
@Composable
private fun NewsPushCard() {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) {
            scope.launch { Push.set(PushTopic.news, true) }
        } else {
            Push.message = "Upozornění jsou pro aplikaci vypnutá. Zapni je v Nastavení → Aplikace → TK Koškovi → Oznámení."
        }
    }

    Card {
        CardTitle("Chceš to vědět hned?", Icons.Rounded.NotificationsActive)
        Muted("Zapni si oznámení klubu a nový rozpis nebo důležitá zpráva ti přijde do telefonu.")
        SecondaryButton("Zapnout oznámení", enabled = !Push.busy) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !Push.hasPermission(context)) {
                permission.launch(Manifest.permission.POST_NOTIFICATIONS)
            } else {
                scope.launch { Push.set(PushTopic.news, true) }
            }
        }
        Push.message?.let { FieldNote(it) }
    }
}

// Adds an announcement or changes one.
@Composable
fun AnnouncementSheet(draft: AnnouncementDraft, onDismiss: () -> Unit, onDone: (String) -> Unit) {
    val scope = rememberCoroutineScope()
    val isNew = draft.id == null
    var title by remember { mutableStateOf(draft.title) }
    var body by remember { mutableStateOf(draft.body) }
    var kind by remember { mutableStateOf(draft.kind) }
    var audience by remember { mutableStateOf(draft.audience) }
    var pinned by remember { mutableStateOf(draft.pinned) }
    var push by remember { mutableStateOf(true) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    BrandSheet(
        title = if (isNew) "Nové oznámení" else "Upravit oznámení",
        subtitle = "Uvidí ho lidé v Info",
        onDismiss = onDismiss,
        primaryTitle = if (!isNew) "Uložit" else if (push) "Zveřejnit a upozornit" else "Zveřejnit",
        primaryEnabled = title.isNotBlank(),
        working = saving,
        onPrimary = {
            saving = true
            scope.launch {
                val payload = buildMap<String, Any?> {
                    put("audience", audience)
                    put("body", body.trim())
                    put("kind", kind)
                    put("pinned", pinned)
                    put("title", title.trim())
                    if (isNew) put("push", push)
                }
                runCatching {
                    Api.send<MessageResponse>(
                        if (isNew) "POST" else "PATCH",
                        if (draft.id == null) "/api/info" else "/api/info/${Api.segment(draft.id)}",
                        payload,
                    )
                }
                    .onSuccess { onDone(it.message ?: "Uloženo.") }
                    .onFailure { error = it.message }
                saving = false
            }
        },
    ) {
        Card {
            MenuField("Čeho se týká", announcementKinds, kind) { kind = it }
            Field("Nadpis", title, { title = it }, placeholder = "Je tu rozpis externího trenéra")
            Field("Text (nepovinné)", body, { body = it }, placeholder = "co mají lidé vědět", singleLine = false, minLines = 4)
        }
        Card {
            Text("Kdo ho uvidí", color = P.inkMuted, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
            ChoicePills(listOf("all" to "Všichni", "members" to "Přihlášení", "club" to "TK Koškovi"), audience) { audience = it }
            ToggleRow("Připnout nahoru", pinned) { pinned = it }
            if (isNew) {
                ToggleRow(
                    "Poslat upozornění",
                    push,
                    if (audience == "club") {
                        "Jen členům TK Koškovi s přihlášeným účtem a zapnutými oznámeními klubu."
                    } else if (audience == "members") {
                        "Na telefony s přihlášeným účtem a zapnutými oznámeními klubu."
                    } else {
                        "Všem, kdo mají zapnutá oznámení klubu."
                    },
                ) { push = it }
            }
        }
        error?.let { ErrorBanner(it) }
    }
}
