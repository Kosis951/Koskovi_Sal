package cz.tkkoskovi.sal

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.encodeToString
import java.util.Locale

// What goes on in the trainer's day until when: a lesson, seminar or break, or
// the wait for the next one (the same as trainer-timer.ts on the web). Times
// are in milliseconds.
data class TimerStep(
    val from: Long,
    val until: Long,
    val running: Boolean,
    val kind: RowKind,
    val title: String,
    // "09:00–09:45"
    val time: String,
) {
    private class Block(val kind: RowKind, val title: String, val start: String, var end: String)

    companion object {
        fun of(day: ScheduleDay): List<TimerStep> {
            val date = day.dateKey?.let { Dates.date(it) } ?: return emptyList()
            val blocks = mutableListOf<Block>()
            for (row in day.rows) {
                val start = row.start ?: continue
                val end = row.end ?: continue
                if (row.kind == RowKind.Note) continue
                val last = blocks.lastOrNull()
                // Two lessons of the same couple in a row are one.
                if (last != null && row.kind == RowKind.Lesson && last.kind == RowKind.Lesson && last.title == row.label && last.end == start) {
                    last.end = end
                } else {
                    blocks += Block(row.kind, row.label, start, end)
                }
            }

            fun at(time: String) = date.atStartOfDay()
                .plusMinutes(Dates.minutes(time).toLong())
                .atZone(Dates.prague).toInstant().toEpochMilli()

            return blocks.flatMapIndexed { index, block ->
                val from = at(block.start)
                val end = at(block.end)
                val until = blocks.getOrNull(index + 1)?.let { minOf(end, at(it.start)) } ?: end
                // The countdown to the first one starts an hour before.
                val before = if (index > 0) at(blocks[index - 1].end) else from - 60 * 60_000L
                val time = "${block.start}–${block.end}"
                listOfNotNull(
                    if (before < from) TimerStep(before, from, false, block.kind, block.title, time) else null,
                    TimerStep(from, until, true, block.kind, block.title, time),
                )
            }
        }

        // What the notification says when `last` ends and `next` starts.
        fun change(last: TimerStep?, next: TimerStep?): Pair<String, String>? {
            val ended = last?.takeIf { it.running }
            val wasLesson = ended?.kind == RowKind.Lesson
            return when {
                next == null -> if (wasLesson) "Konec lekce" to "${ended?.title}. Dnes už nic dalšího nemáš." else null
                // The countdown to the first one only.
                !next.running -> ended?.let {
                    (if (wasLesson) "Konec lekce" else "Konec: ${it.title}") to "Další v ${next.time.take(5)}: ${next.title}"
                }
                next.kind == RowKind.Lesson ->
                    if (wasLesson) "Konec lekce, další: ${next.title}" to "${next.time}. Skončila lekce: ${ended?.title}."
                    else "Začíná lekce: ${next.title}" to next.time
                else -> (if (wasLesson) "Konec lekce, teď: ${next.title}" else "Začíná: ${next.title}") to next.time
            }
        }
    }
}

// The countdown and the notifications for a trainer at a camp. The phone wakes
// itself at the end of each lesson, so they come without an account and offline.
object TrainerTimer {
    private const val ALERT_CHANNEL = "trainer-alert"
    private const val TIMER_CHANNEL = "trainer-timer"
    private const val TIMER_ID = 41
    private const val ALERT_ID = 42
    internal const val ACTION = "cz.tkkoskovi.sal.TRAINER_TIMER"

    private lateinit var app: Context
    private lateinit var prefs: SharedPreferences

    // The links whose countdown is switched off.
    var muted by mutableStateOf<Set<String>>(emptySet())
        private set
    // By the link; kept for the alarms while the app is closed.
    private var schedules: Map<String, TrainerSchedule> = emptyMap()

    fun init(context: Context) {
        if (::app.isInitialized) return
        app = context.applicationContext
        prefs = app.getSharedPreferences("trainer-timer", Context.MODE_PRIVATE)
        muted = prefs.getStringSet("muted", emptySet()).orEmpty().toSet()
        schedules = runCatching {
            Api.json.decodeFromString<Map<String, TrainerSchedule>>(prefs.getString("schedules", null) ?: "{}")
        }.getOrDefault(emptyMap())

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            app.getSystemService(NotificationManager::class.java).apply {
                createNotificationChannel(
                    NotificationChannel(ALERT_CHANNEL, "Konec lekce (trenér)", NotificationManager.IMPORTANCE_HIGH).apply {
                        description = "Lekce na soustředění skončila a kdo jde další"
                    },
                )
                createNotificationChannel(
                    NotificationChannel(TIMER_CHANNEL, "Odpočet lekce (trenér)", NotificationManager.IMPORTANCE_LOW).apply {
                        description = "Kolik zbývá do konce lekce na soustředění"
                    },
                )
            }
        }
    }

    fun isOn(token: String) = token !in muted

    fun set(token: String, on: Boolean) {
        muted = if (on) muted - token else muted + token
        prefs.edit().putStringSet("muted", muted).apply()
        arm()
    }

    fun show(token: String, schedule: TrainerSchedule) {
        if (Tour.isActive) return
        store(schedules + (token to schedule))
        arm()
    }

    // Every link of this person; the others are cleared.
    fun keep(tokens: Collection<String>) {
        if (Tour.isActive) return
        store(schedules.filterKeys { it in tokens })
        arm()
    }

    private fun store(value: Map<String, TrainerSchedule>) {
        schedules = value
        prefs.edit().putString("schedules", Api.json.encodeToString(value)).apply()
    }

    private fun days(): List<Pair<String, List<TimerStep>>> = schedules
        .filterKeys { isOn(it) }.toSortedMap()
        .flatMap { (token, schedule) -> schedule.scheduleDays.map { token to TimerStep.of(it) } }
        .filter { it.second.isNotEmpty() }

    // Android may be late without this permission (from version 12).
    fun isExact(): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.S || app.getSystemService(AlarmManager::class.java).canScheduleExactAlarms()

    // The countdown shown now, and the phone woken at the next change.
    fun arm() {
        val now = System.currentTimeMillis()
        val days = days()
        showCountdown(days, now)

        val next = days.flatMap { (_, steps) -> steps.map { it.from } + steps.last().until }.filter { it > now }.minOrNull()
        val alarms = app.getSystemService(AlarmManager::class.java)
        val intent = PendingIntent.getBroadcast(
            app,
            0,
            Intent(app, TrainerTimerReceiver::class.java).setAction(ACTION).putExtra("at", next ?: 0L),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        if (next == null) {
            alarms.cancel(intent)
            return
        }
        runCatching {
            if (isExact()) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, intent)
            else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, intent)
        }.onFailure { runCatching { alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, intent) } }
    }

    // The alarm at the end of a lesson: the timetable may have changed since.
    internal suspend fun ring(at: Long) {
        withTimeoutOrNull(5_000) {
            for (token in schedules.keys.filter { isOn(it) }) {
                runCatching { Api.get<TrainerSchedule>("/api/soustredeni/trener/${Api.segment(token)}") }
                    .onSuccess { store(schedules + (token to it)) }
            }
        }
        for ((token, steps) in days()) {
            for (index in 0..steps.size) {
                val last = steps.getOrNull(index - 1)
                val next = steps.getOrNull(index)
                if ((next?.from ?: last?.until) != at) continue
                TimerStep.change(last, next)?.let { (title, body) -> alert(token, title, body) }
            }
        }
        arm()
    }

    private fun open(token: String): PendingIntent {
        val intent = Intent(app, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra("url", "/soustredeni/trener/$token")
        return PendingIntent.getActivity(app, 41, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    @SuppressLint("MissingPermission")
    private fun alert(token: String, title: String, body: String) {
        if (!Push.hasPermission(app)) return
        val notification = NotificationCompat.Builder(app, ALERT_CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(0xFF003758.toInt())
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setTimeoutAfter(10 * 60_000L)
            .setContentIntent(open(token))
            .build()
        runCatching { NotificationManagerCompat.from(app).notify(ALERT_ID, notification) }
    }

    @SuppressLint("MissingPermission")
    private fun showCountdown(days: List<Pair<String, List<TimerStep>>>, now: Long) {
        val manager = NotificationManagerCompat.from(app)
        val found = days.firstNotNullOfOrNull { (token, steps) ->
            steps.indexOfFirst { it.from <= now && now < it.until }.takeIf { it >= 0 }?.let { Triple(token, steps[it], steps.getOrNull(it + 1)) }
        }
        if (found == null || !Push.hasPermission(app)) {
            manager.cancel(TIMER_ID)
            return
        }
        val (token, step, next) = found
        val then = if (step.running) next?.let { " · potom ${it.title}" } ?: " · poslední na dnešek" else ""
        val notification = NotificationCompat.Builder(app, TIMER_CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(0xFF003758.toInt())
            .setContentTitle(step.title)
            .setContentText(step.time + then)
            .setSubText(if (step.running) "Končí za" else "Začíná za")
            .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setWhen(step.until).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true)
            // Gone even when the phone wakes the app late.
            .setTimeoutAfter(step.until - now + 2 * 60_000L)
            .setContentIntent(open(token))
            .build()
        runCatching { manager.notify(TIMER_ID, notification) }
    }
}

// The alarm at the end of a lesson; after a restart, an update of the app or a
// change of the alarm permission the next one is set again.
class TrainerTimerReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        Api.init(context.applicationContext)
        TrainerTimer.init(context)
        if (intent.action != TrainerTimer.ACTION) {
            TrainerTimer.arm()
            return
        }
        val at = intent.getLongExtra("at", 0L)
        val pending = goAsync()
        CoroutineScope(Dispatchers.Main).launch {
            try {
                TrainerTimer.ring(at)
            } finally {
                pending.finish()
            }
        }
    }
}

// The lesson under way in the trainer's plan, with the time left.
@Composable
fun TrainerNowCard(steps: List<TimerStep>) {
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(Unit) {
        while (true) {
            now = System.currentTimeMillis()
            delay(1000 - now % 1000)
        }
    }
    val index = steps.indexOfFirst { it.from <= now && now < it.until }
    val step = steps.getOrNull(index) ?: return
    val next = steps.getOrNull(index + 1)
    val seconds = (step.until - now + 999) / 1000
    val left = if (seconds >= 3600) {
        String.format(Locale.ROOT, "%d:%02d:%02d", seconds / 3600, seconds / 60 % 60, seconds % 60)
    } else {
        String.format(Locale.ROOT, "%d:%02d", seconds / 60, seconds % 60)
    }

    Card {
        Row {
            Text(if (step.running) "Právě teď" else "Další", color = P.inkMuted, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
            Text(if (step.running) "končí za" else "začíná za", color = P.inkMuted, fontSize = 14.sp)
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(step.title, color = P.ink, fontSize = 19.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            Spacer(Modifier.width(12.dp))
            Text(left, color = P.accent, fontSize = 28.sp, fontWeight = FontWeight.ExtraBold)
        }
        Muted(step.time + if (step.running) " · " + (next?.let { "potom ${it.title}" } ?: "poslední na dnešek") else "", 13)
    }
}

// The switch for one timetable, with the permissions it needs.
@Composable
fun TrainerTimerCard(token: String) {
    val context = LocalContext.current
    var allowed by remember { mutableStateOf(Push.hasPermission(context)) }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
        allowed = it
        TrainerTimer.arm()
    }
    val ask = {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !Push.hasPermission(context)) {
            permission.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }
    val on = TrainerTimer.isOn(token)
    LaunchedEffect(token) { if (TrainerTimer.isOn(token)) ask() }

    Card {
        ToggleRow(
            "Odpočet a upozornění na konec lekce",
            on,
            "Když lekce skončí, telefon tě upozorní, kdo jde další. Odpočet běží v oznámeních i se zavřenou aplikací.",
        ) { value ->
            TrainerTimer.set(token, value)
            if (value) ask()
        }
        if (on && !allowed) {
            FieldNote("Upozornění jsou pro aplikaci vypnutá. Zapni je v nastavení telefonu: Nastavení → Aplikace → TK Koškovi → Oznámení.")
        } else if (on && !TrainerTimer.isExact() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            FieldNote("Aby upozornění přišlo přesně na čas, povol aplikaci budíky a připomenutí. Bez toho se může zpozdit i o několik minut.")
            SecondaryButton("Povolit přesný čas") {
                runCatching {
                    context.startActivity(
                        Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:${context.packageName}")),
                    )
                }
            }
        }
    }
}
