package cz.tkkoskovi.sal

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// A block in the trainer's week: an offered slot or a lesson.
data class LessonBlock(
    val id: String,
    val date: String,
    val start: String,
    val end: String,
    val label: String,
    // "free" | "pending" | "confirmed" | "taken" …
    val state: String,
    val lesson: TrainerLesson?,
    // Free time before the lesson: it moves there 24 hours ahead.
    val warn: Boolean = false,
)

// As on the web: every offered slot, plus lessons whose offer was removed
// later (they still take place).
fun TrainerCalendar.weekBlocks(): List<LessonBlock> {
    val all = requests + lessons
    val blocks = slots.map { slot ->
        LessonBlock(
            id = "${slot.date}-${slot.start}",
            date = slot.date,
            start = slot.start,
            end = slot.end,
            label = slot.requester ?: when (slot.state) {
                "free" -> "Volno"
                "taken" -> "Obsazeno"
                else -> ""
            },
            state = slot.state,
            lesson = slot.lessonId?.let { id -> all.firstOrNull { it.id == id } },
            warn = slot.gap == true,
        )
    }.toMutableList()
    val known = slots.mapNotNull { it.lessonId }.toSet()

    for (lesson in all) {
        if (lesson.id !in known && (lesson.status == "pending" || lesson.status == "confirmed")) {
            blocks += LessonBlock(lesson.id, lesson.date, lesson.start, lesson.end, lesson.requester, lesson.status, lesson, lesson.shiftTo != null)
        }
    }
    return blocks
}

private const val WEEKS_AHEAD = 6
private val hourHeight = 56.dp
private val columnWidth = 96.dp
private val timeWidth = 40.dp

// The trainer's lessons as a week time grid, like the hall calendar: days side
// by side (wider than the phone, scrolls sideways), each slot or lesson a
// block at its time.
@Composable
fun LessonsWeek(blocks: List<LessonBlock>, onTap: (LessonBlock) -> Unit) {
    var weekOffset by remember { mutableStateOf(0) }
    val today = Dates.todayKey()
    val monday = Dates.addDays(weekOffset * 7L, Dates.weekStart(today))
    val days = (0 until 7).map { Dates.addDays(it.toLong(), monday) }
    val rangeStart = if (blocks.isEmpty()) 9 * 60 else blocks.minOf { Dates.minutes(it.start) } / 60 * 60
    val rangeEnd = if (blocks.isEmpty()) 18 * 60 else (blocks.maxOf { Dates.minutes(it.end) } + 59) / 60 * 60
    val height = hourHeight * ((rangeEnd - rangeStart) / 60f)
    fun top(minutes: Int) = hourHeight * ((minutes - rangeStart) / 60f)

    Card(padding = 12) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            WeekButton(Icons.Rounded.ChevronLeft, "Předchozí týden", weekOffset > 0) { weekOffset-- }
            WeekButton(Icons.Rounded.ChevronRight, "Další týden", weekOffset < WEEKS_AHEAD) { weekOffset++ }
            Text(
                "${Dates.dayNumber(days[0])}. – ${Dates.shortDay(days[6]).substringAfter(' ')}",
                color = P.ink,
                fontSize = 17.sp,
                fontWeight = FontWeight.Black,
                modifier = Modifier.weight(1f),
            )
            if (weekOffset != 0) {
                Text(
                    "Tento týden",
                    color = P.accent,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.clickable { weekOffset = 0 }.padding(4.dp),
                )
            }
        }

        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            LegendItem("Volno", P.surface, P.accent)
            LegendItem("Čeká", P.cleanup.background, P.cleanup.line)
            LegendItem("Potvrzeno", P.training.background, P.training.line)
        }

        Column(Modifier.horizontalScroll(rememberScrollState())) {
            Row {
                Spacer(Modifier.width(timeWidth))
                days.forEach { day ->
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        modifier = Modifier.width(columnWidth).padding(vertical = 6.dp).alpha(if (day < today) 0.5f else 1f),
                    ) {
                        Text(Dates.shortWeekday(day).uppercase(), color = P.inkMuted, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier
                                .sizeIn(minWidth = 28.dp, minHeight = 28.dp)
                                .clip(CircleShape)
                                .background(if (day == today) P.brand else Color.Transparent),
                        ) {
                            Text(
                                Dates.dayNumber(day),
                                color = if (day == today) Color.White else P.ink,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                    }
                }
            }
            Box(Modifier.width(timeWidth + columnWidth * 7).height(1.dp).background(P.line))

            Row(Modifier.padding(bottom = 4.dp)) {
                Box(Modifier.width(timeWidth).height(height)) {
                    for (minutes in rangeStart..rangeEnd step 60) {
                        Text(
                            Dates.time(minutes),
                            color = P.inkSoft,
                            fontSize = 10.sp,
                            modifier = Modifier
                                .align(Alignment.TopEnd)
                                .offset(y = maxOf(0.dp, top(minutes) - 6.dp))
                                .padding(end = 6.dp),
                        )
                    }
                }
                days.forEach { day ->
                    Box(
                        Modifier
                            .width(columnWidth)
                            .height(height)
                            .background(if (day < today) P.subtle.copy(alpha = 0.6f) else Color.Transparent),
                    ) {
                        Box(Modifier.width(1.dp).height(height).background(P.line))
                        for (minutes in (rangeStart + 60) until rangeEnd step 60) {
                            Box(Modifier.fillMaxWidth().height(1.dp).offset(y = top(minutes)).background(P.line.copy(alpha = 0.7f)))
                        }
                        blocks.filter { it.date == day }.forEach { block ->
                            BlockView(
                                block,
                                Modifier
                                    .offset(y = top(Dates.minutes(block.start)) + 1.dp)
                                    .padding(horizontal = 2.dp)
                                    .fillMaxWidth()
                                    .height(maxOf(18.dp, top(Dates.minutes(block.end)) - top(Dates.minutes(block.start)) - 2.dp)),
                                onTap,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun BlockView(block: LessonBlock, modifier: Modifier, onTap: (LessonBlock) -> Unit) {
    val (background, ink, line) = when (block.state) {
        "free" -> Triple(P.surface, P.ink, P.accent)
        "pending", "mine-pending" -> Triple(P.cleanup.background, P.cleanup.ink, P.cleanup.line)
        "mine-confirmed" -> Triple(P.free.background, P.free.ink, P.free.line)
        "confirmed" -> Triple(P.training.background, P.training.ink, P.training.line)
        else -> Triple(P.subtle, P.inkSoft, P.line)
    }
    val shape = RoundedCornerShape(6.dp)

    Column(
        modifier
            .clip(shape)
            .background(background)
            .border(1.dp, line, shape)
            .let { if (block.state == "taken") it else it.clickable { onTap(block) } }
            .padding(horizontal = 5.dp, vertical = 2.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(2.dp)) {
            if (block.warn) {
                Icon(Icons.Rounded.ErrorOutline, contentDescription = "Před lekcí je volno", tint = P.busy.ink, modifier = Modifier.size(11.dp))
            }
            Text("${block.start}–${block.end}", color = ink, fontSize = 10.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
        }
        if (block.label.isNotEmpty()) {
            Text(
                block.label,
                color = ink,
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                lineHeight = 13.sp,
            )
        }
    }
}

@Composable
private fun LegendItem(text: String, fill: Color, line: Color) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        Box(Modifier.size(12.dp).clip(RoundedCornerShape(3.dp)).background(fill).border(1.dp, line, RoundedCornerShape(3.dp)))
        Text(text, color = P.inkMuted, fontSize = 12.sp)
    }
}

@Composable
private fun WeekButton(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, enabled: Boolean, onClick: () -> Unit) {
    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .size(34.dp)
            .clip(CircleShape)
            .background(P.subtle)
            .alpha(if (enabled) 1f else 0.4f)
            .let { if (enabled) it.clickable(onClick = onClick) else it },
    ) {
        Icon(icon, contentDescription = label, tint = P.ink, modifier = Modifier.size(20.dp))
    }
}

// What a tapped lesson in the week can do: confirm or decline a request,
// cancel a confirmed one.
@Composable
fun LessonBlockDialog(block: LessonBlock, onDismiss: () -> Unit, onAction: (TrainerLesson, String) -> Unit) {
    val lesson = block.lesson
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(block.label.ifEmpty { "Lekce" }, fontWeight = FontWeight.Bold) },
        text = {
            Text(
                "${Dates.dayTitle(block.date)} ${block.start}–${block.end}" +
                    when (lesson?.status) {
                        "pending" -> "\nČeká na tvoje potvrzení."
                        "confirmed" -> "\nPotvrzená lekce."
                        else -> ""
                    },
            )
        },
        confirmButton = {
            if (lesson != null && lesson.status == "pending") {
                TextButton(onClick = { onDismiss(); onAction(lesson, "confirm") }) {
                    Text("Potvrdit", color = P.accent, fontWeight = FontWeight.Bold)
                }
            } else if (lesson != null && lesson.status == "confirmed") {
                TextButton(onClick = { onDismiss(); onAction(lesson, "cancel") }) {
                    Text("Zrušit lekci", color = P.busy.ink, fontWeight = FontWeight.Bold)
                }
            } else {
                TextButton(onClick = onDismiss) { Text("Zavřít") }
            }
        },
        dismissButton = {
            Row {
                val shift = lesson?.shiftTo
                if (lesson != null && lesson.status == "pending" && shift != null) {
                    TextButton(onClick = { onDismiss(); onAction(lesson, "confirm-keep") }) {
                        Text("Bez posunu", color = P.accent)
                    }
                }
                if (lesson != null && lesson.status == "pending") {
                    TextButton(onClick = { onDismiss(); onAction(lesson, "decline") }) {
                        Text("Odmítnout", color = P.busy.ink)
                    }
                }
                if (lesson != null && (lesson.status == "pending" || lesson.status == "confirmed")) {
                    TextButton(onClick = onDismiss) { Text("Zpět") }
                }
            }
        },
        containerColor = P.surface,
        titleContentColor = P.ink,
        textContentColor = P.inkMuted,
        shape = RoundedCornerShape(22.dp),
    )
}
