package cz.tkkoskovi.sal

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.animateScrollBy
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.unit.toSize
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.max
import kotlin.math.roundToInt

// The guide shown after registration (and from Účet → Průvodce aplikací), as
// in the iPhone app: it goes through the tabs, darkens the screen around one
// thing at a time and explains it, on made-up data.

enum class TourTarget { HallStatus, CalendarCard, DayCard, Lessons, ScheduleMine, Info, Notifications, Partner }

data class TourStep(
    // The screen, by its web address.
    val path: String,
    val target: TourTarget?,
    val title: String,
    val text: String,
    // The made-up time of day.
    val time: String = "17:00",
)

object Tour {
    var index by mutableStateOf<Int?>(null)
        private set

    // The step that is in its place (until then the bubble is hidden).
    internal var shown by mutableIntStateOf(-1)

    // Where the things the guide points at are on the screen.
    internal val bounds = mutableStateMapOf<TourTarget, Rect>()

    // The list on the screen, to scroll to them.
    internal var list: LazyListState? = null
    internal var listTop by mutableFloatStateOf(0f)

    val isActive get() = index != null
    val step get() = index?.let { steps.getOrNull(it) }
    val count get() = steps.size
    val isLast get() = index == steps.lastIndex

    // The guide's time of day, instead of the real one.
    val clock: String? get() = step?.time

    fun start() {
        shown = -1
        index = 0
    }

    // Once the sign-in windows have closed.
    fun startAfterRegistration() {
        MainScope().launch {
            delay(1200)
            start()
        }
    }

    fun next() {
        val current = index ?: return
        if (current < steps.lastIndex) index = current + 1 else finish()
    }

    fun back() {
        val current = index ?: return
        if (current > 0) index = current - 1 else finish()
    }

    fun finish() {
        index = null
        shown = -1
        AppNavigation.lessonsSection = null
    }

    // What the screens load while the guide is on (null: the real web).
    fun response(method: String, path: String): String? {
        if (!isActive || method != "GET") return null
        return when {
            path.startsWith("/api/availability") -> SampleData.tourAvailability()
            path == "/api/lessons" -> SampleData.TRAINERS
            path.startsWith("/api/lessons/") -> SampleData.calendar(manage = false)
            path == "/api/rozpis" -> SampleData.schedule(mine = true)
            path == "/api/info" -> SampleData.info(canEdit = false)
            path == "/api/account/partners" -> SampleData.PARTNERS
            else -> null
        }
    }

    private val steps = listOf(
        TourStep(
            "/", null, "Vítej v TK Koškovi!",
            "Za minutku ti ukážu, kde co najdeš – na smyšlených ukázkových datech, tvoje skutečná se vrátí hned po průvodci. Můžeš ho kdykoli přeskočit a pustit si ho znovu v Účtu.",
            "12:00",
        ),
        TourStep(
            "/", TourTarget.HallStatus, "Je sál volný?",
            "Tady hned vidíš, co je v sále právě teď. Zelená = sál je volný a můžeš přijít trénovat. Červená = obsazeno, šedá = zavřeno.",
            "12:00",
        ),
        TourStep(
            "/", TourTarget.HallStatus, "A co je „Čeká na úklid“?",
            "Tohle není obsazeno! Akce už skončila a sál je volný, klidně můžeš trénovat. Jen po ní ještě nikdo nepotvrdil úklid – kdo sál uklidí, klepne na „Uklidil jsem sál“.",
        ),
        TourStep(
            "/", TourTarget.CalendarCard, "Kalendář sálu",
            "Klepni na den a uvidíš jeho program. Přetažením prstem doleva nebo doprava přepneš týden či měsíc.",
        ),
        TourStep(
            "/", TourTarget.DayCard, "Program dne",
            "Akce, tréninky i volné časy vybraného dne. Štítek „Čeká na úklid“ u akce neznamená obsazeno – po jejím konci je sál volný.",
        ),
        TourStep(
            "/lekce", TourTarget.Lessons, "Lekce u trenérů",
            "Volné termíny tvého trenéra. Klepni na termín, objednej si lekci a trenér ji potvrdí.",
        ),
        TourStep("/lekce", TourTarget.Lessons, "Vykřičník u lekce", "Vykřičník u lekce znamená, že je před ní volno. Den předem se lekce posune na začátek volna a ty posun potvrdíš do hodiny. Trenér může posun při potvrzení vypnout."),
        TourStep(
            "/rozpis", TourTarget.ScheduleMine, "Rozpis externího trenéra",
            "Když přijede externí trenér, přepni nahoře v Lekcích na jeho rozpis. Tvoje lekce najdeme podle příjmení, zvýrazní se a připomeneme ti je hodinu předem.",
        ),
        TourStep("/rozpis", TourTarget.ScheduleMine, "Prohození s jiným párem", "Klepni na svou lekci v rozpisu, zvol Přesunout a vyber lekci páru, se kterým se chceš prohodit. Ostatní to potvrdí v aplikaci. Požádat jde nejpozději 4 hodiny před lekcí, potvrdit 2 hodiny před."),
        TourStep("/burza-lekci", null, "Burza lekcí", "Nemůžeš na lekci? V Burze ji nabídni k výměně, přenechej ji nebo prodej. Vyber si trenéry, jejichž nabídky chceš sledovat, a přijde ti upozornění."),
        TourStep(
            "/info", TourTarget.Info, "Info z klubu",
            "Co se právě děje: externí trenér, akce v sále, soustředění a oznámení od klubu. Najdeš tu i tréninkový deník vašeho páru a své přihlášky na soustředění.",
        ),
        TourStep(
            "/profil", TourTarget.Notifications, "Upozornění",
            "Zapni si, co chceš vědět: oznámení klubu, obsazený sál, úklid, nebo připomínku své lekce s odpočtem.",
        ),
        TourStep(
            "/profil", TourTarget.Partner, "Partner/ka",
            "Tančíte každý na svůj účet? Najdi partnera nebo partnerku a uvidíte lekce společně.",
        ),
        TourStep("/profil", null, "Problém nebo nápad", "Něco nefunguje nebo ti něco chybí? Klepni na otazník nahoře v Účtu a napiš nám to."),
        TourStep("/profil", null, "Hotovo!", "Průvodce i podrobný Návod a novinky najdeš kdykoli v Účtu. Ať se ti dobře tančí!"),
    )
}

// A thing the guide can point at (and scroll to).
fun Modifier.tourTarget(target: TourTarget): Modifier = composed {
    DisposableEffect(target) {
        onDispose { Tour.bounds.remove(target) }
    }
    onGloballyPositioned { Tour.bounds[target] = Rect(it.positionInRoot(), it.size.toSize()) }
}

// The guide over the whole app.
@Composable
fun TourLayer() {
    val index = Tour.index ?: return
    val step = Tour.step ?: return
    val density = LocalDensity.current
    val haptics = LocalHapticFeedback.current
    val visible by animateFloatAsState(if (Tour.shown == index) 1f else 0f, tween(if (Tour.shown == index) 250 else 120), label = "tour")
    var bubbleHeight by remember { mutableFloatStateOf(with(density) { 190.dp.toPx() }) }

    BackHandler { Tour.back() }

    // To the screen, then scroll until the thing is near the top, then show.
    LaunchedEffect(index) {
        haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
        AppNavigation.open(step.path)
        delay(420)
        val list = Tour.list
        if (list != null) {
            list.scrollToItem(0)
            delay(60)
            if (step.target != null) {
                var tries = 0
                while (Tour.bounds[step.target] == null && tries < 16 && list.canScrollForward) {
                    list.scrollBy(list.layoutInfo.viewportSize.height * 0.5f)
                    delay(50)
                    tries += 1
                }
                Tour.bounds[step.target]?.let {
                    list.animateScrollBy(it.top - Tour.listTop - with(density) { 16.dp.toPx() }, tween(300))
                }
            }
        }
        delay(120)
        Tour.shown = index
    }

    BoxWithConstraints(
        Modifier
            .fillMaxSize()
            // Nothing under the guide can be tapped or scrolled.
            .pointerInput(Unit) { detectTapGestures {} }
            .pointerInput(Unit) {
                awaitPointerEventScope {
                    while (true) awaitPointerEvent().changes.forEach { if (it.previousPosition != it.position) it.consume() }
                }
            },
    ) {
        val width = constraints.maxWidth.toFloat()
        val bottom = constraints.maxHeight - WindowInsets.navigationBars.getBottom(density) - with(density) { 8.dp.toPx() }
        val gap = with(density) { 12.dp.toPx() }
        val edge = with(density) { 8.dp.toPx() }
        val placed = place(step.target?.let { Tour.bounds[it] }, width, bottom, bubbleHeight, gap, edge)
        val hole = placed.first
        val corner = with(density) { 20.dp.toPx() }
        val line = with(density) { 2.5.dp.toPx() }
        val accent = P.accentSoft

        Canvas(Modifier.fillMaxSize().graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }) {
            drawRect(Color.Black.copy(alpha = 0.62f))
            if (hole != null) {
                drawRoundRect(Color.Black, hole.topLeft, hole.size, CornerRadius(corner), alpha = visible, blendMode = BlendMode.DstOut)
            }
        }
        if (hole != null) {
            Canvas(Modifier.fillMaxSize()) {
                drawRoundRect(accent, hole.topLeft, hole.size, CornerRadius(corner), style = Stroke(line), alpha = visible)
            }
        }

        Box(
            Modifier
                .offset { IntOffset(0, (placed.second + (1 - visible) * gap).roundToInt()) }
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
                .alpha(visible),
            contentAlignment = Alignment.TopCenter,
        ) {
            Bubble(step, index, Modifier.onSizeChanged { bubbleHeight = it.height.toFloat() })
        }
    }
}

// The bubble right next to what the guide points at: below it when there is
// room, else above it; a thing too tall for both keeps its top part with the
// bubble under it. Without one the bubble is in the middle.
private fun place(target: Rect?, width: Float, bottom: Float, bubble: Float, gap: Float, edge: Float): Pair<Rect?, Float> {
    val middle = max((bottom - bubble) / 2, 0f)
    if (target == null) return null to middle

    val hole = Rect(
        max(target.left - edge, edge / 2),
        max(target.top - edge, edge / 2),
        minOf(target.right + edge, width - edge / 2),
        minOf(target.bottom + edge, bottom),
    )
    val needed = bubble + gap

    return when {
        hole.height < edge * 2 -> null to middle
        bottom - hole.bottom >= needed -> hole to hole.bottom + gap
        hole.top >= needed + edge * 5 -> hole to hole.top - gap - bubble
        else -> {
            val end = max(bottom - needed, hole.top + edge * 5)
            hole.copy(bottom = end) to end + gap
        }
    }
}

@Composable
private fun Bubble(step: TourStep, index: Int, modifier: Modifier) {
    Column(
        modifier
            .widthIn(max = 420.dp)
            .fillMaxWidth()
            .shadow(16.dp, RoundedCornerShape(20.dp))
            .clip(RoundedCornerShape(20.dp))
            .background(P.surface)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(step.title, color = P.ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
            Text("${index + 1}/${Tour.count}", color = P.inkSoft, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
        }
        Text(step.text, color = P.inkMuted, fontSize = 15.sp, lineHeight = 20.sp)
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (!Tour.isLast) {
                Text(
                    "Přeskočit",
                    color = P.inkMuted,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.clip(CapsuleShape).clickable { Tour.finish() }.padding(vertical = 8.dp, horizontal = 4.dp),
                )
            }
            Spacer(Modifier.weight(1f))
            if (index > 0) {
                Box(
                    Modifier.size(40.dp).clip(CircleShape).background(P.subtle).clickable { Tour.back() },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Rounded.ChevronLeft, contentDescription = "Zpět", tint = P.ink)
                }
                Spacer(Modifier.width(10.dp))
            }
            Box(
                Modifier
                    .height(40.dp)
                    .clip(CapsuleShape)
                    .background(brandBrush)
                    .clickable { Tour.next() }
                    .padding(horizontal = 22.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(if (Tour.isLast) "Hotovo" else "Další", color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.Bold)
            }
        }
    }
}
