package cz.tkkoskovi.sal

import android.Manifest
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.NotificationsActive
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable

private const val marketApi = "/api/lesson-market"

@Serializable
private data class MarketLesson(val id: String, val trainer: String, val date: String, val start: String, val end: String) {
    val time: String get() = "${Dates.dayTitle(date)} · $start–$end"
}

@Serializable
private data class MarketTrainer(val trainer: String, val name: String, val following: Boolean)

@Serializable
private data class MarketOffer(
    val id: String,
    val lesson: MarketLesson,
    val kind: String,
    val price: Long? = null,
    val mine: Boolean,
    val requestedByMe: Boolean,
    val reserved: Boolean,
    val requestId: String? = null,
    val counterpart: Counterpart? = null,
) {
    val isSwap: Boolean get() = kind == "swap"

    @Serializable
    data class Counterpart(val name: String, val lesson: MarketLesson? = null)
}

@Serializable
private data class MarketBoard(val offers: List<MarketOffer>, val myLessons: List<MarketLesson>, val trainers: List<MarketTrainer>)

private typealias ChangeMarket = (Map<String, Any?>) -> Unit

@Composable
fun LessonMarketScreen(session: SessionModel) {
    val scope = rememberCoroutineScope()
    var board by remember { mutableStateOf<MarketBoard?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var notice by remember { mutableStateOf<String?>(null) }

    suspend fun load() {
        try {
            board = Api.get<MarketBoard>(marketApi)
            error = null
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (failure: Exception) {
            error = failure.message ?: "Burzu se nepodařilo načíst."
        }
    }

    val change: ChangeMarket = { body ->
        if (!busy) {
            busy = true
            scope.launch {
                try {
                    val result = Api.send<MessageResponse>("POST", marketApi, body)
                    notice = result.message
                    load()
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (failure: Exception) {
                    val description = failure.message
                    notice = null
                    load()
                    error = description ?: "Změnu se nepodařilo uložit."
                } finally {
                    busy = false
                }
            }
        }
    }

    // The guide shows made-up offers, then the real ones again.
    LaunchedEffect(session.info?.username, Tour.isActive) { board = null; load() }
    ScreenScaffold(header = {
        BrandHeader("Burza lekcí")
        LessonsSwitcher(session)
    }, onRefresh = { load() }) {
        error?.let { item { ErrorBanner(it) } }
        notice?.let { item { NoticeBanner(it) } }
        val current = board
        if (current == null) {
            item {
                if (error == null) FieldNote("Načítám nabídky…")
                else SecondaryButton("Zkusit znovu") { scope.launch { load() } }
            }
            return@ScreenScaffold
        }

        val names = current.trainers.associate { it.trainer to it.name }
        val mine = current.offers.filter { it.mine || it.requestedByMe }
        val available = current.offers.filter { !it.mine && !it.reserved }
        item { MarketPublishCard(current.myLessons, names, busy, change) }
        if (mine.isNotEmpty()) item { SectionTitle("Moje nabídky a žádosti") }
        mine.forEach { offer ->
            item(key = offer.id) { MarketOfferCard(offer, names, emptyList(), busy, change) }
        }
        item {
            Column(Modifier.tourTarget(TourTarget.Market), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                SectionTitle("Dostupné lekce")
                if (available.isEmpty()) FieldNote("Momentálně tu nejsou žádné dostupné nabídky.")
                available.forEach { offer ->
                    key(offer.id) {
                        MarketOfferCard(offer, names, current.myLessons.filter { it.trainer == offer.lesson.trainer }, busy, change)
                    }
                }
            }
        }
        if (current.trainers.isNotEmpty()) {
            item { MarketNotifications(current.trainers, change) }
        }
    }
}

@Composable
private fun MarketPublishCard(lessons: List<MarketLesson>, names: Map<String, String>, busy: Boolean, change: ChangeMarket) {
    var lessonId by remember { mutableStateOf("") }
    var kind by remember { mutableStateOf("swap") }
    var price by remember { mutableStateOf("") }
    val selected = lessons.any { it.id == lessonId }
    val amount = price.toLongOrNull()?.takeIf { it in 1..9007199254740991L }

    Card {
        CardTitle("Nabídnout lekci")
        if (lessons.isEmpty()) {
            FieldNote("Do burzy můžeš vložit vlastní budoucí potvrzenou lekci.")
        } else {
            MenuField("Moje lekce", listOf("" to "Vyber termín") + lessons.map { it.id to "${names[it.trainer] ?: it.trainer} · ${it.time}" }, if (selected) lessonId else "") {
                lessonId = it
            }
            ChoicePills(listOf("swap" to "Vyměnit", "transfer" to "Přenechat / prodat"), kind) { kind = it }
            if (kind == "transfer") {
                Field("Cena v Kč (volitelné)", price, { price = it }, keyboard = KeyboardType.Number)
                FieldNote("Platbu si domluv se zájemcem mimo aplikaci.")
            }
            PrimaryButton("Zveřejnit nabídku", enabled = !busy && selected && (kind == "swap" || price.isBlank() || amount != null)) {
                change(mapOf("action" to "publish", "lessonId" to lessonId, "kind" to kind, "price" to amount.takeIf { kind == "transfer" }))
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun MarketOfferCard(offer: MarketOffer, names: Map<String, String>, lessons: List<MarketLesson>, busy: Boolean, change: ChangeMarket) {
    var asking by remember { mutableStateOf(false) }
    var lessonId by remember { mutableStateOf("") }
    var partner by remember { mutableStateOf("") }

    fun apply(action: String) = change(mapOf("action" to action, "id" to offer.id, "requestId" to offer.requestId))

    Card {
        CardTitle(names[offer.lesson.trainer] ?: offer.lesson.trainer, null)
        Muted(offer.lesson.time)
        FieldNote(if (offer.isSwap) "K výměně" else offer.price?.let { "$it Kč" } ?: "K převzetí")
        when {
            offer.mine -> {
                offer.counterpart?.let { other ->
                    Muted(other.lesson?.let { "${other.name} nabízí ${it.time}" } ?: "${other.name} žádá o převzetí.")
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        PrimaryButton(if (offer.isSwap) "Potvrdit výměnu" else "Potvrdit převzetí", enabled = !busy) { apply("accept") }
                        SecondaryButton("Odmítnout", enabled = !busy) { apply("decline") }
                    }
                }
                SecondaryButton("Stáhnout nabídku", enabled = !busy) { apply("withdraw") }
            }
            offer.requestedByMe -> {
                FieldNote("Čeká na potvrzení majitele.")
                SecondaryButton("Zrušit žádost", enabled = !busy) { apply("cancel") }
            }
            offer.isSwap && lessons.isEmpty() -> FieldNote("K výměně potřebuješ potvrzenou lekci u stejného trenéra.")
            !asking -> SecondaryButton(if (offer.isSwap) "Navrhnout výměnu" else "Požádat o převzetí", enabled = !busy) { asking = true }
            else -> {
                val valid = lessons.any { it.id == lessonId }
                if (offer.isSwap) {
                    MenuField("Můj termín na výměnu", listOf("" to "Vyber termín") + lessons.map { it.id to it.time }, if (valid) lessonId else "") {
                        lessonId = it
                    }
                } else {
                    Field("Jméno partnera (volitelné)", partner, { partner = it.take(60) })
                    if (offer.price != null) FieldNote("Platbu si domluv s majitelem mimo aplikaci.")
                }
                PrimaryButton("Odeslat žádost", enabled = !busy && (!offer.isSwap || valid)) {
                    change(mapOf("action" to "request", "id" to offer.id, "lessonId" to lessonId, "partner" to partner))
                }
                SecondaryButton("Zpět") { asking = false }
            }
        }
    }
}

@Composable
private fun MarketNotifications(trainers: List<MarketTrainer>, change: ChangeMarket) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) scope.launch { Push.set(PushTopic.market, true) }
        else Push.message = "Oznámení jsou vypnutá v nastavení Androidu."
    }

    Card {
        CardTitle("Upozornění na nové nabídky", Icons.Rounded.NotificationsActive)
        FieldNote("Vyber trenéry, jejichž nabídky chceš sledovat. Výběr se uloží k tvému účtu.")
        trainers.forEach { trainer ->
            ToggleRow(trainer.name, trainer.following) { enabled ->
                change(mapOf("action" to "follow", "trainer" to trainer.trainer, "enabled" to enabled))
            }
        }
        if (Push.isAvailable) {
            ToggleRow("Oznámení v tomto telefonu", PushTopic.market in Push.topics) { enabled ->
                if (enabled && !Push.hasPermission(context) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    permission.launch(Manifest.permission.POST_NOTIFICATIONS)
                } else {
                    scope.launch { Push.set(PushTopic.market, enabled) }
                }
            }
            Push.message?.let { FieldNote(it) }
        } else {
            FieldNote("Oznámení v této verzi aplikace nejsou zapnutá.")
        }
    }
}
