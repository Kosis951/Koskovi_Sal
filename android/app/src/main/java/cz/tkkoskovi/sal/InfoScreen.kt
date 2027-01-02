package cz.tkkoskovi.sal

import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.border
import androidx.compose.material.icons.rounded.NotificationsActive
import androidx.compose.material.icons.rounded.CheckCircleOutline
import androidx.compose.material.icons.rounded.Campaign
import android.Manifest
import android.content.Context
import android.net.Uri
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.HowToVote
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
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.NotificationsActive
import androidx.compose.material.icons.rounded.EditNote
import androidx.compose.material.icons.rounded.EventNote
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
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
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
    // A vote under it ("Přijdu / Nepřijdu"…).
    val poll: AnnouncementPoll? = null,
    // A button under it that opens a web page.
    val link: AnnouncementLink? = null,
    // With the kind "lessons": whose lessons it opens (null: the trainers).
    val trainer: TrainerInfo? = null,
)

@Serializable
data class AnnouncementLink(val label: String = "", val url: String = "")

// counts: how many chose each option; mine: the person's own answer;
// voters: who answered what (only for those who write announcements).
@Serializable
data class AnnouncementPoll(
    val options: List<String> = emptyList(),
    val counts: List<Int> = emptyList(),
    val mine: Int? = null,
    val voters: List<PollVoter>? = null,
    // Interest in lessons: the most one may want (answer index + 1 lessons),
    // and all of them together.
    val lessons: Int? = null,
    val totalLessons: Int? = null,
    // Partners share one interest: how many people have it (a couple is two),
    // and the name of the viewer's partner.
    val people: Int? = null,
    val partner: String? = null,
    // No more answers.
    val closed: Boolean = false,
    // With `lessons`: the days the trainer comes ("2027-01-15") and when the
    // viewer can come ("2027-01-15:am", ":pm"; empty: any time).
    val days: List<String>? = null,
    val myTimes: List<String>? = null,
)

// "1 lekce", "3 lekce", "5 lekcí"
fun lessonsText(count: Int) = "$count ${if (count >= 5 || count == 0) "lekcí" else "lekce"}"

@Serializable
data class PollVoter(val choice: Int = 0, val name: String = "", val times: List<String>? = null)

@Serializable
data class PollResponse(val message: String? = null, val poll: AnnouncementPoll? = null)

private val pollPresets = listOf(
    listOf("Přijdu", "Nepřijdu"),
    listOf("Ano", "Ne"),
    listOf("Přijdu", "Možná", "Nepřijdu"),
)

@Serializable
data class InfoSchedule(
    val title: String = "",
    val from: String = "",
    val to: String = "",
    // People can sign up for its free times.
    val signup: Boolean = false,
)

// kind: "block" or "cancelled" (a regular training).
@Serializable
data class InfoToday(val title: String = "", val kind: String = "", val start: String = "", val end: String = "")

@Serializable
data class InfoEvent(val title: String = "", val eventType: String = "", val from: String = "", val to: String = "")

// A camp, a seminar… that is coming; label: "Přihlášky jsou spuštěné",
// "Seminář"…; link: where it leads ("/soustredeni/<id>",
// "/soustredeni/<id>/rozpis"), if anywhere.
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
    // This web takes links in announcements (false: an older one).
    val links: Boolean = false,
    // Whose lessons an announcement can open; only for those who write them.
    val trainers: List<TrainerInfo> = emptyList(),
) {
    val plannedItems
        get() = planned ?: upcoming.map {
            PlannedItem(it.title, it.from, it.to, if (it.eventType == "seminar") "Seminář" else "Soustředění")
        }
}

class InfoModel(context: Context) {
    companion object {
        // An older web would drop an announcement's link: no field for it.
        var knowsLinks by mutableStateOf(false)
            private set

        // None: also an older web, which does not take a trainer.
        var trainers by mutableStateOf<List<TrainerInfo>>(emptyList())
            private set
    }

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
        // `odkaz`: links in announcements come as such, not in the text.
        runCatching { Api.get<InfoOverview>("/api/info?odkaz=1") }
            .onSuccess {
                overview = it
                knowsLinks = it.links
                trainers = it.trainers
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
    // The vote's options; null: none.
    val poll: List<String>? = null,
    // Interest in lessons instead: the most one may want.
    val pollLessons: Int? = null,
    // A button that opens a web page.
    val link: AnnouncementLink? = null,
    // Whose lessons it opens (the account; empty: the trainers).
    val trainer: String = "",
    // The days the trainer comes, so that people can say when they can.
    val pollDays: List<String> = emptyList(),
) {
    companion object {
        // What Správa → Rozpis offers once the schedule is published.
        fun schedule(title: String, signup: Boolean = false) = AnnouncementDraft(
            title = if (signup) "Zapiš se na lekce k externímu trenérovi" else "Je tu rozpis externího trenéra",
            body = listOf(title.trim(), if (signup) "Vyber si volný čas a zapiš se na lekci." else "Podívej se, kdy máš lekci.").filter { it.isNotEmpty() }.joinToString("\n"),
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
    // The competitions screen open over Info.
    var competitions by remember { mutableStateOf(false) }
    val overview = model.overview
    val canEdit = session.canEditNews && overview?.canEdit == true
    // An account from a camp's registration has only the camps here.
    val seesNews = session.seesNews || Tour.isActive

    if (competitions) {
        CompetitionsScreen { competitions = false }
        return
    }

    LaunchedEffect(Unit) {
        launch { Competitions.load() }
        model.load()
    }
    LaunchedEffect(overview) { model.markSeen() }

    ScreenScaffold(
        header = {
            BrandHeader(if (seesNews) "Info" else "Soustředění", if (seesNews) "Co se děje v klubu" else "Rozpis a tvoje lekce") {
                if (canEdit) HeaderButton(Icons.Rounded.Add, "Přidat oznámení") { editing = AnnouncementDraft() }
            }
        },
        onRefresh = {
            Competitions.load()
            model.load()
        },
    ) {
        notice?.let { item { NoticeBanner(it) } }
        model.error?.let { item { ErrorBanner(it) } }

        if (!Tour.isActive && Camps.timetables.isNotEmpty()) {
            item { SectionTitle("Rozpis soustředění", Icons.Rounded.EventNote) }
            Camps.timetables.forEach { timetable ->
                item(key = "timetable-${timetable.id}") { CampTimetableRow(timetable) { Camps.openedTimetable = timetable } }
            }
        }
        if (!seesNews && Camps.timetables.isEmpty()) {
            item { EmptyCard(Icons.Rounded.EventNote, "Rozpis zatím není", "Až ho organizátor zveřejní, najdeš ho tady i se svými lekcemi.") }
        }
        if (!Tour.isActive && Camps.teaching.isNotEmpty()) {
            item { SectionTitle("Učím na soustředění", Icons.Rounded.EventNote) }
            Camps.teaching.forEach { teaching ->
                item(key = "teaching-${teaching.token}") { TeachingRow(teaching) { TrainerAccess.opened = teaching.token } }
            }
        }
        if (overview == null) return@ScreenScaffold

        // Without the club's news the list is empty.
        if (seesNews) item { SectionTitle("Oznámení", Icons.Rounded.Campaign) }
        if (seesNews && overview.announcements.isEmpty()) {
            item { EmptyCard(Icons.Rounded.Campaign, "Zatím nic", "Až správce klubu něco oznámí, najdeš to tady.") }
        }
        (if (seesNews) overview.announcements else emptyList()).forEach { announcement ->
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
                            announcement.poll?.options?.takeIf { announcement.poll.lessons == null },
                            announcement.poll?.lessons,
                            announcement.link,
                            announcement.trainer?.trainer.orEmpty(),
                            announcement.poll?.days.orEmpty(),
                        )
                    }),
                    onDelete = if (!canEdit) null else ({ deleting = announcement }),
                    onResend = if (!canEdit) null else ({ resending = announcement }),
                    isSignedIn = session.isSignedIn,
                )
            }
        }

        item {
            Column(Modifier.tourTarget(TourTarget.Info), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                overview.schedule?.takeIf { seesNews }?.let { schedule ->
                    val text = range(schedule.from, schedule.to) + if (schedule.signup) " · zápis na lekce je otevřený" else ""
                    NowCard(kindIcon("schedule"), schedule.title, text) { AppNavigation.open("/rozpis") }
                }
                if (seesNews && overview.today.isNotEmpty()) {
                    NowCard(
                        kindIcon("hall"),
                        "Dnes v sále",
                        overview.today.joinToString("\n") {
                            "${if (it.kind == "cancelled") "Odpadá " else ""}${it.start}–${it.end} ${it.title}"
                        },
                    ) { AppNavigation.open("/") }
                }
                if (seesNews && overview.schedule == null && overview.today.isEmpty()) {
                    EmptyCard(Icons.Rounded.CheckCircleOutline, "Dnes nic mimořádného", "Žádný externí trenér se teď nechystá.")
                }
                if (seesNews) CompetitionsEntryCard { competitions = true }
                if (!Tour.isActive) MyCampsSection()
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

        if (!session.isSignedIn) {
            item { FieldNote("Některá soustředění jsou nejdřív jen pro členy TK Koškovi nebo pro přihlášené. Přihlásíš se v Účtu.") }
        }

        if (seesNews && Push.isAvailable && PushTopic.news !in Push.topics) {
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
private fun AnnouncementCard(
    item: Announcement,
    onEdit: (() -> Unit)?,
    onDelete: (() -> Unit)?,
    onResend: (() -> Unit)? = null,
    isSignedIn: Boolean = false,
) {
    val uri = LocalUriHandler.current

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
        item.link?.let { web ->
            SecondaryButton(web.label, Modifier.fillMaxWidth(), icon = Icons.AutoMirrored.Rounded.OpenInNew) {
                // No browser on the phone: nothing to open it with.
                runCatching { uri.openUri(web.url) }
            }
        }
        item.poll?.let { PollSection(item.id, it, isSignedIn) }
        val link = when (item.kind) {
            "schedule" -> "Otevřít rozpis" to "/rozpis"
            "lessons" -> item.trainer?.let { "Otevřít lekce: ${it.name}" to "/lekce/${Uri.encode(it.trainer)}" } ?: ("Otevřít lekce" to "/lekce")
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

// The vote under an announcement: a tap answers, a tap on one's own answer
// takes it back.
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PollSection(id: String, initial: AnnouncementPoll, isSignedIn: Boolean) {
    val scope = rememberCoroutineScope()
    var poll by remember(initial) { mutableStateOf(initial) }
    var sending by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var showVoters by remember { mutableStateOf(false) }

    fun send(path: String, body: Map<String, Any?>) {
        sending = true
        error = null
        scope.launch {
            runCatching { Api.send<PollResponse>("POST", path, body) }
                .onSuccess { response -> response.poll?.let { poll = it } }
                .onFailure { error = it.message }
            sending = false
        }
    }

    // Without `times` the web keeps those picked before.
    fun vote(choice: Int?, times: List<String>? = null) =
        send("/api/info/${Api.segment(id)}/hlas", mapOf("choice" to choice) + (if (times != null) mapOf("times" to times) else emptyMap()))

    // Those who write the announcements stop the vote or open it again.
    fun toggleClosed() = send("/api/info/${Api.segment(id)}", mapOf("action" to if (poll.closed) "openPoll" else "closePoll"))

    poll.lessons?.let { max ->
        LessonsPoll(poll, max, isSignedIn, sending, error, showVoters, { showVoters = !showVoters }, { vote(it) }, { vote(poll.mine, it) }, { toggleClosed() })
        return
    }

    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        poll.options.forEachIndexed { index, option ->
            val isMine = poll.mine == index
            Row(
                Modifier
                    .heightIn(min = 40.dp)
                    .clip(RoundedCornerShape(50))
                    .then(
                        if (isMine) {
                            Modifier.background(Brush.linearGradient(P.gradient))
                        } else {
                            Modifier.background(P.subtle).border(1.dp, P.line, RoundedCornerShape(50))
                        },
                    )
                    .clickable(enabled = isSignedIn && !sending && !poll.closed && !Tour.isActive) {
                        vote(if (isMine) null else index)
                    }
                    .padding(horizontal = 14.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (isMine) {
                    Icon(Icons.Rounded.Check, contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                }
                Text(option, color = if (isMine) Color.White else P.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.width(8.dp))
                Text(
                    "${poll.counts.getOrElse(index) { 0 }}",
                    color = if (isMine) Color.White else P.inkMuted,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
    }
    Text(
        when {
            poll.closed -> "Hlasování je ukončené. Hlasovalo ${poll.counts.sum()}."
            !isSignedIn -> "Hlasovat můžeš po přihlášení v Účtu."
            poll.mine != null -> "Tvůj hlas je uložený. Klepnutím na něj ho zrušíš."
            else -> "Hlasovalo ${poll.counts.sum()}."
        },
        color = P.inkSoft,
        fontSize = 12.sp,
    )
    error?.let { ErrorBanner(it) }
    poll.voters?.let { voters ->
        Text(
            (if (showVoters) "Skrýt, kdo hlasoval" else "Kdo hlasoval (${voters.size})"),
            color = P.accent,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.clickable { showVoters = !showVoters }.padding(vertical = 4.dp),
        )
        if (showVoters) {
            poll.options.forEachIndexed { index, option ->
                val names = voters.filter { it.choice == index }.map { it.name }
                Text(
                    "$option (${names.size}): ${names.joinToString(", ").ifEmpty { "nikdo" }}",
                    color = P.inkMuted,
                    fontSize = 14.sp,
                    lineHeight = 19.sp,
                )
            }
        }
        ClosePollButton(poll.closed, sending) { toggleClosed() }
    }
}

@Composable
private fun ClosePollButton(closed: Boolean, sending: Boolean, onClick: () -> Unit) {
    Text(
        if (closed) "Znovu otevřít hlasování" else "Ukončit hlasování (odpovědi zůstanou)",
        color = P.accent,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier.clickable(enabled = !sending, onClick = onClick).padding(vertical = 4.dp),
    )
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
            Push.message = "Upozornění jsou pro aplikaci vypnutá. Zapni je v nastavení telefonu: Nastavení → Aplikace → TK Koškovi → Oznámení."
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

// Interest in lessons: "Mám zájem", then how many (− / +); those who write
// announcements see who wants how many.
@Composable
private fun LessonsPoll(
    poll: AnnouncementPoll,
    max: Int,
    isSignedIn: Boolean,
    sending: Boolean,
    error: String?,
    showVoters: Boolean,
    onToggleVoters: () -> Unit,
    onVote: (Int?) -> Unit,
    onTimes: (List<String>) -> Unit,
    onToggleClosed: () -> Unit,
) {
    val mine = poll.mine?.plus(1) ?: 0
    val people = poll.people ?: poll.counts.sum()

    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(P.subtle).padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        if (poll.closed) {
            Text(
                "Zájem se už nesbírá." + if (mine > 0) " Máš zapsáno: ${lessonsText(mine)}." else "",
                color = P.ink,
                fontSize = 15.sp,
                fontWeight = FontWeight.SemiBold,
            )
        } else if (mine == 0) {
            PrimaryButton("Mám zájem", enabled = isSignedIn && !sending && !Tour.isActive, icon = Icons.Rounded.Check) { onVote(0) }
        } else {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Rounded.Check, contentDescription = null, tint = P.accent, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text("Mám zájem", color = P.accent, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                StepButton("−", "O lekci méně", !sending && mine > 1) { onVote(mine - 2) }
                Text(
                    lessonsText(mine),
                    color = P.ink,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.widthIn(min = 76.dp),
                )
                StepButton("+", "O lekci víc", !sending && mine < max) { onVote(mine) }
            }
            SecondaryButton("Zrušit zájem", enabled = !sending, icon = Icons.Rounded.Close) { onVote(null) }
        }
        val days = poll.days.orEmpty()
        if (mine > 0 && days.isNotEmpty()) {
            LessonTimes(days, poll.myTimes.orEmpty(), enabled = !sending && !poll.closed, onTimes)
        }
        Text(
            if (!isSignedIn && !poll.closed) {
                "Zájem můžeš dát po přihlášení v Účtu."
            } else {
                val who = if (people == 1) "člověk" else if (people in 2..4) "lidi" else "lidí"
                "Zájem má $people $who, dohromady ${lessonsText(poll.totalLessons ?: 0)}."
            },
            color = P.inkSoft,
            fontSize = 12.sp,
        )
        if (poll.partner != null && !poll.closed) {
            Text("Zájem platí pro vás oba, jako partnera/ku máš: ${poll.partner}.", color = P.inkSoft, fontSize = 12.sp)
        }
        error?.let { ErrorBanner(it) }
        poll.voters?.let { voters ->
            Text(
                if (showVoters) "Skrýt, kdo má zájem" else "Kdo má zájem (${voters.size})",
                color = P.accent,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.clickable { onToggleVoters() }.padding(vertical = 4.dp),
            )
            if (showVoters) {
                voters.sortedByDescending { it.choice }.forEach { voter ->
                    Row {
                        Column(Modifier.weight(1f)) {
                            Text(voter.name, color = P.ink, fontSize = 14.sp)
                            voter.times?.takeIf { it.isNotEmpty() }?.let { Muted("může ${timesText(it)}", 12) }
                        }
                        Text(lessonsText(voter.choice + 1), color = P.inkMuted, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
            ClosePollButton(poll.closed, sending, onToggleClosed)
        }
    }
}

private val dayParts = listOf("am" to "dopoledne", "pm" to "odpoledne")

// "pá 15. 1. dopoledne, so 16. 1."
private fun timesText(times: List<String>) = times.map { it.take(10) }.distinct().sorted().joinToString(", ") { day ->
    val parts = dayParts.filter { "$day:${it.first}" in times }
    Dates.shortDay(day) + (parts.singleOrNull()?.let { " ${it.second}" } ?: "")
}

// When one can come; none picked means any time.
@Composable
private fun LessonTimes(days: List<String>, times: List<String>, enabled: Boolean, onChange: (List<String>) -> Unit) {
    Text("Kdy můžu", color = P.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
    days.forEach { day ->
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(Dates.shortDay(day), color = P.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.width(74.dp))
            dayParts.forEach { (part, label) ->
                val time = "$day:$part"
                val on = time in times
                Box(
                    Modifier
                        .weight(1f)
                        .heightIn(min = 38.dp)
                        .clip(RoundedCornerShape(50))
                        .background(if (on) P.accent else P.surface)
                        .border(1.dp, if (on) P.accent else P.line, RoundedCornerShape(50))
                        .clickable(enabled = enabled) { onChange(if (on) times - time else times + time) }
                        .semantics {
                            contentDescription = "${Dates.dayTitle(day)} $label"
                            selected = on
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    Text(label, color = if (on) Color.White else P.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                }
            }
        }
    }
    Text(
        if (times.isEmpty()) "Nic nevybráno: můžeš kdykoli." else "Lekci ti dáme jen v době, kterou máš vybranou.",
        color = P.inkSoft,
        fontSize = 12.sp,
    )
}

@Composable
private fun StepButton(text: String, label: String, enabled: Boolean, onClick: () -> Unit) {
    Box(
        Modifier
            .size(38.dp)
            .clip(CircleShape)
            .background(P.surface)
            .border(1.dp, P.line, CircleShape)
            .clickable(enabled = enabled, onClick = onClick)
            .semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) {
        Text(text, color = if (enabled) P.ink else P.inkSoft, fontSize = 18.sp, fontWeight = FontWeight.Bold)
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
    var poll by remember { mutableStateOf(draft.poll) }
    var pollLessons by remember { mutableStateOf(draft.pollLessons) }
    var pollDays by remember { mutableStateOf(draft.pollDays) }
    // The day about to be added to them.
    var pollDay by remember { mutableStateOf(Dates.todayKey()) }
    var linkUrl by remember { mutableStateOf(draft.link?.url ?: "") }
    var linkLabel by remember { mutableStateOf(draft.link?.label ?: "") }
    var trainer by remember { mutableStateOf(draft.trainer) }
    // "none", a preset's index, "own" or "lessons".
    var pollKind by remember {
        mutableStateOf(
            if (draft.pollLessons != null) {
                "lessons"
            } else {
                draft.poll?.let { options -> pollPresets.indexOf(options).takeIf { it >= 0 }?.toString() ?: "own" } ?: "none"
            },
        )
    }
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
                    put("poll", pollLessons?.let { mapOf("days" to pollDays, "lessons" to it) } ?: poll?.map { it.trim() }?.filter { it.isNotEmpty() })
                    put("title", title.trim())
                    if (InfoModel.trainers.isNotEmpty()) put("trainer", if (kind == "lessons") trainer else "")
                    if (InfoModel.knowsLinks) {
                        put("link", linkUrl.trim().takeIf { it.isNotEmpty() }?.let { mapOf("label" to linkLabel, "url" to it) })
                    }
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
            if (kind == "lessons" && InfoModel.trainers.isNotEmpty()) {
                MenuField(
                    "Čí lekce se otevřou",
                    listOf("" to "Všichni trenéři") + InfoModel.trainers.map { it.trainer to it.name },
                    trainer,
                ) { trainer = it }
            }
            Field("Nadpis", title, { title = it }, placeholder = "Je tu rozpis externího trenéra")
            Field("Text (nepovinné)", body, { body = it }, placeholder = "co mají lidé vědět", singleLine = false, minLines = 4)
        }
        if (InfoModel.knowsLinks) {
            Card {
                Field("Odkaz na web (nepovinné)", linkUrl, { linkUrl = it }, placeholder = "https://…", keyboard = KeyboardType.Uri)
                if (linkUrl.isNotBlank()) {
                    Field("Text tlačítka", linkLabel, { linkLabel = it.take(40) }, placeholder = "Otevřít odkaz")
                }
                FieldNote("Pod oznámením se ukáže jako tlačítko a otevře se v prohlížeči.")
            }
        }
        Card {
            CardTitle("Hlasování", Icons.Rounded.HowToVote)
            ChoicePills(
                listOf("none" to "Bez hlasování") +
                    pollPresets.mapIndexed { index, options -> index.toString() to options.joinToString(" / ") } +
                    listOf("own" to "Vlastní", "lessons" to "Zájem o lekce"),
                pollKind,
            ) { value ->
                pollKind = value
                pollLessons = if (value == "lessons") pollLessons ?: 4 else null
                poll = when (value) {
                    "none", "lessons" -> null
                    "own" -> poll?.takeIf { it.size >= 2 } ?: listOf("", "")
                    else -> pollPresets[value.toInt()]
                }
            }
            if (pollKind == "own") {
                poll?.forEachIndexed { index, option ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.weight(1f)) {
                            Field("Možnost ${index + 1}", option, { text ->
                                poll = poll?.mapIndexed { other, item -> if (other == index) text.take(40) else item }
                            })
                        }
                        if ((poll?.size ?: 0) > 2) {
                            IconButton(onClick = { poll = poll?.filterIndexed { other, _ -> other != index } }) {
                                Icon(Icons.Rounded.Close, contentDescription = "Odebrat možnost ${index + 1}", tint = P.inkMuted)
                            }
                        }
                    }
                }
                if ((poll?.size ?: 0) < 6) {
                    Text(
                        "+ Přidat možnost",
                        color = P.accent,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.clickable { poll = (poll ?: emptyList()) + "" }.padding(vertical = 4.dp),
                    )
                }
            }
            if (pollLessons != null) {
                DateField("Den, kdy trenér učí", pollDay) { pollDay = it }
                if (pollDays.size < 14) {
                    Text(
                        "+ Přidat ${Dates.shortDay(pollDay)}",
                        color = P.accent,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier
                            .clickable {
                                pollDays = (pollDays + pollDay).distinct().sorted()
                                pollDay = Dates.addDays(1, pollDay)
                            }
                            .padding(vertical = 4.dp),
                    )
                }
                pollDays.forEach { day ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(dayTitleCapital(day), color = P.ink, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                        IconButton(onClick = { pollDays = pollDays - day }, modifier = Modifier.size(36.dp)) {
                            Icon(Icons.Rounded.Close, contentDescription = "Odebrat ${Dates.dayTitle(day)}", tint = P.inkMuted)
                        }
                    }
                }
                FieldNote("Lidi si u dnů vyberou, jestli můžou dopoledne nebo odpoledne, a Doplnit zájemce se toho drží. Bez dnů se na to neptáme.")
            }
            pollLessons?.let { lessons ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Nejvýš ${lessonsText(lessons)} na člověka", color = P.ink, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                    StepButton("−", "Méně lekcí", lessons > 1) { pollLessons = lessons - 1 }
                    Spacer(Modifier.width(8.dp))
                    StepButton("+", "Víc lekcí", lessons < 10) { pollLessons = lessons + 1 }
                }
                FieldNote("Lidi klepnou na Mám zájem a vyberou počet lekcí. Kdo kolik chce a součet lekcí vidí jen ti, kdo píšou oznámení.")
            }
            if (poll != null) {
                FieldNote("Hlasovat můžou přihlášení, kdo oznámení vidí. Počty vidí všichni, kdo jak hlasoval jen ti, kdo píšou oznámení.")
            }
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
