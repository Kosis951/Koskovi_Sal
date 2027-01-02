package cz.tkkoskovi.sal

import androidx.compose.runtime.LaunchedEffect
import android.content.Context
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Bedtime
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.CheckCircleOutline
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Group
import androidx.compose.material.icons.rounded.Notes
import androidx.compose.material.icons.rounded.Repeat
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.School
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Today
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.roundToInt

@Composable
fun CalendarScreen(hall: HallModel, session: SessionModel, onSignIn: () -> Unit) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences("app", Context.MODE_PRIVATE) }
    var day by rememberSaveable { mutableStateOf(Dates.todayKey()) }
    var month by rememberSaveable { mutableStateOf(prefs.getString("calendar.mode", "week") == "month") }
    var detail by remember { mutableStateOf<Booking?>(null) }
    var cancelled by remember { mutableStateOf<CancellationNotice?>(null) }
    var adding by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf<String?>(null) }

    // The guide shows today.
    LaunchedEffect(Tour.isActive) {
        if (Tour.isActive) day = Dates.todayKey()
    }

    LaunchedEffect(session.username, Tour.isActive) { PersonalCalendar.load(session.isSignedIn) }

    ScreenScaffold(header = {
        BrandHeader("Kalendář sálu", Dates.monthTitle(day)) {
            if (session.canAddHallEvents) {
                HeaderButton(Icons.Rounded.Add, "Přidat akci") { adding = true }
            }
        }
    }, onRefresh = {
        hall.load()
        PersonalCalendar.load(session.isSignedIn)
    }) {
        notice?.let { item { NoticeBanner(it) } }
        hall.error?.let { item { ErrorBanner(it) } }

        if (hall.hasLoaded) {
            item {
                Box(Modifier.tourTarget(TourTarget.HallStatus)) {
                    HallStatusCard(hall, canClean = session.isSignedIn) { booking ->
                        scope.launch {
                            notice = runCatching { hall.markCleaned(booking) }.getOrElse { hall.error = it.message; null }
                        }
                    }
                }
            }
        }

        item {
            Box(Modifier.tourTarget(TourTarget.CalendarCard)) {
                CalendarCard(hall, day, month, onMode = {
                    month = it
                    prefs.edit().putString("calendar.mode", if (it) "month" else "week").apply()
                }) { day = it }
            }
        }

        if (PersonalCalendar.url != null) {
            item(key = "mine") { PersonalDayCard(day) { notice = it } }
        }

        item {
            Box(Modifier.tourTarget(TourTarget.DayCard)) {
                DayCard(hall, day, onDay = { day = it }) { entry ->
                    when (entry) {
                        is DayItem.Reserved -> detail = entry.booking
                        is DayItem.Cancelled -> cancelled = entry.notice
                        is DayItem.Free -> if (session.canAddHallEvents) adding = true
                    }
                }
            }
        }
    }

    detail?.let { booking ->
        BookingDetailSheet(booking, hall, session, onDismiss = { detail = null }, onSignIn = onSignIn) { message ->
            notice = message
            detail = null
        }
    }

    cancelled?.let { item ->
        BrandSheet(
            title = item.title,
            subtitle = "Trénink zrušen",
            onDismiss = { cancelled = null },
            primaryTitle = if (session.canManageHall) "Obnovit trénink" else null,
            onPrimary = {
                scope.launch {
                    runCatching { hall.reinstate(item) }
                        .onSuccess { notice = "Trénink je zpět v kalendáři." }
                        .onFailure { hall.error = it.message }
                    cancelled = null
                }
            },
        ) {
            HeroCard(P.closed, "Zrušeno", "${item.start}–${item.end}", dayTitleCapital(item.date), struck = true)
        }
    }

    if (adding) {
        AddBookingSheet(hall, day, onDismiss = { adding = false }) {
            notice = "Akce je v kalendáři."
            adding = false
        }
    }
}

private fun formatHours(hours: Double): String =
    if (hours % 1.0 == 0.0) "${hours.toInt()} h" else "${hours.toString().replace('.', ',')} h"

// A small icon with a text in one colour.
@Composable
private fun IconText(icon: ImageVector, text: String, color: Color, size: Int = 13) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, contentDescription = null, tint = color, modifier = Modifier.size((size + 3).dp))
        Spacer(Modifier.width(5.dp))
        Text(text, color = color, fontSize = size.sp, fontWeight = FontWeight.SemiBold)
    }
}

// The answer to "can I use the hall right now?".
@Composable
private fun HallStatusCard(hall: HallModel, canClean: Boolean, onClean: (Booking) -> Unit) {
    val status = hall.status()
    val today = Dates.todayKey()
    val style = when (status.tone) {
        Tone.Free -> P.free
        Tone.Busy -> P.busy
        Tone.Cleanup -> P.cleanup
        Tone.Closed -> P.closed
    }
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(style.background)
            .border(1.dp, style.line, RoundedCornerShape(18.dp))
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row {
            Box(Modifier.padding(top = 5.dp).size(12.dp).clip(CircleShape).background(style.ink))
            Spacer(Modifier.width(12.dp))
            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(status.title, color = style.ink, fontSize = 17.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold)
                Text(status.detail, color = style.ink.copy(alpha = 0.85f), fontSize = 15.sp, lineHeight = 20.sp)
            }
        }
        hall.hours(today)?.let { hours ->
            Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                IconText(Icons.Rounded.Schedule, "Dnes ${hours.start}–${hours.end}", style.ink.copy(alpha = 0.9f))
                IconText(Icons.Rounded.CheckCircleOutline, "Volno ${formatHours(hall.freeHours(today))}", style.ink.copy(alpha = 0.9f))
            }
        }
        val booking = status.cleanupBooking
        if (booking != null && canClean) {
            PrimaryButton("Uklidil jsem sál", icon = Icons.Rounded.Check) { onClean(booking) }
        }
    }
}

// The week strip or month grid; swiping it (or the arrows) moves to the next
// or previous week/month, and the days follow the finger.
@Composable
private fun CalendarCard(hall: HallModel, selected: String, month: Boolean, onMode: (Boolean) -> Unit, onSelect: (String) -> Unit) {
    val today = Dates.todayKey()
    val haptics = LocalHapticFeedback.current
    var drag by remember { mutableFloatStateOf(0f) }
    var forward by remember { mutableStateOf(true) }
    val period = if (month) selected.take(7) else Dates.weekStart(selected)

    fun step(direction: Int) {
        forward = direction > 0
        drag = 0f
        haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
        onSelect(if (month) Dates.addMonths(direction.toLong(), selected) else Dates.addDays(7L * direction, selected))
    }

    Card(padding = 12) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            ArrowButton(Icons.Rounded.ChevronLeft, if (month) "Předchozí měsíc" else "Předchozí týden") { step(-1) }
            Text(
                if (month) Dates.monthTitle(selected) else weekTitle(selected),
                color = P.ink,
                fontSize = 15.sp,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.weight(1f),
                textAlign = TextAlign.Center,
            )
            ArrowButton(Icons.Rounded.ChevronRight, if (month) "Další měsíc" else "Další týden") { step(1) }
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            ChoicePills(listOf("week" to "Týden", "month" to "Měsíc"), if (month) "month" else "week", Modifier.weight(1f)) {
                onMode(it == "month")
            }
            if (selected != today) {
                Row(
                    Modifier
                        .heightIn(min = 40.dp)
                        .clip(CapsuleShape)
                        .background(P.accent.copy(alpha = 0.14f))
                        .border(1.dp, P.accent.copy(alpha = 0.55f), CapsuleShape)
                        .clickable { onSelect(today) }
                        .padding(horizontal = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    IconText(Icons.Rounded.Today, "Dnes", P.accent, 15)
                }
            }
        }

        AnimatedContent(
            targetState = month to period,
            transitionSpec = {
                val direction = if (forward) 1 else -1
                (slideInHorizontally { it * direction } + fadeIn()) togetherWith
                    (slideOutHorizontally { -it * direction } + fadeOut())
            },
            modifier = Modifier
                .fillMaxWidth()
                .clipToBounds()
                .offset { IntOffset(drag.roundToInt(), 0) }
                .pointerInput(selected, month) {
                    detectHorizontalDragGestures(
                        onDragEnd = {
                            if (abs(drag) > 30.dp.toPx()) step(if (drag < 0) 1 else -1) else drag = 0f
                        },
                        onDragCancel = { drag = 0f },
                    ) { change, amount ->
                        change.consume()
                        drag += amount * 0.5f
                    }
                },
            label = "calendar",
        ) { (isMonth, shown) ->
            val anchor = if (isMonth) "$shown-01" else shown
            val days = if (isMonth) Dates.monthGrid(anchor) else Dates.week(anchor)
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                if (isMonth) {
                    Row(Modifier.fillMaxWidth().padding(bottom = 2.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        days.take(7).forEach {
                            Text(
                                Dates.shortWeekday(it),
                                color = P.inkSoft,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                textAlign = TextAlign.Center,
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                }
                days.chunked(7).forEach { week ->
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        week.forEach { key ->
                            DayCell(
                                key = key,
                                selected = key == selected,
                                today = key == today,
                                dimmed = isMonth && key.take(7) != shown,
                                showsWeekday = !isMonth,
                                kinds = hall.kinds(key),
                                own = PersonalCalendar.items(key).isNotEmpty(),
                                modifier = Modifier.weight(1f),
                            ) { onSelect(key) }
                        }
                    }
                }
            }
        }
    }
}

// "23. – 29. 11."
private fun weekTitle(day: String): String {
    val week = Dates.week(Dates.weekStart(day))
    return "${Dates.dayNumber(week.first())}. – ${Dates.dayTitle(week.last()).substringAfter(' ')}"
}

@Composable
private fun ArrowButton(icon: ImageVector, label: String, onClick: () -> Unit) {
    Box(
        Modifier.size(36.dp).clip(CircleShape).clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, contentDescription = label, tint = P.accent, modifier = Modifier.size(27.dp))
    }
}

@Composable
private fun DayCell(
    key: String,
    selected: Boolean,
    today: Boolean,
    dimmed: Boolean,
    showsWeekday: Boolean,
    kinds: List<DayKind>,
    // Something of the person's own.
    own: Boolean,
    modifier: Modifier,
    onClick: () -> Unit,
) {
    val shape = RoundedCornerShape(12.dp)
    Column(
        modifier
            .alpha(if (dimmed) 0.35f else 1f)
            .clip(shape)
            .then(
                when {
                    selected -> Modifier.background(brandBrush)
                    today -> Modifier.background(P.subtle)
                    else -> Modifier
                },
            )
            .clickable(onClick = onClick)
            .padding(vertical = if (showsWeekday) 8.dp else 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        if (showsWeekday) {
            Text(
                Dates.shortWeekday(key),
                color = if (selected) Color.White.copy(alpha = 0.85f) else P.inkSoft,
                fontSize = 11.sp,
                lineHeight = 14.sp,
                fontWeight = FontWeight.Bold,
            )
        }
        Text(
            Dates.dayNumber(key),
            color = if (selected) Color.White else if (today) P.accent else P.ink,
            fontSize = if (showsWeekday) 17.sp else 15.sp,
            lineHeight = 21.sp,
            fontWeight = FontWeight.SemiBold,
        )
        Row(horizontalArrangement = Arrangement.spacedBy(3.dp), modifier = Modifier.height(6.dp)) {
            if (own) Box(Modifier.size(6.dp).clip(CircleShape).background(if (selected) Color.White else P.accent))
            kinds.forEach { kind ->
                val style = kindStyle(kind)
                Box(
                    Modifier
                        .size(6.dp)
                        .clip(CircleShape)
                        .background(if (selected) Color.White else style.line)
                        .border(0.5.dp, if (selected) Color.Transparent else style.ink.copy(alpha = 0.35f), CircleShape),
                )
            }
        }
    }
}

@Composable
private fun kindStyle(kind: DayKind): KindStyle = when (kind) {
    DayKind.Training -> P.training
    DayKind.Event -> P.event
    DayKind.Busy -> P.busy
    DayKind.Closed -> P.closed
    DayKind.Cleanup -> P.cleanup
}

// The chosen day: hours, how full it is, what happens, and the legend.
// Swiping it moves to the next or previous day.
@Composable
private fun DayCard(hall: HallModel, day: String, onDay: (String) -> Unit, onOpen: (DayItem) -> Unit) {
    val hours = hall.hours(day)
    val items = hall.items(day)
    var drag by remember { mutableFloatStateOf(0f) }

    Card(
        Modifier.pointerInput(day) {
            detectHorizontalDragGestures(
                onDragStart = { drag = 0f },
                onDragEnd = {
                    if (abs(drag) > 60.dp.toPx()) onDay(Dates.addDays(if (drag < 0) 1L else -1L, day))
                    drag = 0f
                },
                onDragCancel = { drag = 0f },
            ) { change, amount ->
                change.consume()
                drag += amount
            }
        },
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                dayTitleCapital(day),
                color = P.ink,
                fontSize = 20.sp,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.weight(1f),
            )
            if (hours != null) IconText(Icons.Rounded.Schedule, "${hours.start}–${hours.end}", P.inkMuted)
        }

        if (hours != null) OccupancyBar(hall, day, hours)

        if (!hall.hasLoaded && hall.isLoading) {
            Box(Modifier.fillMaxWidth().padding(vertical = 30.dp), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = P.accent)
            }
        } else if (hours == null && items.isEmpty()) {
            Row(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(P.closed.background)
                    .padding(16.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(Icons.Rounded.Bedtime, contentDescription = null, tint = P.closed.ink, modifier = Modifier.size(24.dp))
                Spacer(Modifier.width(12.dp))
                Text("Sál je tento den zavřený.", color = P.closed.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
            }
        } else if (items.isEmpty()) {
            Muted("Žádné akce.", 15)
        } else {
            items.forEach { entry -> DayItemRow(entry) { onOpen(entry) } }
        }

        HorizontalDivider(color = P.line, modifier = Modifier.padding(top = 4.dp))
        CalendarLegend()
    }
}

// The day from opening to closing: occupied parts in their colour, the rest
// free (green), with hour marks.
@Composable
private fun OccupancyBar(hall: HallModel, day: String, hours: OpeningHours) {
    val open = Dates.minutes(hours.start)
    val close = Dates.minutes(hours.end)
    val span = (close - open).coerceAtLeast(1).toFloat()
    val now = Dates.minutes(Dates.nowTime())
    val shape = RoundedCornerShape(6.dp)

    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        BoxWithConstraints(
            Modifier
                .fillMaxWidth()
                .height(18.dp)
                .clip(shape)
                .background(P.free.background)
                .border(1.dp, P.free.line, shape),
        ) {
            val width = maxWidth
            hall.bookings(day).forEach { booking ->
                val start = (Dates.minutes(booking.start).coerceIn(open, close) - open) / span
                val end = (Dates.minutes(booking.end).coerceIn(open, close) - open) / span
                if (end > start) {
                    val style = if (booking.waitsForCleanup) P.cleanup else P.style(booking)
                    Box(
                        Modifier
                            .offset(x = width * start)
                            .width(maxOf(width * (end - start), 3.dp))
                            .fillMaxHeight()
                            .clip(RoundedCornerShape(4.dp))
                            .background(style.line),
                    )
                }
            }
            if (day == Dates.todayKey() && now > open && now < close) {
                Box(
                    Modifier
                        .offset(x = width * ((now - open) / span))
                        .width(2.dp)
                        .fillMaxHeight()
                        .background(P.now),
                )
            }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            listOf(hours.start, Dates.time((open + close) / 2 / 60 * 60), hours.end).forEach {
                Text(it, color = P.inkSoft, fontSize = 11.sp)
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CalendarLegend() {
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        LegendItem("Moje", Modifier.clip(RoundedCornerShape(3.dp)).background(P.accent))
        listOf("Trénink" to P.training, "Akce" to P.event, "Obsazeno" to P.busy, "Zavřeno" to P.closed, "Úklid" to P.cleanup, "Volno" to P.free).forEach { (label, style) ->
            LegendItem(
                label,
                Modifier
                    .clip(RoundedCornerShape(3.dp))
                    .background(style.background)
                    .border(1.5.dp, style.line, RoundedCornerShape(3.dp)),
            )
        }
        LegendItem("Zrušeno", Modifier.dashedBorder(P.line, 3.dp, 1.5.dp))
    }
}

@Composable
private fun LegendItem(label: String, mark: Modifier) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(mark.size(width = 16.dp, height = 12.dp))
        Spacer(Modifier.width(6.dp))
        Text(label, color = P.inkMuted, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
internal fun DayItemRow(item: DayItem, onClick: () -> Unit) {
    val shape = RoundedCornerShape(14.dp)
    when (item) {
        is DayItem.Reserved -> {
            val booking = item.booking
            val style = P.style(booking)
            Row(
                Modifier
                    .fillMaxWidth()
                    .height(IntrinsicSize.Min)
                    .clip(shape)
                    .background(style.background)
                    .clickable(onClick = onClick),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(Modifier.width(5.dp).fillMaxHeight().background(style.line))
                Spacer(Modifier.width(9.dp))
                TimeColumn(booking.start, booking.end, style.ink)
                Column(
                    Modifier.weight(1f).padding(vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(3.dp),
                ) {
                    Text(booking.title, color = style.ink, fontSize = 17.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold)
                    Text(
                        listOfNotNull(booking.kindLabel, booking.trainer?.takeIf { it.isNotBlank() }).joinToString(" · "),
                        color = style.ink.copy(alpha = 0.8f),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium,
                    )
                    PersonalCalendar.attendance[booking.id]?.takeIf { it.coming > 0 || it.mine != null }?.let {
                        Text(
                            "Přijde ${it.coming}" + when (it.mine) {
                                true -> " · ty ano"
                                false -> " · ty ne"
                                null -> ""
                            },
                            color = style.ink,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                    if (booking.waitsForCleanup) Badge("Čeká na úklid", P.cleanup)
                }
                Icon(Icons.Rounded.ChevronRight, contentDescription = null, tint = style.ink.copy(alpha = 0.5f), modifier = Modifier.size(20.dp))
                Spacer(Modifier.width(8.dp))
            }
        }

        is DayItem.Cancelled -> Row(
            Modifier
                .fillMaxWidth()
                .clip(shape)
                .dashedBorder(P.line, 14.dp, 1.5.dp)
                .clickable(onClick = onClick)
                .padding(start = 14.dp, end = 12.dp, top = 12.dp, bottom = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            TimeColumn(item.notice.start, null, P.inkSoft)
            Column(Modifier.weight(1f)) {
                Text(
                    item.notice.title,
                    color = P.inkSoft,
                    fontSize = 17.sp,
                    fontWeight = FontWeight.SemiBold,
                    textDecoration = TextDecoration.LineThrough,
                )
                Text("Trénink zrušen · ${item.notice.start}–${item.notice.end}", color = P.inkSoft, fontSize = 12.sp)
            }
        }

        is DayItem.Free -> Row(
            Modifier
                .fillMaxWidth()
                .clip(shape)
                .background(P.free.background)
                .dashedBorder(P.free.line, 14.dp)
                .clickable(onClick = onClick)
                .padding(start = 14.dp, end = 12.dp, top = 12.dp, bottom = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            TimeColumn(item.start, null, P.free.ink)
            IconText(Icons.Rounded.CheckCircleOutline, "Volno do ${item.end}", P.free.ink, 15)
        }
    }
}

// The start, and the end under it in small.
@Composable
internal fun TimeColumn(start: String, end: String?, color: Color) {
    Column(Modifier.width(62.dp)) {
        Text(start, color = color, fontSize = 15.sp, lineHeight = 19.sp, fontWeight = FontWeight.Bold)
        if (end != null) Text(end, color = color.copy(alpha = 0.75f), fontSize = 12.sp, lineHeight = 16.sp)
    }
}

@Composable
internal fun BookingDetailSheet(
    booking: Booking,
    hall: HallModel,
    session: SessionModel,
    onDismiss: () -> Unit,
    onSignIn: () -> Unit,
    onDone: (String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var error by remember { mutableStateOf<String?>(null) }
    var working by remember { mutableStateOf(false) }
    var editing by remember { mutableStateOf(false) }
    var title by remember { mutableStateOf(booking.title) }
    var start by remember { mutableStateOf(booking.start) }
    var end by remember { mutableStateOf(booking.end) }
    // Type and day: not for a regular training, a lesson or the visiting
    // trainer's block (that one follows the schedule).
    val canMove = !booking.isTraining && !booking.id.startsWith("rozpis-") && booking.bookingKind != "individual-lesson"
    val kind = BookingType.of(booking)
    var choice by remember { mutableStateOf(BookingType.choice(kind)) }
    var isClub by remember { mutableStateOf(kind == "akce") }
    val eventType = BookingType.eventType(choice, isClub)
    var day by remember { mutableStateOf(booking.date) }
    var confirmDelete by remember { mutableStateOf(false) }
    val canEdit = session.canEdit(booking)
    val style = P.style(booking)

    fun perform(action: suspend () -> String) {
        working = true
        scope.launch {
            runCatching { action() }
                .onSuccess { onDone(it) }
                .onFailure { error = it.message }
            working = false
        }
    }

    BrandSheet(
        title = if (editing) "Upravit akci" else booking.title,
        subtitle = if (editing) Dates.dayTitle(booking.date) else booking.kindLabel,
        onDismiss = onDismiss,
        primaryTitle = if (editing) "Uložit" else null,
        primaryEnabled = title.isNotBlank(),
        working = working,
        onPrimary = {
            if (Dates.minutes(start) >= Dates.minutes(end)) {
                error = "Konec musí být později než začátek."
            } else {
                perform {
                    if (title.trim() != booking.title) hall.rename(booking, title.trim())
                    if (canMove && eventType != kind) hall.setKind(booking, eventType)
                    if (start != booking.start || end != booking.end || day != booking.date) hall.move(booking, start, end, day)
                    if (day != booking.date) "Akce je přesunutá na ${Dates.dayTitle(day)}." else "Změny jsou uložené."
                }
            }
        },
    ) {
        if (editing) {
            Card {
                Field("Název", title, { title = it })
                if (canMove) {
                    ChoicePills(BookingType.choices, choice) { choice = it }
                    if (choice == "custom") {
                        ToggleRow("Klubová akce", isClub, "Ukáže se i v Infu v Plánovaných akcích.") { isClub = it }
                    } else if (!booking.isBusy) {
                        FieldNote("Pravidelné tréninky v té době odpadnou.")
                    }
                    DateField("Den", day) { day = it }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    TimePicker("Od", start, Modifier.weight(1f)) { start = it }
                    TimePicker("Do", end, Modifier.weight(1f)) { end = it }
                }
            }
            error?.let { ErrorBanner(it) }
            return@BrandSheet
        }

        HeroCard(style, booking.kindLabel, "${booking.start}–${booking.end}", dayTitleCapital(booking.date))

        if (booking.isTraining) TrainingAttendanceCard(booking)

        val rows = buildList {
            booking.organizer?.takeIf { it.isNotBlank() && it != booking.title }?.let { add(Triple(Icons.Rounded.Group, "Pořádá", it)) }
            booking.trainer?.takeIf { it.isNotBlank() }?.let { add(Triple(Icons.Rounded.School, "Trenér", it)) }
            if (booking.cleanupRequired == true) {
                add(Triple(Icons.Rounded.AutoAwesome, "Úklid", if (booking.cleanedAt != null) "Uklizeno" else "Čeká na úklid"))
            }
            booking.note?.takeIf { it.isNotBlank() }?.let { add(Triple(Icons.Rounded.Notes, "Poznámka", it)) }
            if (booking.isTraining) add(Triple(Icons.Rounded.Repeat, "Pravidelný trénink", "Každý týden ve stejný čas"))
        }
        if (rows.isNotEmpty()) {
            Card { rows.forEach { (icon, label, value) -> DetailRow(icon, label, value) } }
        }

        error?.let { ErrorBanner(it) }

        if (booking.waitsForCleanup) {
            if (session.isSignedIn) {
                PrimaryButton("Uklidil jsem sál", working = working, icon = Icons.Rounded.Check) { perform { hall.markCleaned(booking) } }
            } else {
                SecondaryButton("Přihlas se a označ úklid") {
                    onDismiss()
                    onSignIn()
                }
            }
        }

        if (canEdit) {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                SecondaryButton("Upravit název a čas", icon = Icons.Rounded.Edit) { editing = true }
                DangerButton(
                    if (booking.isTraining) "Zrušit tento trénink" else "Smazat akci",
                    working = working,
                    icon = Icons.Rounded.Delete,
                ) { confirmDelete = true }
            }
        }
    }

    if (confirmDelete) {
        ConfirmDialog(
            title = if (booking.isTraining) "Zrušit trénink ${booking.title}?" else "Smazat ${booking.title}?",
            confirm = if (booking.isTraining) "Zrušit trénink" else "Smazat",
            onDismiss = { confirmDelete = false },
        ) {
            perform {
                hall.delete(booking)
                if (booking.isTraining) "Trénink je zrušený." else "Akce je smazaná."
            }
        }
    }
}

@Composable
internal fun AddBookingSheet(hall: HallModel, date: String, onDismiss: () -> Unit, onDone: () -> Unit) {
    val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf("") }
    var choice by remember { mutableStateOf("obsazeno") }
    var isClub by remember { mutableStateOf(false) }
    var day by remember { mutableStateOf(date) }
    var start by remember { mutableStateOf("17:00") }
    var end by remember { mutableStateOf("18:30") }
    var note by remember { mutableStateOf("") }
    var cleanup by remember { mutableStateOf(false) }
    var working by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    BrandSheet(
        title = "Nová akce",
        subtitle = "Zapíše se rovnou do kalendáře",
        onDismiss = onDismiss,
        primaryTitle = "Přidat do kalendáře",
        primaryEnabled = choice != "custom" || name.isNotBlank(),
        working = working,
        onPrimary = {
            if (Dates.minutes(start) >= Dates.minutes(end)) {
                error = "Konec musí být později než začátek."
            } else {
                working = true
                scope.launch {
                    val eventType = BookingType.eventType(choice, isClub)
                    // "Obsazeno" / "Zavřeno" without a reason is called so.
                    val title = name.trim().ifBlank { BookingType.label(eventType) }
                    runCatching { hall.addBooking(title, day, start, end, eventType, note.trim(), cleanup) }
                        .onSuccess { onDone() }
                        .onFailure { error = it.message }
                    working = false
                }
            }
        },
    ) {
        Card {
            ChoicePills(BookingType.choices, choice) { choice = it }
            if (choice == "custom") {
                Field("Název akce", name, { name = it }, placeholder = "např. Workshop salsy")
                ToggleRow("Klubová akce", isClub, "Ukáže se i v Infu v Plánovaných akcích a v kalendáři bude označená.") { isClub = it }
            } else {
                Field("Důvod", name, { name = it }, placeholder = if (choice == "zavreno") "nepovinné, např. Svátek" else "nepovinné, např. Oprava podlahy")
                FieldNote("Pravidelné tréninky v té době odpadnou.")
            }
        }
        Card {
            DateField("Den", day) { day = it }
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                TimePicker("Od", start, Modifier.weight(1f)) { start = it }
                TimePicker("Do", end, Modifier.weight(1f)) { end = it }
            }
            // The whole day the hall is open.
            hall.hours(day)?.let { hours ->
                TextButton(onClick = {
                    start = hours.start
                    end = hours.end
                }) {
                    Text("Celý den podle otevírací doby (${hours.start}–${hours.end})", fontWeight = FontWeight.SemiBold)
                }
            }
        }
        Card {
            ToggleRow("Po akci uklidit", cleanup, "Sál se ukáže jako „čeká na úklid“.") { cleanup = it }
            Field("Poznámka", note, { note = it }, placeholder = "nepovinné", singleLine = false, minLines = 2)
        }
        error?.let { ErrorBanner(it) }
    }
}

// What a hall booking is: "Obsazeno" and "Zavřeno" close the hall (the
// trainings at that time are cancelled), a custom event can be a club event
// ("akce", in Info's planned events too). Older seminars and camps count as
// club events.
internal object BookingType {
    val choices = listOf("obsazeno" to "Obsazeno", "zavreno" to "Zavřeno", "custom" to "Vlastní")

    fun of(booking: Booking): String = when {
        booking.isBusy -> if (booking.eventType == "zavreno") "zavreno" else "obsazeno"
        booking.eventType in setOf("akce", "seminar", "soustredeni") -> "akce"
        else -> "vlastni"
    }

    fun choice(eventType: String) = if (eventType == "obsazeno" || eventType == "zavreno") eventType else "custom"

    fun eventType(choice: String, isClub: Boolean) = if (choice == "custom") (if (isClub) "akce" else "vlastni") else choice

    fun label(eventType: String) = when (eventType) {
        "zavreno" -> "Zavřeno"
        "obsazeno" -> "Obsazeno"
        "akce" -> "Klubová akce"
        else -> "Akce"
    }
}
