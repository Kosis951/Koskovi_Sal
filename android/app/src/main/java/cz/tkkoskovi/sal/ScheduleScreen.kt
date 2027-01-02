package cz.tkkoskovi.sal

import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.graphics.Color
import androidx.compose.material3.Icon
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.Box
import androidx.compose.material.icons.rounded.SwapHoriz
import androidx.compose.material.icons.rounded.PersonSearch
import androidx.compose.material.icons.rounded.MoreHoriz
import androidx.compose.material.icons.rounded.LocalCafe
import androidx.compose.material.icons.rounded.HowToReg
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.EventAvailable
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.rememberScrollState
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
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch

class ScheduleModel {
    var schedule by mutableStateOf<PublicScheduleResponse?>(null)
        private set
    // The published schedules, one per trainer, and their parsed days.
    var entries by mutableStateOf<List<ScheduleEntry>>(emptyList())
        private set
    private var parsed by mutableStateOf<Map<Int, List<ScheduleDay>>>(emptyMap())
    // The trainer whose schedule is shown.
    var selectedId by mutableStateOf<Int?>(null)
    var error by mutableStateOf<String?>(null)

    val selected: ScheduleEntry? get() = entries.firstOrNull { it.id == selectedId } ?: entries.firstOrNull()
    // The shown trainer's days.
    val days: List<ScheduleDay> get() = selected?.let { parsed[it.id] }.orEmpty()
    // All trainers' days (the dancer's own lessons).
    val allDays: List<ScheduleDay> get() = entries.flatMap { parsed[it.id].orEmpty() }

    // "út 13. 1." or "út 13. 1. – čt 15. 1.": when the trainer teaches.
    fun datesOf(id: Int): String {
        val keys = parsed[id].orEmpty().mapNotNull { it.dateKey }.sorted()
        if (keys.isEmpty()) return ""
        return listOf(keys.first(), keys.last()).distinct().joinToString(" – ") { Dates.shortDay(it) }
    }

    val isPublished get() = schedule?.published == true

    // People can take the shown trainer's free times.
    val isSignupOpen get() = isPublished && selected?.signup == true

    // Who signed up by themselves can also sign off, without asking anybody.
    fun canSignOff(date: String, start: String?) = schedule?.signOff.orEmpty().contains("$date|$start")

    // The server's list of the dancer's lessons (null: an older web).
    val mineKeys: Set<String>? get() = schedule?.mine?.toSet()

    // A lesson can be asked to be cancelled until a week before the visiting
    // trainer's first day, and to be moved until two days before it (the
    // organiser may not manage it). Later only in person with the organiser.
    // The web checks the same.
    val cancelUntil: String?
        get() = days.mapNotNull { it.dateKey }.minOrNull()?.let { Dates.addDays(-7, it) }

    val canCancel get() = cancelUntil?.let { Dates.todayKey() <= it } == true

    fun canMove(date: String, start: String?) = canMoveAt(date, start)

    companion object {
        // How long before their lesson people are to be there.
        const val arriveMinutes = 15

        // Signs up for a free time ("POST") or off again ("DELETE").
        suspend fun changeSignUp(method: String, schedule: Int, date: String, start: String, name: String = ""): String =
            Api.send<MessageResponse>(
                method,
                "/api/rozpis/zapis",
                mapOf("date" to date, "id" to schedule, "name" to name, "start" to start),
            ).message ?: "Hotovo."

        // Minutes from now to `start` on `date` (as minutesUntil on the web).
        fun minutesUntil(date: String, start: String): Long {
            val today = Dates.date(Dates.todayKey())
            val day = Dates.date(date)
            val days = if (today != null && day != null) java.time.temporal.ChronoUnit.DAYS.between(today, day) else 0L
            return days * 24 * 60 + Dates.minutes(start) - Dates.minutes(Dates.nowTime())
        }

        // Moving or swapping a lesson can be asked for until 4 hours before it.
        fun canMoveAt(date: String, start: String?) = start != null && minutesUntil(date, start) >= 4 * 60
    }

    suspend fun load() {
        runCatching { Api.get<PublicScheduleResponse>("/api/rozpis") }
            .onSuccess {
                schedule = it
                // Hall managers also get the unpublished drafts; those are for Správa only.
                val published = it.schedules.orEmpty().filter { entry -> entry.published }
                entries = published.ifEmpty {
                    if (it.published) listOf(ScheduleEntry(0, it.title, it.body, true)) else emptyList()
                }
                val today = Dates.todayKey()
                parsed = entries.associate { entry -> entry.id to ScheduleParser.parse(entry.body, today) }
                if (entries.none { entry -> entry.id == selectedId }) selectedId = entries.firstOrNull()?.id
                error = null
            }
            .onFailure { error = it.message }
    }
}

private data class RowRef(val day: ScheduleDay, val row: ScheduleRow)

private val trainerPrefix = Regex("^\\s*(externí trenér|lekce|rozpis)\\s*[-–—:]\\s*", RegexOption.IGNORE_CASE)
private val trainerDash = Regex("\\s+[-–—]\\s+")

// Who comes, from the schedule's title: "Externí trenér – Massimo",
// "Novotný - 1200 lekce" (the second is the detail). As scheduleTrainer on the web.
private fun scheduleTrainer(title: String): Pair<String, String> {
    val parts = title.replace(trainerPrefix, "").trim().split(trainerDash, limit = 2)
    return parts[0].ifBlank { "Externí trenér" } to parts.getOrElse(1) { "" }
}

// The trainer's name, big and in the club's colours (the shown one).
@Composable
private fun TrainerCard(title: String, dates: String, isOn: Boolean, onClick: (() -> Unit)?) {
    val (name, detail) = scheduleTrainer(title)
    val shape = RoundedCornerShape(18.dp)
    val muted = if (isOn) Color.White.copy(alpha = 0.85f) else P.inkMuted
    Column(
        Modifier
            .fillMaxWidth()
            .clip(shape)
            .then(if (isOn) Modifier.background(brandBrush) else Modifier.background(P.surface).border(1.dp, P.line, shape))
            .clickable(enabled = onClick != null) { onClick?.invoke() }
            .padding(horizontal = 18.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text("EXTERNÍ TRENÉR", color = muted, fontSize = 12.sp, fontWeight = FontWeight.Bold)
        Text(name, color = if (isOn) Color.White else P.ink, fontSize = 30.sp, lineHeight = 35.sp, fontWeight = FontWeight.ExtraBold)
        val more = listOf(dates, detail).filter { it.isNotBlank() }.joinToString("  ·  ")
        if (more.isNotEmpty()) Text(more, color = muted, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
fun ScheduleScreen(model: ScheduleModel, session: SessionModel, onSignIn: () -> Unit) {
    val scope = rememberCoroutineScope()
    var requesting by remember { mutableStateOf<RowRef?>(null) }
    // The free time to sign up for.
    var signingUp by remember { mutableStateOf<RowRef?>(null) }
    var naming by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf<String?>(null) }
    // The day shown (null: today or the next day of the schedule; "all").
    var dayChoice by remember { mutableStateOf<String?>(null) }
    val today = Dates.todayKey()
    val now = Dates.minutes(Dates.nowTime())
    val name = session.scheduleName

    fun isMine(day: ScheduleDay, row: ScheduleRow): Boolean {
        if (row.kind != RowKind.Lesson) return false
        model.mineKeys?.let { return "${day.dateKey}|${row.start}" in it }
        return name != null && ScheduleParser.belongsTo(row.text, name)
    }

    // Another account sees (and may do) something else in the schedule; also
    // back from signing in.
    LaunchedEffect(session.isSignedIn) { model.load() }

    fun isAhead(day: ScheduleDay, row: ScheduleRow) =
        day.dateKey != null && row.start != null && ScheduleModel.minutesUntil(day.dateKey, row.start) > 0

    // Offered to somebody waiting.
    fun isHeld(day: ScheduleDay, row: ScheduleRow) =
        row.kind == RowKind.Free && "${day.dateKey}|${row.start}" in model.selected?.waitlist?.held.orEmpty()

    fun isPast(day: ScheduleDay, row: ScheduleRow): Boolean {
        val key = day.dateKey ?: return false
        return key < today || (key == today && Dates.minutes(row.end ?: "00:00") <= now)
    }

    ScreenScaffold(header = {
        BrandHeader("Lekce", "Externí trenér")
        LessonsSwitcher(session)
    }, onRefresh = { model.load() }) {
        model.error?.let { item { ErrorBanner(it) } }
        notice?.let { item { NoticeBanner(it) } }

        if (model.schedule != null && !model.isPublished) {
            item {
                EmptyCard(
                    Icons.Rounded.CalendarMonth,
                    "Není naplánován externí trenér",
                    "Až přijede, najdeš tu jeho rozpis a tvoje lekce se zvýrazní.",
                )
            }
            return@ScreenScaffold
        }

        // Whose lessons these are. More visiting trainers at once: one card each.
        if (model.entries.isNotEmpty()) {
            item(key = "trainers") {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    val hasMore = model.entries.size > 1
                    if (hasMore) Text("Vyber trenéra", color = P.ink, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                    model.entries.forEach { entry ->
                        TrainerCard(
                            entry.title,
                            model.datesOf(entry.id),
                            isOn = !hasMore || entry.id == model.selected?.id,
                            onClick = if (hasMore) {
                                {
                                    model.selectedId = entry.id
                                    dayChoice = null
                                }
                            } else {
                                null
                            },
                        )
                    }
                }
            }
        }

        // Waiting for a time: when nothing is free (or the person waits
        // already). A lesson offered for 2 hours comes before everything.
        val waitlist = model.selected?.waitlist
        val hasOffer = waitlist?.mine?.offer != null
        fun waitlistCard() {
            if (!model.isSignupOpen || waitlist == null) return
            val ahead = model.days.flatMap { day -> day.rows.filter { isAhead(day, it) }.map { RowRef(day, it) } }
            val hasFree = ahead.any { (day, row) -> row.kind == RowKind.Free && !isHeld(day, row) }
            if (ahead.isEmpty() || (hasFree && waitlist.mine == null)) return
            item(key = "waitlist") {
                WaitlistCard(
                    schedule = model.selected?.id ?: 0,
                    waitlist = waitlist,
                    names = model.schedule?.signupNames.orEmpty(),
                    isSignedIn = session.isSignedIn,
                    onSignIn = onSignIn,
                    onTake = { offer ->
                        signingUp = ahead.firstOrNull { (day, row) -> day.dateKey == offer.date && row.start == offer.start }
                    },
                ) { result ->
                    notice = result.getOrNull()
                    scope.launch {
                        model.load()
                        result.exceptionOrNull()?.let { model.error = it.message }
                    }
                }
            }
        }
        if (hasOffer) waitlistCard()

        // "Is this you?" – lessons found by the account's surname.
        model.schedule?.linkSuggestion?.takeIf { session.isSignedIn }?.let { suggestion ->
            item {
                Card {
                    CardTitle("Tohle jsi ty?", Icons.Rounded.PersonSearch)
                    Text(suggestion, color = P.accent, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
                    Muted("V rozpisu jsme našli tvoje příjmení. Když potvrdíš, budeš tu mít své lekce (i partnerovy) a připomínky k nim.")
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                        listOf(true to "Ano, to jsem já", false to "Nejsem").forEach { (confirm, label) ->
                            val action = {
                                scope.launch {
                                    runCatching {
                                        Api.send<MessageResponse>("POST", "/api/account/schedule-link", mapOf("confirm" to confirm))
                                    }
                                        .onSuccess { notice = it.message }
                                        .onFailure { model.error = it.message }
                                    model.load()
                                }
                                Unit
                            }
                            if (confirm) PrimaryButton(label, Modifier.weight(1f), onClick = action)
                            else SecondaryButton(label, Modifier.weight(1f), onClick = action)
                        }
                    }
                }
            }
        }

        // The dancer's own lessons, found by their name in the schedule.
        item {
            Card(Modifier.tourTarget(TourTarget.ScheduleMine)) {
                CardTitle("Moje lekce", Icons.Rounded.HowToReg)
                if (!session.isSignedIn) {
                    Muted("Přihlas se a propoj účet se svým jménem v rozpisu – tvoje lekce se tu ukážou samy.")
                    SecondaryButton("Přihlásit se", onClick = onSignIn)
                } else if (name == null && model.allDays.none { day -> day.rows.any { isMine(day, it) } }) {
                    Muted("Najdeme tě podle příjmení z profilu, nebo napiš, jak tě trenér v rozpisu píše.")
                    SecondaryButton("Napsat jméno z rozpisu") { naming = true }
                } else {
                    val mine = model.allDays.flatMap { day -> day.rows.filter { isMine(day, it) }.map { RowRef(day, it) } }
                    if (mine.isEmpty()) {
                        Muted("V rozpisu teď nejsi (hledáme „${name.orEmpty()}“).")
                    }
                    mine.forEach { ref ->
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(P.training.background)
                                .padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                ref.day.dateKey?.let { Dates.dayTitle(it) } ?: "",
                                color = P.ink,
                                fontSize = 15.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.weight(1f),
                            )
                            Text("${ref.row.start}–${ref.row.end}", color = P.accent, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                    Text(
                        if (name != null) "Jméno v rozpisu: $name · změnit" else "Zadat jméno z rozpisu ručně",
                        color = P.accent,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.clickable { naming = true },
                    )
                }
            }
        }

        // Swaps of lessons waiting for (or done after) everybody's consent.
        model.schedule?.swaps.orEmpty().forEach { swap ->
            item(key = "swap-${swap.id}") {
                SwapCard(swap) { action ->
                    scope.launch {
                        runCatching {
                            Api.send<MessageResponse>("PATCH", "/api/rozpis/prohozeni/${Api.segment(swap.id)}", mapOf("action" to action))
                        }
                            .onSuccess { notice = it.message }
                            .onFailure { model.error = it.message }
                        model.load()
                    }
                }
            }
        }

        if (model.isSignupOpen) {
            // The times still ahead that somebody has or can have.
            val ahead = model.days.flatMap { day ->
                day.rows.filter { (it.kind == RowKind.Free || it.kind == RowKind.Lesson) && isAhead(day, it) }
            }
            val free = model.days.sumOf { day -> day.rows.count { it.kind == RowKind.Free && isAhead(day, it) && !isHeld(day, it) } }
            item(key = "signup") {
                Card(Modifier.tourTarget(TourTarget.ScheduleSignup), padding = 14) {
                    Row {
                        Icon(Icons.Rounded.EventAvailable, contentDescription = null, tint = P.accent, modifier = Modifier.size(24.dp))
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(
                                if (free > 0) "Zapiš se na lekci – volných časů: $free z ${ahead.size}" else "Všechny časy jsou obsazené",
                                color = P.ink,
                                fontSize = 15.sp,
                                fontWeight = FontWeight.Bold,
                            )
                            Text(
                                "Na lekci přijď ${ScheduleModel.arriveMinutes} minut předem.",
                                color = P.ink,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                            Muted(
                                listOfNotNull(
                                    when {
                                        free > 0 -> "Klepni na volný čas. Kdo dřív přijde, ten ho má."
                                        waitlist?.mine != null -> null
                                        else -> "Přidej se mezi náhradníky a když se někdo odepíše, nabídneme ti jeho čas."
                                    },
                                    model.selected?.signupLimit?.let { "Každý si může zapsat nejvýš $it×." },
                                    model.cancelUntil?.let {
                                        if (model.canCancel) "Odepsat se jde do ${Dates.dayTitle(it)}, potom jen do hodiny po zápisu."
                                        else "Odepsat se jde do hodiny po zápisu."
                                    },
                                    "Jména ostatních se ukážou až první den.".takeIf {
                                        model.days.any { day -> day.rows.any { it.text == ScheduleParser.hiddenName } }
                                    },
                                ).joinToString(" "),
                                13,
                            )
                        }
                    }
                }
            }
        }

        if (!hasOffer) waitlistCard()

        if (model.days.isNotEmpty()) {
            item {
                Card(padding = 14) {
                    Row {
                        Icon(Icons.Rounded.SwapHoriz, contentDescription = null, tint = P.accent, modifier = Modifier.size(24.dp))
                        Spacer(Modifier.width(12.dp))
                        Box(Modifier.weight(1f)) {
                        Muted(
                        (if (model.canCancel) {
                            "Nemůžeš na lekci? Klepni na svůj řádek: zrušit ji jde do ${model.cancelUntil?.let { Dates.dayTitle(it) }} (týden před příjezdem trenéra), "
                        } else {
                            "Zrušit lekci už přes rozpis nejde (šlo týden před příjezdem trenéra). "
                        }) + "o přesun nebo prohození můžeš požádat nejpozději 4 hodiny před lekcí (prohození pak ostatní potvrdí do 2 hodin před) – nemusí ale vyjít. Potom už jen po osobní domluvě s organizátorem.",
                            13,
                        )
                        }
                    }
                }
            }
        }

        // One day at a time, so the schedule needs no long scrolling.
        val keys = model.days.mapNotNull { it.dateKey }
        val canPick = keys.size > 1 && keys.size == model.days.size
        val shown = when {
            !canPick -> "all"
            dayChoice == "all" || dayChoice in keys -> dayChoice!!
            else -> keys.firstOrNull { it >= today } ?: "all"
        }
        if (canPick) {
            item(key = "days") {
                Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    keys.forEach { key ->
                        val on = key == shown
                        Column(
                            Modifier
                                .height(48.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(if (on) P.accent else P.surface)
                                .border(1.dp, if (on) P.accent else P.line, RoundedCornerShape(12.dp))
                                .clickable { dayChoice = key }
                                .alpha(if (key < today && !on) 0.6f else 1f)
                                .padding(horizontal = 12.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.Center,
                        ) {
                            Text(
                                if (key == today) "DNES" else Dates.shortWeekday(key).uppercase(),
                                color = if (on) Color.White.copy(alpha = 0.85f) else P.inkMuted,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                            )
                            Text(
                                "${Dates.dayNumber(key)}. ${key.substring(5, 7).toInt()}.",
                                color = if (on) Color.White else P.ink,
                                fontSize = 15.sp,
                                fontWeight = FontWeight.Black,
                            )
                        }
                    }
                    Box(
                        Modifier
                            .height(48.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(if (shown == "all") P.accent else P.surface)
                            .border(1.dp, if (shown == "all") P.accent else P.line, RoundedCornerShape(12.dp))
                            .clickable { dayChoice = "all" }
                            .padding(horizontal = 12.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            "Všechny dny",
                            color = if (shown == "all") Color.White else P.inkMuted,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }
        }

        model.days.filter { shown == "all" || it.dateKey == shown }.forEachIndexed { index, day ->
            item(key = "day-${model.selected?.id}-${day.dateKey ?: index}") {
                Card {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            day.dateKey?.let { dayTitleCapital(it) } ?: "Rozpis",
                            color = P.ink,
                            fontSize = 20.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.weight(1f),
                        )
                        if (day.dateKey == today) Badge("Dnes", P.free)
                    }
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    day.rows.forEach { row ->
                        val past = isPast(day, row)
                        val current = day.dateKey == today && row.start != null && row.end != null &&
                            Dates.minutes(row.start) <= now && now < Dates.minutes(row.end)
                        val canRequest = row.kind == RowKind.Lesson && row.text != ScheduleParser.hiddenName && !past && day.dateKey != null &&
                            (model.canCancel || model.canMove(day.dateKey, row.start) || model.canSignOff(day.dateKey, row.start))
                        val canSignUp = model.isSignupOpen && row.kind == RowKind.Free && isAhead(day, row) && !isHeld(day, row)
                        ScheduleRowView(row, past, current && !canSignUp, isMine(day, row), canRequest, canSignUp, held = isHeld(day, row)) {
                            when {
                                canRequest -> requesting = RowRef(day, row)
                                !canSignUp || Tour.isActive -> Unit
                                session.isSignedIn -> signingUp = RowRef(day, row)
                                else -> onSignIn()
                            }
                        }
                    }
                    }
                }
            }
        }
    }

    requesting?.let { ref ->
        val date = ref.day.dateKey.orEmpty()
        ScheduleRequestSheet(
            ref,
            model.days,
            session,
            model.canCancel,
            model.canMove(date, ref.row.start),
            signOffFrom = model.selected?.id?.takeIf { model.canSignOff(date, ref.row.start) },
            onDismiss = { requesting = null },
        ) { message ->
            notice = message
            requesting = null
            scope.launch { model.load() }
        }
    }

    signingUp?.let { ref ->
        ScheduleSignUpSheet(ref, model.selected?.id ?: 0, scheduleTrainer(model.selected?.title.orEmpty()).first, (listOfNotNull(model.selected?.waitlist?.mine?.name) + model.schedule?.signupNames.orEmpty()).distinct(), onDismiss = { signingUp = null }) { message ->
            notice = message
            model.error = null
            signingUp = null
            scope.launch { model.load() }
        }
    }

    if (naming) {
        ScheduleNameSheet(name.orEmpty(), onDismiss = { naming = false }) {
            naming = false
            scope.launch { session.refresh() }
        }
    }
}

@Composable
internal fun ScheduleRowView(
    row: ScheduleRow,
    past: Boolean,
    current: Boolean,
    mine: Boolean,
    canRequest: Boolean = false,
    canSignUp: Boolean = false,
    held: Boolean = false,
    onClick: () -> Unit,
) {
    if (row.kind == RowKind.Note) {
        Muted(row.text, 13)
        return
    }
    val isHidden = row.text == ScheduleParser.hiddenName
    val style = when (row.kind) {
        RowKind.Pause -> P.closed
        RowKind.Group -> P.event
        RowKind.Free -> P.free
        else -> if (current) P.free else if (isHidden) P.closed else P.training
    }
    val line = when {
        mine -> P.accent
        row.kind == RowKind.Lesson && !current -> Color.Transparent
        else -> style.line
    }
    val shape = RoundedCornerShape(12.dp)
    Row(
        Modifier
            .fillMaxWidth()
            .alpha(if (past) 0.45f else 1f)
            .clip(shape)
            .background(style.background)
            .border(if (mine) 2.dp else 1.dp, line, shape)
            .clickable(enabled = canRequest || canSignUp, onClick = onClick)
            .padding(horizontal = 12.dp, vertical = if (row.kind == RowKind.Pause) 8.dp else 11.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        TimeColumn(row.start.orEmpty(), row.end, style.ink)
        val icon = when (row.kind) {
            RowKind.Group -> Icons.Rounded.Groups
            RowKind.Pause -> Icons.Rounded.LocalCafe
            else -> null
        }
        if (icon != null) {
            Icon(icon, contentDescription = null, tint = style.ink, modifier = Modifier.size(20.dp))
            Spacer(Modifier.width(7.dp))
        }
        Text(
            row.label.ifBlank { "–" },
            color = style.ink,
            fontSize = if (row.kind == RowKind.Pause) 15.sp else 17.sp,
            lineHeight = 22.sp,
            fontWeight = when (row.kind) {
                RowKind.Group -> FontWeight.Bold
                RowKind.Pause -> FontWeight.Normal
                else -> if (isHidden) FontWeight.Normal else FontWeight.SemiBold
            },
            fontStyle = if (row.kind == RowKind.Pause) FontStyle.Italic else FontStyle.Normal,
            modifier = Modifier.weight(1f),
        )
        if (mine) {
            Spacer(Modifier.width(6.dp))
            Badge("Ty", P.event)
        }
        if (canSignUp) {
            Spacer(Modifier.width(6.dp))
            Text(
                "+ Zapsat se",
                color = Color.White,
                fontSize = 13.sp,
                fontWeight = FontWeight.Bold,
                maxLines = 1,
                modifier = Modifier
                    .clip(RoundedCornerShape(50))
                    .background(P.accent)
                    .padding(horizontal = 12.dp, vertical = 6.dp),
            )
        } else if (held) {
            Spacer(Modifier.width(6.dp))
            Badge("čeká na náhradníka", P.cleanup)
        } else if (current) {
            Spacer(Modifier.width(6.dp))
            Badge("Teď", P.free)
        } else if (canRequest) {
            Spacer(Modifier.width(6.dp))
            Icon(
                Icons.Rounded.MoreHoriz,
                contentDescription = "Zrušit nebo přesunout",
                tint = style.ink.copy(alpha = 0.6f),
                modifier = Modifier.size(22.dp),
            )
        }
    }
}

@Composable
private fun ScheduleRequestSheet(
    ref: RowRef,
    // The whole schedule, to pick where to move the lesson.
    days: List<ScheduleDay>,
    session: SessionModel,
    canCancel: Boolean,
    canMove: Boolean,
    // The schedule's id: this lesson the account can sign off from by itself.
    signOffFrom: Int?,
    onDismiss: () -> Unit,
    onDone: (String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var kind by remember { mutableStateOf(if (signOffFrom != null) "off" else if (canCancel) "cancel" else "move") }
    val kinds = listOfNotNull(
        if (signOffFrom != null) "off" to "Odepsat se" else if (canCancel) "cancel" to "Zrušit" else null, if (canMove) "move" to "Přesunout" else null)
    var preferred by remember { mutableStateOf("") }
    // Another couple's lesson to swap with.
    var target by remember { mutableStateOf<RowRef?>(null) }
    val today = Dates.todayKey()
    val options = days.filter { (it.dateKey ?: "") >= today }.flatMap { day ->
        day.rows
            .filter {
                (it.kind == RowKind.Lesson || it.kind == RowKind.Free) && it.start != null && !(day.dateKey == ref.day.dateKey && it.start == ref.row.start) &&
                    ScheduleModel.canMoveAt(day.dateKey.orEmpty(), it.start)
            }
            .map { RowRef(day, it) }
    }
    // What the managers read: the picked lesson, or the time written by hand.
    val wish = target?.let {
        val time = "${Dates.shortDay(it.day.dateKey.orEmpty())} ${it.row.start}"
        when {
            it.row.kind == RowKind.Free -> "na volný čas $time"
            it.row.text == ScheduleParser.hiddenName -> "prohodit s lekcí $time"
            else -> "prohodit s ${it.row.text} ($time)".take(120)
        }
    } ?: preferred.trim()
    var name by remember { mutableStateOf(session.displayName) }
    var phone by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    var working by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    BrandSheet(
        title = if (signOffFrom != null) "Odepsat se nebo přesunout" else if (canCancel) "Zrušit nebo přesunout" else "Přesunout lekci",
        subtitle = ref.row.text,
        onDismiss = onDismiss,
        primaryTitle = if (kind == "off") "Odepsat se z lekce" else "Odeslat žádost",
        primaryEnabled = name.isNotBlank() && (kind != "move" || wish.isNotEmpty()),
        working = working,
        onPrimary = {
            working = true
            scope.launch {
                runCatching {
                    if (kind == "off" && signOffFrom != null) {
                        return@runCatching MessageResponse(
                            ScheduleModel.changeSignUp("DELETE", signOffFrom, ref.day.dateKey.orEmpty(), ref.row.start.orEmpty()),
                        )
                    }
                    Api.send<MessageResponse>(
                        "POST",
                        "/api/rozpis/zadosti",
                        mapOf(
                            "date" to ref.day.dateKey.orEmpty(),
                            "kind" to kind,
                            "lessonName" to ref.row.text,
                            "note" to note.trim(),
                            "phone" to phone.trim(),
                            "preferred" to if (kind == "move") wish else "",
                            "requesterName" to name.trim(),
                            "start" to ref.row.start.orEmpty(),
                        ),
                    )
                }
                    .onSuccess { onDone(it.message ?: "Žádost je odeslaná.") }
                    .onFailure { error = it.message }
                working = false
            }
        },
    ) {
        HeroCard(
            P.training,
            "Lekce",
            "${ref.row.start}–${ref.row.end}",
            listOfNotNull(ref.day.dateKey?.let { dayTitleCapital(it) }, ref.row.text).joinToString(" · "),
        )
        Card {
            if (kinds.size > 1) {
                ChoicePills(kinds, kind) { kind = it }
            }
            if (kind == "off") {
                FieldNote("Lekce se hned uvolní a může si ji zapsat někdo jiný.")
            } else if (!canCancel && signOffFrom == null) {
                FieldNote("Zrušit lekci už přes rozpis nejde (šlo týden před příjezdem trenéra) – jen po osobní domluvě s organizátorem.")
            }
            if (kind == "move") {
                WarningBanner("Přesun nemusí jít – záleží na volných časech trenéra. Dokud ho nepotvrdíme, lekce platí.")
                if (options.isNotEmpty()) {
                    Text("Kam přesunout", color = P.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                    FieldNote("Ťukni na volný čas nebo na lekci, se kterou by ses prohodil/a, nebo dole napiš jiný čas.")
                    LessonPicker(options, target) { picked ->
                        target = if (target == picked) null else picked
                        preferred = ""
                    }
                }
                Field(if (options.isEmpty()) "Kam přesunout" else "Nebo jiný čas", preferred, {
                    preferred = it
                    if (it.isNotEmpty()) target = null
                }, placeholder = "např. po 16:00")
            }
        }
        if (kind != "off") Card {
            Field("Tvoje jméno", name, { name = it })
            Field("Telefon (nepovinné)", phone, { phone = it }, keyboard = androidx.compose.ui.text.input.KeyboardType.Phone, placeholder = "abychom se ozvali")
            Field("Poznámka", note, { note = it }, placeholder = "nepovinné", singleLine = false, minLines = 2)
        }
        if (kind != "off") FieldNote("Lekce platí, dokud ti zrušení nebo přesun nepotvrdíme.")
        error?.let { ErrorBanner(it) }
    }
}

// Signs up for a free time of the visiting trainer; the name goes to the
// schedule right away. As on iOS.
@Composable
private fun ScheduleSignUpSheet(
    ref: RowRef,
    schedule: Int,
    // Whose lesson it is.
    trainer: String,
    // Whom the account can sign up with one tap: the couple, one of them, children.
    names: List<String>,
    onDismiss: () -> Unit,
    onDone: (String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf(names.firstOrNull().orEmpty()) }
    var working by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    BrandSheet(
        title = "Zapsat se na lekci",
        subtitle = "Externí trenér",
        onDismiss = onDismiss,
        primaryTitle = "Zapsat se na lekci",
        primaryEnabled = name.isNotBlank(),
        working = working,
        onPrimary = {
            working = true
            scope.launch {
                runCatching {
                    ScheduleModel.changeSignUp("POST", schedule, ref.day.dateKey.orEmpty(), ref.row.start.orEmpty(), name.trim())
                }
                    .onSuccess { onDone(it) }
                    .onFailure { error = it.message }
                working = false
            }
        },
    ) {
        HeroCard(P.free, trainer, "${ref.row.start}–${ref.row.end}", ref.day.dateKey?.let { dayTitleCapital(it) }.orEmpty())
        Row(
            Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .background(P.training.background)
                .padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(Icons.Rounded.Schedule, contentDescription = null, tint = P.training.ink, modifier = Modifier.size(20.dp))
            Spacer(Modifier.width(8.dp))
            Text(
                "Na lekci přijď ${ScheduleModel.arriveMinutes} minut předem.",
                color = P.training.ink,
                fontSize = 15.sp,
                fontWeight = FontWeight.SemiBold,
            )
        }
        Card {
            if (names.size > 1) {
                Text("Koho zapsat", color = P.inkMuted, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                names.forEach { option ->
                    val isOn = option == name
                    val shape = RoundedCornerShape(10.dp)
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .clip(shape)
                            .background(if (isOn) P.accent else P.surface)
                            .border(1.dp, if (isOn) Color.Transparent else P.line, shape)
                            .clickable { name = option }
                            .padding(horizontal = 12.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            option,
                            color = if (isOn) Color.White else P.ink,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.weight(1f),
                        )
                        if (isOn) Text("✓", color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }
            Field("Jméno v rozpisu", name, { name = it }, placeholder = "Jan Novák / Eva Dvořáková")
            FieldNote("Jdete v páru? Napiš obě jména, třeba „Jan Novák / Eva Dvořáková“.")
        }
        error?.let { ErrorBanner(it) }
    }
}

// The schedule's other lessons by day, picked by a tap: time and who has it.
@Composable
private fun LessonPicker(options: List<RowRef>, selected: RowRef?, onPick: (RowRef) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        options.groupBy { it.day.dateKey.orEmpty() }.forEach { (date, items) ->
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(Dates.shortDay(date).uppercase(), color = P.inkMuted, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                items.forEach { item ->
                    val isOn = item == selected
                    val shape = RoundedCornerShape(10.dp)
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(shape)
                            .background(if (isOn) P.accent else P.surface)
                            .border(1.dp, if (isOn) Color.Transparent else P.line, shape)
                            .clickable { onPick(item) }
                            .padding(horizontal = 12.dp, vertical = 11.dp),
                    ) {
                        Text(
                            item.row.start.orEmpty(),
                            color = if (isOn) Color.White else P.inkMuted,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.width(48.dp),
                        )
                        Text(
                            item.row.label,
                            color = if (isOn) Color.White else P.ink,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.weight(1f),
                        )
                        if (isOn) Text("✓", color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }
}

// Links the account with the dancer's name in the schedule (saved in the
// profile, so it works on every device).
@Composable
private fun ScheduleNameSheet(current: String, onDismiss: () -> Unit, onSaved: () -> Unit) {
    val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf(current) }
    var working by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    BrandSheet(
        title = "Jméno v rozpisu",
        subtitle = "Jak tě píše externí trenér",
        onDismiss = onDismiss,
        primaryTitle = "Uložit",
        working = working,
        onPrimary = {
            working = true
            scope.launch {
                runCatching {
                    Api.send<MessageResponse>("PUT", "/api/account/profile", mapOf("scheduleName" to name.trim()))
                }
                    .onSuccess { onSaved() }
                    .onFailure { error = it.message }
                working = false
            }
        },
    ) {
        Card {
            Field("Jméno v rozpisu", name, { name = it }, placeholder = "např. Novák")
            FieldNote("Stačí příjmení, jak je v rozpisu (\"Novák\" najde i řádek „Novák / Dvořáková“). Prázdné = zrušit propojení.")
        }
        error?.let { ErrorBanner(it) }
    }
}

// A swap of two lessons: valid once everybody with an account confirmed it
// (those without one are asked through the club's managers). As on iOS.
@Composable
private fun SwapCard(swap: ScheduleSwap, onAction: (String) -> Unit) {
    val status = when (swap.status) {
        "done" -> "Prohozeno"
        "declined" -> "Odmítnuto"
        "cancelled" -> "Zrušeno"
        else -> "Čeká na potvrzení"
    }
    Card {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Rounded.SwapHoriz, contentDescription = null, tint = P.accent, modifier = Modifier.size(22.dp))
            Spacer(Modifier.width(8.dp))
            Text("Prohození lekcí", color = P.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            Badge(status, when (swap.status) { "done" -> P.free; "pending" -> P.cleanup; else -> P.busy })
        }
        listOf(swap.a, swap.b).forEach { side ->
            Muted("${Dates.shortDay(side.date)} ${side.start}–${side.end} · ${side.text}", 13)
        }
        if (swap.status == "pending") {
            Muted(swap.people.joinToString(", ") { "${it.name} ${if (it.isConfirmed) "✓" else "…"}" }, 12)
            if (swap.canAnswer) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    PrimaryButton("Souhlasím", Modifier.weight(1f)) { onAction("accept") }
                    SecondaryButton("Odmítnout", Modifier.weight(1f)) { onAction("decline") }
                }
            } else if (swap.isRequester) {
                SecondaryButton("Zrušit prohození") { onAction("cancel") }
            }
        }
    }
}
