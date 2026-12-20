package cz.tkkoskovi.sal

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.rounded.EmojiEvents
import androidx.compose.material.icons.rounded.EventAvailable
import androidx.compose.material.icons.rounded.People
import androidx.compose.material.icons.rounded.MilitaryTech
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material.icons.rounded.NotificationsOff
import androidx.compose.material.icons.rounded.Public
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable

// The club's couples at this weekend's ČSTS competitions (GET /api/souteze):
// a card in Info, and a screen with every category, the club's people in it
// and, once it has finished, everybody's placing.

@Serializable
data class CompetitionWeekend(
    val events: List<CompetitionEvent> = emptyList(),
    val from: String = "",
    val to: String = "",
    val updatedAt: String? = null,
    // Later competitions with somebody from the club entered.
    val upcoming: List<CompetitionEvent> = emptyList(),
    // Signed in, so it may follow couples.
    val canFollow: Boolean = false,
)

@Serializable
data class CompetitionFollowed(val following: List<Int> = emptyList())

@Serializable
data class CompetitionCouple(
    val id: Int,
    val names: String = "",
    val categories: List<String> = emptyList(),
)

@Serializable
data class CompetitionEvent(
    val id: Int,
    val title: String = "",
    val city: String = "",
    val dateFrom: String = "",
    val dateTo: String = "",
    val link: String = "",
    val categories: List<CompetitionCategory> = emptyList(),
    // The club's people entered, each with its categories.
    val couples: List<CompetitionCouple> = emptyList(),
    // When entries close (ISO), while they are open.
    val deadline: String? = null,
    // Of `couples`, those followed (notified of their results).
    val following: List<Int> = emptyList(),
) {
    val isUpcoming get() = categories.all { it.status == "upcoming" }
    val dates get() = if (dateFrom == dateTo) Dates.dayTitle(dateFrom) else "${Dates.shortDay(dateFrom)} – ${Dates.shortDay(dateTo)}"
    val place get() = listOf(city, dates).filter { it.isNotEmpty() }.joinToString(" · ")
}

@Serializable
data class CompetitionCategory(
    val id: Int,
    val label: String = "",
    val date: String = "",
    val checkInEnd: String? = null,
    val completedAt: String? = null,
    // "upcoming", "running", "finished" (results on their way) or "done"
    val status: String = "upcoming",
    val total: Int = 0,
    val link: String = "",
    val entries: List<CompetitionEntry> = emptyList(),
    val results: List<CompetitionResultRow>? = null,
)

@Serializable
data class CompetitionEntry(
    val id: Int,
    val names: String = "",
    // "Finále · 2. místo", "Semifinále · 7. místo", "Prezence do 9:25"
    val summary: String = "",
    // "medal", "final", "advanced", "out", "waiting" or "excused"
    val tone: String = "waiting",
    val excused: Boolean = false,
)

@Serializable
data class CompetitionResultRow(
    val id: Int,
    val rank: String = "",
    val names: String = "",
    val club: String = "",
    val final: Boolean = false,
    val lastRound: String = "",
    val ours: Boolean = false,
)

object Competitions {
    var weekend by mutableStateOf<CompetitionWeekend?>(null)
        private set

    suspend fun load() {
        if (Tour.isActive) {
            weekend = null
            return
        }
        // An older web without competitions: nothing to show.
        runCatching { Api.get<CompetitionWeekend>("/api/souteze") }.onSuccess { loaded ->
            weekend = loaded
            following = (loaded.events + loaded.upcoming).associate { it.id to it.following.toSet() }
        }
    }

    // Followed couples by competition (changed right away, then saved).
    var following by mutableStateOf<Map<Int, Set<Int>>>(emptyMap())
        private set

    // Whom of the club's couples at the competition the account follows.
    suspend fun setFollowing(eventId: Int, ids: Set<Int>): Result<Unit> {
        val previous = following[eventId].orEmpty()
        following = following + (eventId to ids)
        return runCatching {
            val saved = Api.send<CompetitionFollowed>(
                "POST",
                "/api/souteze/sledovat",
                mapOf("eventId" to eventId, "competitorIds" to ids.toList()),
            )
            following = following + (eventId to saved.following.toSet())
        }.onFailure { following = following + (eventId to previous) }
    }

    fun event(id: Int) = weekend?.events?.firstOrNull { it.id == id } ?: weekend?.upcoming?.firstOrNull { it.id == id }
}

private object CompetitionText {
    // 1 start, 2 starty, 5 startů
    fun starts(count: Int) = when (count) {
        1 -> "1 start"
        in 2..4 -> "$count starty"
        else -> "$count startů"
    }

    // 1 pár, 2 páry, 5 párů (soloists count as one)
    fun couples(count: Int) = when (count) {
        1 -> "1 pár"
        in 2..4 -> "$count páry"
        else -> "$count párů"
    }

    // "6. 1." from "2027-01-06T21:59:59+01:00"
    fun deadline(iso: String) = runCatching {
        val date = java.time.OffsetDateTime.parse(iso).atZoneSameInstant(java.time.ZoneId.of("Europe/Prague"))
        "${date.dayOfMonth}. ${date.monthValue}. ${"%02d:%02d".format(date.hour, date.minute)}"
    }.getOrDefault(iso)

    fun status(category: CompetitionCategory) = when (category.status) {
        "done" -> "${category.total} ${if (category.total < 5) "soutěžící" else "soutěžících"}"
        "running" -> "probíhá"
        "finished" -> "dotančeno"
        else -> category.checkInEnd?.let { "${Dates.shortDay(category.date)}, prezence do $it" } ?: Dates.shortDay(category.date)
    }

    @Composable
    fun style(tone: String) = when (tone) {
        "medal" -> P.cleanup
        "final" -> P.free
        "advanced" -> P.training
        else -> P.closed
    }
}

// In Info, when somebody from the club competes this weekend.
@Composable
fun CompetitionsSection(onOpen: (Int) -> Unit) {
    val weekend = Competitions.weekend ?: return
    if (weekend.events.isEmpty() && weekend.upcoming.isEmpty()) return

    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        if (weekend.events.isNotEmpty()) {
            SectionTitle("Soutěže tento víkend", Icons.Rounded.EmojiEvents)
            weekend.events.forEach { event -> CompetitionEventCard(event) { onOpen(event.id) } }
        }
        if (weekend.upcoming.isNotEmpty()) {
            SectionTitle("Další soutěže", Icons.Rounded.EventAvailable)
            weekend.upcoming.forEach { event -> UpcomingCompetitionCard(event) { onOpen(event.id) } }
        }
    }
}

// A later competition in Info: how many of the club go, until when entries are open.
@Composable
private fun UpcomingCompetitionCard(event: CompetitionEvent, onClick: () -> Unit) {
    val summary = listOfNotNull(
        CompetitionText.couples(event.couples.size),
        event.deadline?.let { "přihlášky do ${CompetitionText.deadline(it).substringBeforeLast(" ")}" },
    ).joinToString(" · ")

    Card(Modifier.clip(RoundedCornerShape(18.dp)).clickable(onClick = onClick), padding = 14) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier.size(40.dp).clip(RoundedCornerShape(12.dp)).background(P.subtle),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Rounded.EventAvailable, contentDescription = null, tint = P.accent, modifier = Modifier.size(21.dp))
            }
            Spacer(Modifier.width(14.dp))
            Column(Modifier.weight(1f)) {
                Text(event.title, color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                Muted(event.place, 13)
                Text(summary, color = P.inkMuted, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
            }
            if (Competitions.following[event.id].orEmpty().isNotEmpty()) {
                Icon(Icons.Rounded.Notifications, contentDescription = "Upozornění zapnuté", tint = P.accent, modifier = Modifier.size(16.dp))
            }
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = P.inkSoft)
        }
    }
}

@Composable
private fun CompetitionEventCard(event: CompetitionEvent, onClick: () -> Unit) {
    val entries = event.categories.flatMap { it.entries }.filter { !it.excused }
    val finals = entries.count { it.tone == "medal" || it.tone == "final" }
    val medals = entries.count { it.tone == "medal" }
    val done = entries.count { it.tone != "waiting" }
    val summary = buildList {
        add(CompetitionText.starts(entries.size))
        if (done in 1 until entries.size) add("dotančeno $done")
        if (finals > 0) add("$finals× finále")
        if (medals > 0) add("$medals× medaile")
    }.joinToString(" · ")
    // The best results first, at most three.
    val order = listOf("medal", "final", "advanced")
    val highlights = event.categories
        .flatMap { category -> category.entries.filter { it.tone in order }.map { category.label to it } }
        .sortedBy { order.indexOf(it.second.tone) }
        .take(3)

    Card(Modifier.clip(RoundedCornerShape(18.dp)).clickable(onClick = onClick), padding = 14) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier.size(40.dp).clip(RoundedCornerShape(12.dp)).background(Brush.linearGradient(P.gradient)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Rounded.EmojiEvents, contentDescription = null, tint = Color.White, modifier = Modifier.size(21.dp))
            }
            Spacer(Modifier.width(14.dp))
            Column(Modifier.weight(1f)) {
                Text(event.title, color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                Muted(event.place, 13)
                Text(summary, color = P.inkMuted, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
            }
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = P.inkSoft)
        }
        if (highlights.isNotEmpty()) {
            Spacer(Modifier.padding(top = 10.dp))
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                highlights.forEach { (category, entry) -> CompetitionEntryRow(entry, category) }
            }
        }
    }
}

@Composable
fun CompetitionEventScreen(eventId: Int, onBack: () -> Unit) {
    val event = Competitions.event(eventId)
    val uri = LocalUriHandler.current
    var opened by remember { mutableStateOf(setOf<Int>()) }

    BackHandler(onBack = onBack)

    ScreenScaffold(
        header = { SubHeader(event?.title ?: "Soutěž", event?.place, onBack) },
        onRefresh = { Competitions.load() },
    ) {
        if (event == null) {
            item { EmptyCard(Icons.Rounded.EmojiEvents, "Soutěž už tu není", "Výsledky jsou jen pro aktuální víkend.") }
            return@ScreenScaffold
        }

        if (event.isUpcoming && event.couples.isNotEmpty()) {
            item { FollowCouplesCard(event, "Přihlášení z klubu") }
        }

        if (!event.isUpcoming || event.couples.isEmpty()) event.categories.forEach { category ->
            item(key = category.id) {
                val isOpen = category.id in opened
                Card(padding = 14) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(category.label, color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                        Text(CompetitionText.status(category), color = P.inkSoft, fontSize = 12.sp)
                    }
                    Column(Modifier.padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        category.entries.forEach { CompetitionEntryRow(it, null) }
                    }
                    val results = category.results.orEmpty()
                    if (results.isNotEmpty()) {
                        Text(
                            if (isOpen) "Skrýt výsledky" else "Celé výsledky (${results.size})",
                            color = P.accent,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier
                                .padding(top = 10.dp)
                                .clip(RoundedCornerShape(8.dp))
                                .clickable { opened = if (isOpen) opened - category.id else opened + category.id }
                                .padding(vertical = 4.dp),
                        )
                        if (isOpen) {
                            Column(
                                Modifier
                                    .padding(top = 6.dp)
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .border(1.dp, P.line, RoundedCornerShape(10.dp)),
                            ) {
                                results.forEach { ResultRow(it) }
                            }
                        }
                    }
                }
            }
        }

        if (!event.isUpcoming && event.couples.isNotEmpty() && Competitions.weekend?.canFollow == true) {
            item { FollowCouplesCard(event, "Upozornění na výsledky") }
        }

        if (event.link.isNotEmpty()) {
            item {
                SecondaryButton(
                    if (event.isUpcoming) "Seznam přihlášených na webu ČSTS" else "Celá soutěž na webu ČSTS",
                    Modifier.fillMaxWidth(),
                    icon = Icons.Rounded.Public,
                ) { uri.openUri(event.link) }
            }
        }
        item {
            FieldNote(
                if (Competitions.weekend?.canFollow == true) {
                    "Výsledky jsou z webu ČSTS, obvykle pár minut po skončení kategorie. Zvonečkem u páru si zapneš upozornění jen na jeho výsledky z této soutěže, na všechny páry z klubu v Účtu → Upozornění."
                } else {
                    "Výsledky jsou z webu ČSTS, obvykle pár minut po skončení kategorie. Po přihlášení si můžeš zapnout upozornění na vybrané páry."
                },
            )
        }
    }
}

// The club's couples at a competition, signed in with a bell at each that
// turns on the notification of its results.
@Composable
private fun FollowCouplesCard(event: CompetitionEvent, title: String) {
    val scope = rememberCoroutineScope()
    val canFollow = Competitions.weekend?.canFollow == true
    val followed = Competitions.following[event.id].orEmpty()
    val allIds = event.couples.map { it.id }.toSet()
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun save(ids: Set<Int>) {
        saving = true
        error = null
        scope.launch {
            Competitions.setFollowing(event.id, ids).onFailure { error = it.message ?: "Nepodařilo se uložit." }
            saving = false
        }
    }

    Card(padding = 14) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(title, color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            if (canFollow && event.couples.size > 1) {
                val all = followed == allIds
                Text(
                    if (all) "Vypnout u všech" else "Zapnout u všech",
                    color = P.accent,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier
                        .clip(RoundedCornerShape(8.dp))
                        .clickable(enabled = !saving) { save(if (all) emptySet() else allIds) }
                        .padding(4.dp),
                )
            } else {
                Text(CompetitionText.couples(event.couples.size), color = P.inkSoft, fontSize = 12.sp)
            }
        }
        Column(Modifier.padding(top = 10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            event.couples.forEach { couple ->
                val on = couple.id in followed
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Rounded.People, contentDescription = null, tint = P.inkSoft, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(10.dp))
                    Column(Modifier.weight(1f)) {
                        Text(couple.names.ifEmpty { "Bez jména" }, color = P.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                        Text(couple.categories.joinToString(" · "), color = P.inkMuted, fontSize = 12.sp)
                    }
                    if (canFollow) {
                        Box(
                            Modifier
                                .size(38.dp)
                                .clip(RoundedCornerShape(19.dp))
                                .background(if (on) P.accent else P.subtle)
                                .clickable(enabled = !saving) { save(if (on) followed - couple.id else followed + couple.id) },
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                if (on) Icons.Rounded.Notifications else Icons.Rounded.NotificationsOff,
                                contentDescription = if (on) "Vypnout upozornění: ${couple.names}" else "Zapnout upozornění: ${couple.names}",
                                tint = if (on) Color.White else P.inkSoft,
                                modifier = Modifier.size(19.dp),
                            )
                        }
                    }
                }
            }
        }
        error?.let {
            Spacer(Modifier.padding(top = 8.dp))
            Text(it, color = P.busy.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
        }
        event.deadline?.let {
            Spacer(Modifier.padding(top = 10.dp))
            Muted("Přihlášky jsou otevřené do ${CompetitionText.deadline(it)}.", 12)
        }
    }
}

@Composable
private fun CompetitionEntryRow(entry: CompetitionEntry, category: String?) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(
                entry.names,
                color = if (entry.excused) P.inkSoft else P.ink,
                fontSize = 14.sp,
                textDecoration = if (entry.excused) TextDecoration.LineThrough else null,
            )
            if (category != null) Text(category, color = P.inkSoft, fontSize = 12.sp)
        }
        Spacer(Modifier.width(8.dp))
        CompetitionChip(entry.summary, entry.tone)
    }
}

@Composable
private fun CompetitionChip(text: String, tone: String) {
    val style = CompetitionText.style(tone)
    Row(
        Modifier
            .clip(RoundedCornerShape(50))
            .background(style.background)
            .border(1.dp, style.line, RoundedCornerShape(50))
            .padding(horizontal = 9.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (tone == "medal") {
            Icon(Icons.Rounded.MilitaryTech, contentDescription = null, tint = style.ink, modifier = Modifier.size(14.dp))
            Spacer(Modifier.width(3.dp))
        }
        Text(text, color = style.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
    }
}

@Composable
private fun ResultRow(row: CompetitionResultRow) {
    val ink = if (row.ours) P.free.ink else P.ink
    val soft = if (row.ours) P.free.ink else P.inkSoft
    Row(
        Modifier
            .fillMaxWidth()
            .background(if (row.ours) P.free.background else P.surface)
            .padding(horizontal = 10.dp, vertical = 7.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Text(row.rank, color = ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.widthIn(min = 44.dp))
        Column(Modifier.weight(1f)) {
            Text(row.names, color = ink, fontSize = 14.sp, fontWeight = if (row.ours) FontWeight.SemiBold else FontWeight.Normal)
            Text(row.club, color = soft, fontSize = 12.sp)
        }
        Spacer(Modifier.width(6.dp))
        Text(if (row.final) "finále" else row.lastRound.lowercase(), color = soft, fontSize = 12.sp)
    }
}
