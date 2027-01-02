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
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Alarm
import androidx.compose.material.icons.rounded.EmojiEvents
import androidx.compose.material.icons.rounded.EventAvailable
import androidx.compose.material.icons.rounded.People
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.MilitaryTech
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material.icons.rounded.NotificationsOff
import androidx.compose.material.icons.rounded.Public
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.HorizontalDivider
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
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import androidx.compose.material.icons.rounded.Gavel
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.StarBorder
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
    // A trainer: may also look up and watch couples of other clubs.
    val canWatch: Boolean = false,
    // The account's link to a ČSTS member (by IDT).
    val me: CompetitionMe? = null,
    // Where that member is a judge or another official.
    val judging: List<CompetitionJudging> = emptyList(),
    // Couples the account keeps an eye on.
    val favourites: List<CompetitionFavourite> = emptyList(),
    // The account's competitions as a calendar to subscribe to.
    val calendarUrl: String? = null,
    // The club's couples at international (WDSF) competitions.
    val international: List<InternationalEvent> = emptyList(),
    // Where the entries close within a week, for a couple linked by its IDT,
    // and those not entered yet in one line.
    val closing: List<ClosingCompetition> = emptyList(),
    val closingText: String? = null,
)

@Serializable
data class ClosingCompetition(
    val id: Int,
    val title: String = "",
    val city: String = "",
    val dateFrom: String = "",
    val dateTo: String = "",
    val deadline: String = "",
    val link: String = "",
    val entered: Boolean = false,
    // Those entered in, otherwise those of the couple's age and class.
    val categories: List<String> = emptyList(),
) {
    val place
        get() = listOf(
            city,
            if (dateFrom == dateTo) Dates.shortDay(dateFrom) else "${Dates.shortDay(dateFrom)} – ${Dates.shortDay(dateTo)}",
        ).filter { it.isNotEmpty() }.joinToString(" · ")
}

// An international competition (worlddancesport.org) with the club's couples:
// their categories and, once danced, the rank (null: entered).
@Serializable
data class InternationalEvent(
    val id: String,
    val title: String = "",
    val city: String = "",
    val dateFrom: String = "",
    val dateTo: String = "",
    val link: String = "",
    val couples: List<InternationalCouple> = emptyList(),
)

@Serializable
data class InternationalCouple(
    val id: Int,
    val names: String = "",
    val link: String = "",
    val categories: List<InternationalCategory> = emptyList(),
)

@Serializable
data class InternationalCategory(val date: String = "", val label: String = "", val link: String = "", val rank: String? = null)

@Serializable
data class CompetitionFavourite(
    val id: Int,
    val names: String = "",
    val next: CompetitionFavouriteNext? = null,
    // Of another club; null: the club's couple.
    val club: String? = null,
)

// Couples and dancers found by a name (POST /api/souteze/hledat): done,
// pending (ČSTS has not answered yet) or failed.
@Serializable
data class CoupleSearch(
    val state: String = "done",
    val couples: List<FoundCouple> = emptyList(),
    val people: List<FoundPerson> = emptyList(),
)

@Serializable
data class FoundCouple(
    val id: Int,
    val names: String = "",
    val club: String = "",
    val detail: String = "",
    val favourite: Boolean = false,
)

@Serializable
data class FoundPerson(val idt: Int, val name: String = "", val club: String = "")

@Serializable
data class CompetitionFavouriteNext(val id: Int, val title: String = "", val date: String = "")

// A couple of the club (GET /api/souteze/par/{id}).
@Serializable
data class CoupleProfile(
    val id: Int,
    val names: String = "",
    val favourite: Boolean = false,
    val mine: Boolean = false,
    val ranking: List<CoupleRanking>? = null,
    val history: List<CoupleHistoryEvent>? = null,
    // Class and points are being loaded from ČSTS again (after pulling down).
    val refreshing: Boolean = false,
    val upcoming: List<CoupleUpcoming> = emptyList(),
)

@Serializable
data class CoupleRanking(
    val competitorId: Int = 0,
    val discipline: String = "",
    @kotlinx.serialization.SerialName("class") val className: String = "",
    val points: Int = 0,
    val finals: Int = 0,
    val partner: String = "",
    val series: String = "",
)

@Serializable
data class CoupleUpcoming(
    val id: Int,
    val title: String = "",
    val city: String = "",
    val date: String = "",
    val categories: List<String> = emptyList(),
)

@Serializable
data class CoupleHistoryItem(
    val label: String = "",
    val rank: String = "",
    @kotlinx.serialization.SerialName("final") val isFinal: Boolean = false,
    val count: Int = 0,
    val points: Int = 0,
)

@Serializable
data class CoupleHistoryEvent(
    val id: Int,
    val title: String = "",
    val city: String = "",
    val date: String = "",
    val items: List<CoupleHistoryItem> = emptyList(),
)

@Serializable
data class CompetitionMe(
    // The member's couples (and as a soloist).
    val competitorIds: List<Int> = emptyList(),
    // The trainers chosen in the couple's diary; null: no couple.
    val trainers: List<String>? = null,
    val idt: Int,
    val name: String? = null,
    // "pending" (being looked up), "linked" or "notFound"
    val state: String = "pending",
)

@Serializable
data class CompetitionJudging(
    val id: Int,
    val title: String = "",
    val city: String = "",
    val date: String = "",
    val roles: List<String> = emptyList(),
    val link: String = "",
)

@Serializable
data class CompetitionFollowed(val following: List<Int> = emptyList())

@Serializable
data class CompetitionCouple(
    val id: Int,
    val names: String = "",
    val categories: List<String> = emptyList(),
) {
    // A couple's names are joined with " & "; a soloist has just one.
    val isSolo get() = names.isNotEmpty() && " & " !in names
}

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
    // The account's own couple (linked by IDT) is entered.
    val mine: Boolean = false,
    // In the club's shared calendar: who goes (null: nobody added it).
    val going: CompetitionGoing? = null,
) {
    val isUpcoming get() = categories.all { it.status == "upcoming" }
    val dates get() = if (dateFrom == dateTo) Dates.dayTitle(dateFrom) else "${Dates.shortDay(dateFrom)} – ${Dates.shortDay(dateTo)}"
    val place get() = listOf(city, dates).filter { it.isNotEmpty() }.joinToString(" · ")
}

@Serializable
data class CompetitionGoing(val eventId: Int, val mine: Boolean = false, val people: List<String> = emptyList())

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
        runCatching { Api.get<CompetitionWeekend>("/api/souteze") }.onSuccess(::applyLoaded)
    }

    private fun applyLoaded(loaded: CompetitionWeekend) {
        weekend = loaded
        following = (loaded.events + loaded.upcoming).associate { it.id to it.following.toSet() }
    }

    val favouriteIds get() = weekend?.favourites.orEmpty().map { it.id }.toSet()

    // A couple of the club the account keeps an eye on.
    suspend fun setFavourite(competitorId: Int, favourite: Boolean): Result<Unit> = runCatching {
        applyLoaded(
            Api.send<CompetitionWeekend>(
                "POST",
                "/api/souteze/oblibene",
                mapOf("competitorId" to competitorId, "favourite" to favourite),
            ),
        )
    }

    // Links the account to the ČSTS member with this IDT (null unlinks).
    suspend fun link(idt: Int?): Result<Unit> = runCatching {
        applyLoaded(Api.send<CompetitionWeekend>("POST", "/api/souteze/ucet", mapOf("idt" to idt)))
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

    // "2 tento víkend · 3 další · porotuješ 1×"
    fun entrySummary(weekend: CompetitionWeekend) = buildList {
        if (weekend.events.isNotEmpty()) add("${weekend.events.size} tento víkend")
        val later = weekend.upcoming.size
        if (later > 0) add("$later ${if (later == 1) "další" else "dalších"}")
        val mine = (weekend.events + weekend.upcoming).count { it.mine }
        if (mine > 0) add("můj pár $mine×")
        if (weekend.judging.isNotEmpty()) add("porotuješ ${weekend.judging.size}×")
        if (weekend.international.isNotEmpty()) add("v zahraničí ${weekend.international.size}")
    }.joinToString(" · ").ifEmpty { "Přihlášky a výsledky párů z klubu" }

    // "přihlášení", "4. místo", "bez umístění"
    fun internationalRank(rank: String?) = when (rank) {
        null -> "přihlášení"
        "–" -> "bez umístění"
        else -> "$rank místo"
    }

    fun internationalTone(rank: String?): String {
        if (rank == null) return "waiting"
        val place = rank.takeWhile { it.isDigit() }.toIntOrNull() ?: return "out"
        return if (place <= 3) "medal" else if (place <= 6) "final" else "advanced"
    }

    // "2 páry · 3 sóla"; only what is there.
    fun entered(entered: List<CompetitionCouple>): String {
        val solo = entered.count { it.isSolo }
        val pairs = entered.size - solo
        return listOfNotNull(
            if (pairs > 0) couples(pairs) else null,
            if (solo > 0) solos(solo) else null,
        ).joinToString(" · ")
    }

    // 1 sólo, 2 sóla, 5 sól
    fun solos(count: Int) = when (count) {
        1 -> "1 sólo"
        in 2..4 -> "$count sóla"
        else -> "$count sól"
    }

    // 1 pár, 2 páry, 5 párů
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
    if (weekend.events.isEmpty() && weekend.upcoming.isEmpty() && weekend.international.isEmpty()) return

    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        if (weekend.events.isNotEmpty()) {
            SectionTitle("Soutěže tento víkend", Icons.Rounded.EmojiEvents)
            weekend.events.forEach { event -> CompetitionEventCard(event) { onOpen(event.id) } }
        }
        if (weekend.upcoming.isNotEmpty()) {
            SectionTitle("Další soutěže", Icons.Rounded.EventAvailable)
            weekend.upcoming.forEach { event -> UpcomingCompetitionCard(event) { onOpen(event.id) } }
        }
        if (weekend.international.isNotEmpty()) {
            SectionTitle("Zahraniční soutěže (WDSF)", Icons.Rounded.Public)
            weekend.international.forEach { event -> InternationalEventCard(event) }
        }
    }
}

// An international competition: the club's couples, their categories and
// ranks; the names open the pages on worlddancesport.org.
@Composable
private fun InternationalEventCard(event: InternationalEvent) {
    val uri = LocalUriHandler.current
    val dates = if (event.dateFrom == event.dateTo) Dates.shortDay(event.dateFrom) else "${Dates.shortDay(event.dateFrom)} – ${Dates.shortDay(event.dateTo)}"

    Card(Modifier.clip(RoundedCornerShape(18.dp)), padding = 14) {
        Row(
            Modifier.clip(RoundedCornerShape(12.dp)).clickable { runCatching { uri.openUri(event.link) } },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                Modifier.size(40.dp).clip(RoundedCornerShape(12.dp)).background(P.subtle),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Rounded.Public, contentDescription = null, tint = P.accent, modifier = Modifier.size(21.dp))
            }
            Spacer(Modifier.width(14.dp))
            Column(Modifier.weight(1f)) {
                Text(event.title, color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                Muted(listOf(event.city, dates).filter { it.isNotEmpty() }.joinToString(" · "), 13)
            }
        }
        event.couples.forEach { couple ->
            Spacer(Modifier.padding(top = 10.dp))
            Text(
                couple.names,
                color = P.ink,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.clickable { runCatching { uri.openUri(couple.link) } },
            )
            couple.categories.forEach { category ->
                Spacer(Modifier.padding(top = 6.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        "${category.label} · ${Dates.shortDay(category.date)}",
                        color = P.inkMuted,
                        fontSize = 13.sp,
                        modifier = Modifier.weight(1f),
                    )
                    Spacer(Modifier.width(8.dp))
                    CompetitionChip(CompetitionText.internationalRank(category.rank), CompetitionText.internationalTone(category.rank))
                }
            }
        }
    }
}

// The reminder of entries closing soon; a tap opens the competition at ČSTS.
@Composable
private fun ClosingCard(events: List<ClosingCompetition>, onOpen: (String) -> Unit) {
    Card(padding = 14) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Rounded.Alarm, contentDescription = null, tint = P.accent, modifier = Modifier.size(20.dp))
                Spacer(Modifier.width(8.dp))
                Text("Blíží se konec přihlášek", color = P.ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
            }
            events.forEachIndexed { index, event ->
                if (index > 0) HorizontalDivider(color = P.line)
                Row(Modifier.fillMaxWidth().clickable { onOpen(event.link) }, verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(event.title, color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                        Muted(event.place, 13)
                        if (event.categories.isNotEmpty()) {
                            Muted("${if (event.entered) "Přihlášeno" else "Tvoje kategorie"}: ${event.categories.joinToString(", ")}", 13)
                        }
                        Spacer(Modifier.height(6.dp))
                        CompetitionChip(
                            if (event.entered) "máš přihlášku" else "přihlášky do ${CompetitionText.deadline(event.deadline)}",
                            if (event.entered) "final" else "medal",
                        )
                    }
                    Icon(Icons.Rounded.Public, contentDescription = null, tint = P.inkSoft, modifier = Modifier.size(18.dp))
                }
            }
        }
    }
}

// A later competition in Info: how many of the club go, until when entries are open.
@Composable
private fun UpcomingCompetitionCard(event: CompetitionEvent, onClick: () -> Unit) {
    val summary = listOfNotNull(
        if (event.mine) "Můj pár" else null,
        CompetitionText.entered(event.couples).ifEmpty { null },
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
        if (event.mine) add("Můj pár")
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
fun CompetitionEventScreen(eventId: Int, onCouple: (Int) -> Unit = {}, onBack: () -> Unit) {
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
            item { FollowCouplesCard(event, "Přihlášení z klubu", onCouple) }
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

        val me = Competitions.weekend?.me
        val trainers = me?.trainers
        if (
            event.mine && trainers != null &&
            event.categories.any { category -> category.status == "done" && category.entries.any { it.id in me?.competitorIds.orEmpty() } }
        ) {
            item(key = "trainer") { SendToTrainerCard(event.id, trainers) }
        }

        if (!event.isUpcoming && event.couples.isNotEmpty() && Competitions.weekend?.canFollow == true) {
            item { FollowCouplesCard(event, "Upozornění na výsledky", onCouple) }
        }

        if (PersonalCalendar.canAdd) {
            item(key = "going") { CompetitionGoingCard(event) }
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
                    "Výsledky jsou z webu ČSTS, obvykle pár minut po skončení kategorie. Zvonečkem u páru si zapneš upozornění jen na jeho výsledky z této soutěže, na všechny páry z klubu v Účtu → Nastavení aplikace."
                } else {
                    "Výsledky jsou z webu ČSTS, obvykle pár minut po skončení kategorie. Po přihlášení si můžeš zapnout upozornění na vybrané páry."
                },
            )
        }
    }
}

// Adding the competition to one's calendar, or taking it out, and who else
// from the club goes. Who competes there has it in the calendar anyway.
@Composable
private fun CompetitionGoingCard(event: CompetitionEvent) {
    val scope = rememberCoroutineScope()
    val going = event.going
    val isMine = going?.mine == true
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    Card(padding = 14) {
        if (event.mine && !isMine) {
            Text("Máš ji v kalendáři, tancuješ tam.", color = P.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
        } else {
            SecondaryButton(
                if (isMine) "Odebrat z kalendáře" else if (going == null) "Přidat do kalendáře" else "Jdu taky",
                Modifier.fillMaxWidth(),
                enabled = !saving,
                icon = Icons.Rounded.EventAvailable,
            ) {
                saving = true
                scope.launch {
                    runCatching {
                        if (going != null && isMine) PersonalCalendar.change("DELETE", mapOf("eventId" to going.eventId))
                        else PersonalCalendar.change("POST", mapOf("competitionId" to event.id))
                        Competitions.load()
                    }
                        .onSuccess { error = null }
                        .onFailure { error = it.message }
                    saving = false
                }
            }
        }
        going?.let { Muted("V kalendáři ji má: ${it.people.joinToString(", ")}", 13) }
        error?.let { ErrorBanner(it) }
    }
}

// The club's couples at a competition, signed in with a bell at each that
// turns on the notification of its results.
@Composable
private fun FollowCouplesCard(event: CompetitionEvent, title: String, onCouple: (Int) -> Unit) {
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
                Text(CompetitionText.entered(event.couples), color = P.inkSoft, fontSize = 12.sp)
            }
        }
        Column(Modifier.padding(top = 10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            // Couples first, then the soloists; headings only when there are both.
            val (solos, pairs) = event.couples.partition { it.isSolo }
            val mixed = solos.isNotEmpty() && pairs.isNotEmpty()
            (pairs + solos).forEachIndexed { index, couple ->
                if (mixed && index == 0) GroupTitle("Páry (${pairs.size})")
                if (mixed && index == pairs.size) GroupTitle("Sólo (${solos.size})")
                val on = couple.id in followed
                val favourite = couple.id in Competitions.favouriteIds
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Row(
                        Modifier.weight(1f).clip(RoundedCornerShape(10.dp)).clickable { onCouple(couple.id) },
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(
                            if (favourite) Icons.Rounded.Star else if (couple.isSolo) Icons.Rounded.Person else Icons.Rounded.People,
                            contentDescription = null,
                            tint = if (favourite) P.accent else P.inkSoft,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(Modifier.width(10.dp))
                        Column(Modifier.weight(1f)) {
                            Text(couple.names.ifEmpty { "Bez jména" }, color = P.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                            Text(couple.categories.joinToString(" · "), color = P.inkMuted, fontSize = 12.sp)
                        }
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
private fun GroupTitle(text: String) {
    Text(text, color = P.inkMuted, fontSize = 12.sp, fontWeight = FontWeight.Bold)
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

// In Info under the announcements: what the competitions screen holds.
@Composable
fun CompetitionsEntryCard(onOpen: () -> Unit) {
    val weekend = Competitions.weekend ?: return

    Card(Modifier.clip(RoundedCornerShape(18.dp)).clickable(onClick = onOpen), padding = 14) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier.size(40.dp).clip(RoundedCornerShape(12.dp)).background(Brush.linearGradient(P.gradient)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Rounded.EmojiEvents, contentDescription = null, tint = Color.White, modifier = Modifier.size(21.dp))
            }
            Spacer(Modifier.width(14.dp))
            Column(Modifier.weight(1f)) {
                Text("Soutěže", color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                Muted(CompetitionText.entrySummary(weekend), 13)
                weekend.closingText?.let {
                    Text("Končí přihlášky: $it", color = P.cleanup.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                }
            }
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = P.inkSoft)
        }
    }
}

// Every competition with the club's couples, the account's own (linked to
// ČSTS) and where it judges.
@Composable
fun CompetitionsScreen(onBack: () -> Unit) {
    var open by remember { mutableStateOf<Int?>(null) }
    var couple by remember { mutableStateOf<Int?>(null) }
    val uri = LocalUriHandler.current
    val weekend = Competitions.weekend

    couple?.let { id ->
        CoupleScreen(id) { couple = null }
        return
    }

    open?.let { id ->
        CompetitionEventScreen(id, onCouple = { couple = it }) { open = null }
        return
    }

    BackHandler(onBack = onBack)

    // A just linked IDT is looked up in ČSTS in a minute or two.
    LaunchedEffect(weekend?.me?.state) {
        if (weekend?.me?.state != "pending") return@LaunchedEffect
        repeat(4) {
            delay(45_000)
            Competitions.load()
            if (Competitions.weekend?.me?.state != "pending") return@LaunchedEffect
        }
    }

    ScreenScaffold(
        header = { SubHeader("Soutěže", null, onBack) },
        onRefresh = { Competitions.load() },
    ) {
        if (weekend == null) return@ScreenScaffold

        if (weekend.canFollow) item { CstsLinkCard(weekend.me) { couple = it } }

        if (weekend.closing.isNotEmpty()) item { ClosingCard(weekend.closing) { uri.openUri(it) } }

        if (weekend.favourites.isNotEmpty()) {
            item { SectionTitle("Oblíbené páry", Icons.Rounded.Star) }
            weekend.favourites.forEach { favourite ->
                item(key = "favourite-${favourite.id}") {
                    Card(Modifier.clip(RoundedCornerShape(18.dp)).clickable { couple = favourite.id }, padding = 14) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Box(
                                Modifier.size(40.dp).clip(RoundedCornerShape(12.dp)).background(P.subtle),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(Icons.Rounded.Star, contentDescription = null, tint = P.accent, modifier = Modifier.size(20.dp))
                            }
                            Spacer(Modifier.width(14.dp))
                            Column(Modifier.weight(1f)) {
                                Text(favourite.names, color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                                favourite.club?.takeIf { it.isNotEmpty() }?.let { Text(it, color = P.inkSoft, fontSize = 12.sp) }
                                Muted(favourite.next?.let { "${it.title} · ${Dates.dayTitle(it.date)}" } ?: "Teď nikam přihlášení", 13)
                            }
                            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = P.inkSoft)
                        }
                    }
                }
            }
        }

        if (weekend.canWatch) item { WatchCoupleCard() }

        if (weekend.judging.isNotEmpty()) {
            item { SectionTitle("Porotuješ", Icons.Rounded.Gavel) }
            weekend.judging.forEach { judging ->
                item(key = "judging-${judging.id}") {
                    Card(Modifier.clip(RoundedCornerShape(18.dp)).clickable { uri.openUri(judging.link) }, padding = 14) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Box(
                                Modifier.size(40.dp).clip(RoundedCornerShape(12.dp)).background(P.subtle),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(Icons.Rounded.Gavel, contentDescription = null, tint = P.accent, modifier = Modifier.size(20.dp))
                            }
                            Spacer(Modifier.width(14.dp))
                            Column(Modifier.weight(1f)) {
                                Text(judging.title, color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                                Muted(listOf(judging.city, Dates.dayTitle(judging.date)).filter { it.isNotEmpty() }.joinToString(" · "), 13)
                                Text(judging.roles.joinToString(", "), color = P.accent, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                            }
                            Icon(Icons.Rounded.Public, contentDescription = null, tint = P.inkSoft, modifier = Modifier.size(18.dp))
                        }
                    }
                }
            }
        }

        item { CompetitionsSection { open = it } }

        if (weekend.events.isEmpty() && weekend.upcoming.isEmpty() && weekend.international.isEmpty()) {
            item { EmptyCard(Icons.Rounded.EmojiEvents, "Zatím žádné soutěže", "Na příštích 6 týdnů není nikdo z klubu přihlášený.") }
        }

        weekend.calendarUrl?.let { calendar ->
            item {
                SecondaryButton("Moje soutěže do kalendáře", Modifier.fillMaxWidth(), icon = Icons.Rounded.EventAvailable) {
                    uri.openUri(googleCalendar(calendar))
                }
            }
        }
        item {
            FieldNote(
                "Data z webu ČSTS: přihlášky na 6 týdnů dopředu, výsledky obvykle pár minut po skončení kategorie. " +
                    "Hvězdičkou na stránce páru si ho přidáš do oblíbených: upozornění na jeho výsledky a konec přihlášek dostaneš ze všech soutěží. " +
                    "Zahraniční soutěže a výsledky jsou z webu WDSF.",
            )
        }
    }
}

// A trainer looks up a couple of any club by the name of one of the two and
// adds it to the favourites. ČSTS confirms that the dancer exists; it takes
// about one question a minute, so the answer may have to be waited for.
@Composable
private fun WatchCoupleCard() {
    val scope = rememberCoroutineScope()
    val uri = LocalUriHandler.current
    var query by remember { mutableStateOf("") }
    // What is being looked up: a name, then one of the people found.
    var name by remember { mutableStateOf<String?>(null) }
    var person by remember { mutableStateOf<FoundPerson?>(null) }
    var attempt by remember { mutableStateOf(0) }
    var found by remember { mutableStateOf<CoupleSearch?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var saving by remember { mutableStateOf(false) }

    // The address of a page at WDSF was written instead of a name.
    val isLink = person == null && name.orEmpty().contains("worlddancesport.org", ignoreCase = true)

    fun look(chosen: FoundPerson?) {
        if (chosen == null) name = query.trim()
        person = chosen
        found = null
        error = null
        attempt++
    }

    // Asks again until ČSTS has answered.
    LaunchedEffect(attempt) {
        val wanted = name ?: return@LaunchedEffect
        val body = person?.let { mapOf("idt" to it.idt) } ?: mapOf("name" to wanted)
        while (true) {
            try {
                found = Api.send<CoupleSearch>("POST", "/api/souteze/hledat", body)
            } catch (cancelled: kotlinx.coroutines.CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                error = failure.message ?: "Hledání se nepovedlo."
                return@LaunchedEffect
            }
            if (found?.state != "pending") return@LaunchedEffect
            delay(5_000)
        }
    }

    Card(padding = 14) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Rounded.People, contentDescription = null, tint = P.accent, modifier = Modifier.size(20.dp))
            Spacer(Modifier.width(8.dp))
            Text("Hlídat pár z jiného klubu", color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
        }
        Column(Modifier.padding(top = 10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Muted("Napiš jméno jednoho z páru. Ověříme v ČSTS, že existuje, a výsledky páru z ČSTS i WDSF pak uvidíš jen ty.", 13)
            Muted("Tančí za jinou zemi a pár tu není? Najdi tanečníka na webu WDSF a místo jména vlož odkaz na jeho stránku.", 13)
            Text(
                "Najít na webu WDSF",
                color = P.accent,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .clickable { runCatching { uri.openUri("https://www.worlddancesport.org/Athletes") } }
                    .padding(vertical = 4.dp),
            )
            Field("Jméno a příjmení, nebo odkaz z WDSF", query, { query = it }, placeholder = "tanečníka nebo tanečnice")
            PrimaryButton("Hledat", Modifier.fillMaxWidth(), enabled = query.trim().length >= 3) { look(null) }
            person?.let { Text(it.name, color = P.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold) }
            found?.couples.orEmpty().forEach { couple ->
                FoundRow(
                    couple.names,
                    listOf(couple.club, couple.detail).filter { it.isNotEmpty() }.joinToString(" · "),
                    if (couple.favourite) "★ hlídáš" else "Hlídat",
                    enabled = !couple.favourite && !saving,
                ) {
                    saving = true
                    error = null
                    scope.launch {
                        Competitions.setFavourite(couple.id, true)
                            .onSuccess {
                                query = ""
                                name = null
                                person = null
                                found = null
                                attempt++
                            }
                            .onFailure { error = it.message ?: "Nepodařilo se uložit." }
                        saving = false
                    }
                }
            }
            found?.people.orEmpty().forEach { item ->
                FoundRow(item.name, "${item.club.ifEmpty { "bez klubu" }} · IDT ${item.idt}", "Ukázat páry") { look(item) }
            }
            val current = found
            when {
                name == null || error != null -> Unit
                current == null || current.state == "pending" -> Row(verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(color = P.accent, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(10.dp))
                    Muted(
                        when {
                            isLink -> "Načítám páry z WDSF, může to trvat půl minuty…"
                            person == null -> "Hledám v ČSTS, může to trvat minutu až dvě…"
                            else -> "Načítám páry z ČSTS, může to trvat minutu až dvě…"
                        },
                        13,
                    )
                }
                current.state == "failed" -> Text(
                    if (isLink) "WDSF teď neodpovídá. Zkus to za pár minut." else "ČSTS teď neodpovídá. Zkus to za pár minut.",
                    color = P.busy.ink,
                    fontSize = 13.sp,
                )
                current.couples.isEmpty() && current.people.isEmpty() -> Muted(
                    when {
                        isLink -> "Na téhle stránce WDSF není žádný pár, který spolu teď tančí."
                        person == null -> "Takového tanečníka v ČSTS nenacházím. Zkontroluj, jak se jméno píše."
                        else -> "V ČSTS zatím nemá žádný pár ani sólové body."
                    },
                    13,
                )
            }
            error?.let { Text(it, color = P.busy.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold) }
        }
    }
}

@Composable
private fun FoundRow(title: String, detail: String, action: String, enabled: Boolean = true, onClick: () -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(title, color = P.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
            if (detail.isNotEmpty()) Muted(detail, 12)
        }
        Text(
            action,
            color = P.accent,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier
                .clip(RoundedCornerShape(8.dp))
                .clickable(enabled = enabled, onClick = onClick)
                .padding(horizontal = 10.dp, vertical = 12.dp),
        )
    }
}

// Links the account to its ČSTS member by IDT.
@Composable
private fun CstsLinkCard(me: CompetitionMe?, onCouple: (Int) -> Unit) {
    val scope = rememberCoroutineScope()
    val uri = LocalUriHandler.current
    var idt by remember { mutableStateOf("") }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun save(value: Int?) {
        saving = true
        error = null
        scope.launch {
            Competitions.link(value)
                .onSuccess { idt = "" }
                .onFailure { error = it.message ?: "Nepodařilo se uložit." }
            saving = false
        }
    }

    Card(padding = 14) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Rounded.Link, contentDescription = null, tint = P.accent, modifier = Modifier.size(20.dp))
            Spacer(Modifier.width(8.dp))
            Text("Můj ČSTS", color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
        }
        Column(Modifier.padding(top = 10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (me != null) {
                when (me.state) {
                    "linked" -> {
                        Text("${me.name.orEmpty()} · IDT ${me.idt}", color = P.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                        Muted("Tvoje soutěže jsou označené „Můj pár“, výsledky tvého páru ti přijdou samy a uvidíš, kde porotuješ.", 13)
                        me.competitorIds.firstOrNull()?.let { own ->
                            Text(
                                "Body a výsledky mého páru",
                                color = P.accent,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.clip(RoundedCornerShape(8.dp)).clickable { onCouple(own) }.padding(vertical = 4.dp),
                            )
                        }
                    }
                    "notFound" -> Text("IDT ${me.idt} v ČSTS nenacházím. Zkontroluj číslo a zkus to znovu.", color = P.busy.ink, fontSize = 13.sp)
                    else -> Row(verticalAlignment = Alignment.CenterVertically) {
                        CircularProgressIndicator(color = P.accent, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(10.dp))
                        Muted("Hledám IDT ${me.idt} v ČSTS, chvilku to trvá…", 13)
                    }
                }
                Text(
                    if (me.state == "linked") "Zrušit propojení" else "Zadat jiné IDT",
                    color = P.accent,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.clip(RoundedCornerShape(8.dp)).clickable(enabled = !saving) { save(null) }.padding(vertical = 4.dp),
                )
            } else {
                Muted("Propoj účet se svým číslem IDT z ČSTS: uvidíš svoje soutěže, výsledky tvého páru ti přijdou samy a trenéři uvidí, kde porotují.", 13)
                Field("IDT", idt, { value -> idt = value.filter { it.isDigit() }.take(8) }, placeholder = "např. 10512345", keyboard = KeyboardType.Number)
                PrimaryButton("Propojit", Modifier.fillMaxWidth(), enabled = idt.isNotEmpty(), working = saving) { save(idt.toIntOrNull()) }
                Text(
                    "Najít svoje IDT na webu ČSTS",
                    color = P.accent,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier
                        .clip(RoundedCornerShape(8.dp))
                        .clickable { uri.openUri("https://www.csts.cz/dancesport/evidence/lide") }
                        .padding(vertical = 4.dp),
                )
            }
            error?.let { Text(it, color = P.busy.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold) }
        }
    }
}

// A couple of the club: class and points, next competitions, results of the
// last year; a star makes it a favourite.
@Composable
fun CoupleScreen(competitorId: Int, onBack: () -> Unit) {
    val scope = rememberCoroutineScope()
    var profile by remember { mutableStateOf<CoupleProfile?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var saving by remember { mutableStateOf(false) }

    // fromCsts: class and points from ČSTS again (the page pulled down).
    suspend fun load(fromCsts: Boolean = false) {
        runCatching { Api.get<CoupleProfile>("/api/souteze/par/$competitorId" + if (fromCsts) "?nacist=1" else "") }
            .onSuccess {
                profile = it
                error = null
            }
            .onFailure { error = it.message }
    }

    BackHandler(onBack = onBack)
    LaunchedEffect(competitorId) { load() }

    ScreenScaffold(
        header = { SubHeader(profile?.names ?: "Pár", if (profile?.mine == true) "Můj pár" else null, onBack) },
        onRefresh = { load(fromCsts = true) },
    ) {
        error?.let { item { ErrorBanner(it) } }
        val current = profile ?: return@ScreenScaffold

        if (Competitions.weekend?.canFollow == true && !current.mine) {
            item {
                PrimaryButton(
                    if (current.favourite) "Odebrat z oblíbených" else "Přidat do oblíbených",
                    Modifier.fillMaxWidth(),
                    working = saving,
                    icon = if (current.favourite) Icons.Rounded.Star else Icons.Rounded.StarBorder,
                ) {
                    saving = true
                    scope.launch {
                        Competitions.setFavourite(current.id, !current.favourite)
                            .onSuccess { load() }
                            .onFailure { error = it.message }
                        saving = false
                    }
                }
            }
        }

        current.ranking?.takeIf { it.isNotEmpty() }?.let { ranking ->
            item {
                Card(padding = 14) {
                    Text("Třída a body", color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                    Column(Modifier.padding(top = 10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        ranking.forEach { item ->
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text(listOf(item.discipline, item.series).filter { it.isNotEmpty() }.joinToString(" · "), color = P.ink, fontSize = 14.sp)
                                    if (item.partner.isNotEmpty()) Text("s ${item.partner}", color = P.inkSoft, fontSize = 12.sp)
                                }
                                Text(
                                    "${item.className.ifEmpty { "–" }} · ${item.points} b. · ${item.finals}× finále",
                                    color = P.ink,
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                        }
                    }
                }
            }
        }

        if (current.upcoming.isNotEmpty()) {
            item { SectionTitle("Přihlášky", Icons.Rounded.EventAvailable) }
            current.upcoming.forEach { upcoming ->
                item(key = "upcoming-${upcoming.id}") {
                    Card(padding = 14) {
                        Text(upcoming.title, color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                        Muted(listOf(upcoming.city, Dates.dayTitle(upcoming.date)).filter { it.isNotEmpty() }.joinToString(" · "), 13)
                        Text(upcoming.categories.joinToString(" · "), color = P.inkSoft, fontSize = 12.sp)
                    }
                }
            }
        }

        current.history?.takeIf { it.isNotEmpty() }?.let { history ->
            item { SectionTitle("Výsledky za poslední rok", Icons.Rounded.EmojiEvents) }
            history.forEach { event ->
                item(key = "history-${event.id}-${event.date}") {
                    Card(padding = 14) {
                        Text(event.title, color = P.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                        Muted(listOf(event.city, Dates.dayTitle(event.date)).filter { it.isNotEmpty() }.joinToString(" · "), 12)
                        Column(Modifier.padding(top = 6.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            event.items.forEach { item ->
                                Row {
                                    Text(item.label, color = P.ink, fontSize = 13.sp, modifier = Modifier.weight(1f))
                                    Text(
                                        buildList {
                                            // Abroad the number of couples is not known.
                                            add(
                                                when {
                                                    item.rank.isEmpty() -> "–"
                                                    item.count > 0 -> "${item.rank} z ${item.count}"
                                                    else -> "${item.rank} místo"
                                                },
                                            )
                                            if (item.isFinal) add("finále")
                                            if (item.points > 0) add("+${item.points} b.")
                                        }.joinToString(" · "),
                                        color = if (item.isFinal) P.accent else P.inkMuted,
                                        fontSize = 13.sp,
                                        fontWeight = if (item.isFinal) FontWeight.Bold else FontWeight.Normal,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        item {
            FieldNote(
                if (current.id < 0) {
                    "Soutěže a výsledky z webu WDSF. Obnovují se dvakrát denně, v den soutěže každou půlhodinu."
                } else if (current.refreshing) {
                    "Třídu a body načítám z ČSTS znovu. Za pár minut stáhni stránku dolů a uvidíš nové."
                } else if (current.favourite || current.mine) {
                    "Třída, body a výsledky z webu ČSTS. Obnovují se jednou denně, stažením stránky dolů hned."
                } else {
                    "Body a výsledky se načtou, až si pár přidáš do oblíbených."
                },
            )
        }
    }
}

// The own couple's results at the competition to the trainers chosen in the
// diary, with an optional message.
@Composable
private fun SendToTrainerCard(eventId: Int, trainers: List<String>) {
    val scope = rememberCoroutineScope()
    var note by remember { mutableStateOf("") }
    var sending by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    var isError by remember { mutableStateOf(false) }

    Card(padding = 14) {
        Text("Výsledek trenérovi", color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
        if (trainers.isEmpty()) {
            FieldNote("Výsledek můžeš poslat trenérovi, až si ho vybereš v Deníku (Účet).")
        } else {
            Field("Vzkaz (nepovinné)", note, { note = it.take(300) }, placeholder = "jak se ti tančilo")
            PrimaryButton(
                "Poslat výsledek trenérovi",
                Modifier.fillMaxWidth().padding(top = 8.dp),
                working = sending,
                icon = Icons.AutoMirrored.Rounded.Send,
            ) {
                sending = true
                scope.launch {
                    runCatching {
                        Api.send<MessageResponse>("POST", "/api/souteze/trenerum", mapOf("eventId" to eventId, "note" to note))
                    }
                        .onSuccess {
                            isError = false
                            message = it.message ?: "Posláno."
                            note = ""
                        }
                        .onFailure {
                            isError = true
                            message = it.message
                        }
                    sending = false
                }
            }
            Text(
                message ?: "Dostane: ${trainers.joinToString(", ")}. Soutěž se ti sama zapíše do deníku.",
                color = if (isError) P.busy.ink else P.inkSoft,
                fontSize = 12.sp,
                modifier = Modifier.padding(top = 6.dp),
            )
        }
    }
}
