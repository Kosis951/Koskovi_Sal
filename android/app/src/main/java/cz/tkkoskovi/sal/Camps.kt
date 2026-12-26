package cz.tkkoskovi.sal

import android.content.ContentValues
import android.content.Context
import android.content.SharedPreferences
import android.graphics.Bitmap
import android.os.Build
import android.provider.MediaStore
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Cancel
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Hotel
import androidx.compose.material.icons.rounded.RadioButtonUnchecked
import androidx.compose.material.icons.rounded.SaveAlt
import androidx.compose.material.icons.rounded.TaskAlt
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import java.text.NumberFormat
import kotlin.math.roundToInt

// Training camps ("soustředění") as on the web (src/lib/camps.ts).

@Serializable
data class CampDay(val date: String, val lessons: Int = 0, val seminars: Int = 0, val note: String? = null) {
    // "2 semináře a 6 lekcí"
    val program
        get() = listOfNotNull(
            "$seminars ${plural(seminars, "seminář", "semináře", "seminářů")}".takeIf { seminars > 0 },
            "$lessons ${plural(lessons, "lekce", "lekce", "lekcí")}".takeIf { lessons > 0 },
        ).joinToString(" a ")
}

@Serializable
data class CampTrainer(
    val id: String,
    val name: String = "",
    val price: Int = 0,
    val days: List<String> = emptyList(),
    // "CZK" or "EUR".
    val currency: String = "CZK",
    // For people outside the club (only for the camps' managers).
    val externalPrice: Int? = null,
)

@Serializable
data class CampMeal(
    val id: String,
    val name: String = "",
    // How much less a person pays without it.
    val discount: Int? = null,
)

// What people should know: what to bring, the conditions…
@Serializable
data class CampSection(val id: String, val title: String = "", val text: String = "")

// Cancelling that many days before the camp (or later) costs that much.
@Serializable
data class CampCancelFee(val daysBefore: Int = 0, val percent: Int = 0) {
    val text
        get() = when (daysBefore) {
            0 -> "v den začátku"
            1 -> "den předem a později"
            else -> "$daysBefore ${plural(daysBefore, "den", "dny", "dní")} předem a později"
        } + " $percent %"
}

@Serializable
data class Camp(
    val id: String = "",
    val title: String = "",
    // "lat", "stt" or "ten".
    val style: String = "ten",
    val place: String = "",
    val description: String = "",
    val days: List<CampDay> = emptyList(),
    val trainers: List<CampTrainer> = emptyList(),
    val meals: List<CampMeal> = emptyList(),
    val pricePerDay: Int = 0,
    // "person" or "couple".
    val pricePer: String = "person",
    // Without the accommodation; null: the amount is agreed.
    val ownPricePerDay: Int? = null,
    // "full", "always" or "never".
    val ownAccommodation: String = "full",
    // Places to sleep; 0: no limit.
    val places: Int = 0,
    // "club", "members" or "all".
    val audience: String = "club",
    val deadline: String? = null,
    val cancelFees: List<CampCancelFee> = emptyList(),
    val isOpen: Boolean = false,
    // Among the planned events before the registrations start.
    val isPlanned: Boolean = false,
    // From this day everybody sees it, whatever the audience is.
    val publicFrom: String? = null,
    // "camp": the price is for the whole camp (fewer days: in proportion), else
    // for a day.
    val pricePeriod: String = "day",
    // Only for all the days.
    val wholeOnly: Boolean = false,
    val arrivalInfo: String = "",
    val departureInfo: String = "",
    // Something important, shown highlighted.
    val notice: String = "",
    val sections: List<CampSection> = emptyList(),
    // The last day to pay, and how else.
    val payBy: String? = null,
    val payNote: String = "",
    // The phone has to be filled in.
    val phoneRequired: Boolean = false,
    // People say how it is with their health certificate.
    val asksHealth: Boolean = false,
    // Lessons one registration may ask one trainer for; 0: no limit.
    val maxLessons: Int = 0,
    // CZK for 1 EUR.
    val eurRate: Double? = null,
    // The prices are the higher ones, for people outside the club.
    val isExternal: Boolean = false,
    // Whoever is not signed in chooses a login in the registration (an older
    // server does not take it).
    val takesLogin: Boolean = false,
    // Only for the camps' managers: "none", "price" or "surcharge", and the
    // prices or surcharges.
    val externalMode: String = "none",
    val externalDay: Int? = null,
    val externalOwnDay: Int? = null,
    val externalLesson: Int? = null,
    // Empty account: the one all camps share.
    val account: String? = null,
    // What the variable symbols of its payments start with.
    val vsPrefix: String = "",
    val registrationCount: Int = 0,
    val paidCount: Int = 0,
    // Places left on each day.
    val freePlaces: Map<String, Int> = emptyMap(),
) {
    val sortedDays get() = days.sortedBy { it.date }
    val styleLabel get() = styles.firstOrNull { it.first == style }?.second.orEmpty()
    val audienceLabel: String
        get() {
            val label = audiences.firstOrNull { it.first == audience }?.second.orEmpty()
            if (audience == "all" || publicFrom == null) return label
            return if (publicFrom <= Dates.todayKey()) "Úplně všichni" else "$label, od ${Dates.shortDay(publicFrom)} všichni"
        }
    val isWhole get() = pricePeriod == "camp"

    // "za den a osobu", "za soustředění a pár"
    val priceUnit get() = "za ${if (isWhole) "soustředění" else "den"} a ${if (pricePer == "couple") "pár" else "osobu"}"
    val range get() = if (days.isEmpty()) "" else campRange(sortedDays.first().date, sortedDays.last().date)

    // The camp itself; lessons are paid on the spot. Null: to be agreed.
    fun amount(days: Int, isCouple: Boolean, accommodation: String, chosenMeals: Set<String>): Int? {
        val price = (if (accommodation == "own") ownPricePerDay else pricePerDay) ?: return null
        val base = if (isWhole) (price.toDouble() * days / this.days.size.coerceAtLeast(1)).roundToInt() else price * days
        val discount = meals.filter { it.id !in chosenMeals }.sumOf { it.discount ?: 0 }
        val total = base * (if (isCouple && pricePer == "person") 2 else 1)
        return (total - if (days > 0) discount * (if (isCouple) 2 else 1) else 0).coerceAtLeast(0)
    }

    // How many lessons a trainer gives (on the given days).
    fun lessons(trainer: CampTrainer, on: Collection<String>? = null) =
        days.filter { it.date in trainer.days && (on == null || it.date in on) }.sumOf { it.lessons }

    // How many lessons one registration may ask the trainer for.
    fun lessonLimit(trainer: CampTrainer, on: Collection<String>): Int {
        val given = lessons(trainer, on)
        return if (maxLessons > 0) minOf(given, maxLessons) else given
    }

    // "1 800 Kč + 120 € (asi 4 800 Kč)"; null when there are none.
    fun lessonsTotal(items: List<CampLesson>): String? {
        val eur = items.filter { it.currency == "EUR" }.sumOf { it.count * it.price }
        val crowns = items.filter { it.currency != "EUR" }.sumOf { it.count * it.price }
        val text = listOfNotNull(
            czk(crowns).takeIf { crowns > 0 },
            money(eur, "EUR").takeIf { eur > 0 },
        ).joinToString(" + ")
        if (text.isEmpty()) return null
        return if (eur > 0 && eurRate != null) "$text (asi ${czk(crowns + (eur * eurRate).roundToInt())})" else text
    }

    // Places left for the whole stay; null: no limit.
    fun free(on: List<String>): Int? = on.mapNotNull { freePlaces[it] }.minOrNull()?.coerceAtLeast(0)

    // How somebody may come: "camp" while there are places, "own" as the camp says.
    fun accommodations(on: List<String>, people: Int): List<String> {
        val left = free(on)
        val hasPlace = left == null || left >= people
        val canOwn = ownAccommodation == "always" || (ownAccommodation == "full" && !hasPlace)
        return listOfNotNull("camp".takeIf { hasPlace }, "own".takeIf { canOwn })
    }

    // What the web's PUT and POST take.
    fun payload(): Map<String, Any?> = buildMap {
        put("account", account.orEmpty())
        put("audience", audience)
        put("cancelFees", cancelFees.map { mapOf("daysBefore" to it.daysBefore, "percent" to it.percent) })
        put("days", days.map { mapOf("date" to it.date, "lessons" to it.lessons, "note" to it.note.orEmpty(), "seminars" to it.seminars) })
        put("description", description)
        put("eurRate", eurRate)
        put("externalDay", externalDay)
        put("externalLesson", externalLesson)
        put("externalMode", externalMode)
        put("externalOwnDay", externalOwnDay)
        put("maxLessons", maxLessons)
        put("isOpen", isOpen)
        put("isPlanned", isPlanned)
        put("arrivalInfo", arrivalInfo)
        put("asksHealth", asksHealth)
        put("departureInfo", departureInfo)
        put("notice", notice)
        put("payBy", payBy)
        put("payNote", payNote)
        put("phoneRequired", phoneRequired)
        put("pricePeriod", pricePeriod)
        put("sections", sections.map { mapOf("id" to it.id, "text" to it.text, "title" to it.title) })
        put("wholeOnly", wholeOnly)
        put("meals", meals.map { mapOf("discount" to it.discount, "id" to it.id, "name" to it.name) })
        put("ownAccommodation", ownAccommodation)
        put("place", place)
        put("places", places)
        put("pricePer", pricePer)
        put("pricePerDay", pricePerDay)
        put("publicFrom", publicFrom)
        put("vsPrefix", vsPrefix)
        put("style", style)
        put("title", title)
        put("trainers", trainers.map { mapOf(
            "currency" to it.currency, "days" to it.days, "externalPrice" to it.externalPrice,
            "id" to it.id, "name" to it.name, "price" to it.price,
        ) })
        deadline?.let { put("deadline", it) }
        ownPricePerDay?.let { put("ownPricePerDay", it) }
    }

    companion object {
        val styles = listOf("lat" to "Latina", "stt" to "Standard", "ten" to "10 tanců")
        val audiences = listOf("club" to "Jen TK Koškovi", "members" to "Všichni přihlášení", "all" to "Úplně všichni")
        val arrivals = listOf("day" to "Od začátku programu", "afternoon" to "Až odpoledne", "evening" to "Až večer")
        val departures = listOf("day" to "Po skončení programu", "evening" to "Už večer", "afternoon" to "Už odpoledne", "morning" to "Už dopoledne")
        val healthChoices = listOf("csts" to "Mám platnou v evidenci ČSTS", "bring" to "Doložím ji na místě")
        val externalModes = listOf("none" to "Stejné pro všechny", "price" to "Vlastní ceny", "surcharge" to "Pevná přirážka")
        val ownModes = listOf("full" to "Až když dojdou místa", "always" to "Kdykoli", "never" to "Ne, pak už je plno")
    }
}

@Serializable
data class CampLesson(
    val count: Int = 0,
    val name: String = "",
    val price: Int = 0,
    val trainerId: String = "",
    val currency: String = "CZK",
)

@Serializable
data class CampRegistration(
    val id: Int = 0,
    val firstName: String = "",
    val lastName: String = "",
    val email: String = "",
    val phone: String = "",
    val club: String = "",
    val partnerName: String = "",
    val isCouple: Boolean = false,
    val days: List<String> = emptyList(),
    val lessons: List<CampLesson> = emptyList(),
    val meals: List<CampMeal> = emptyList(),
    // "camp" or "own".
    val accommodation: String = "camp",
    val note: String = "",
    val amount: Int = 0,
    val isAmountOpen: Boolean = false,
    val variableSymbol: String = "",
    val paidAt: String? = null,
    val cancelledAt: String? = null,
    // Allergies and what they do not eat.
    val diet: String = "",
    // "csts" or "bring".
    val health: String? = null,
    // Coming later on the first day, leaving earlier on the last one.
    val arrival: String = "day",
    val departure: String = "day",
    // What the person pays after cancelling it themselves.
    val cancelFee: Int = 0,
    val cancelPercent: Int? = null,
    // For the camps' managers: a member of the club; paying the external price.
    val isClub: Boolean = false,
    val isExternal: Boolean = false,
) {
    // What is still to be paid (0: to be agreed); null: nothing.
    val owes: Int?
        get() = when {
            paidAt != null -> null
            cancelledAt != null -> cancelFee.takeIf { it > 0 }
            else -> amount.takeIf { isAmountOpen || it > 0 }
        }

    val arrivalText
        get() = listOfNotNull(
            Camp.arrivals.firstOrNull { it.first == arrival && arrival != "day" }?.let { "příjezd: ${it.second.lowercase()}" },
            Camp.departures.firstOrNull { it.first == departure && departure != "day" }?.let { "odjezd: ${it.second.lowercase()}" },
        ).joinToString(", ")
    val people get() = if (isCouple) 2 else 1
    val name get() = if (isCouple) "$firstName $lastName a $partnerName" else "$firstName $lastName"
}

@Serializable
data class CampPayment(
    val account: String = "",
    val amount: Int = 0,
    val qrText: String = "",
    val variableSymbol: String = "",
    val message: String? = null,
    val payBy: String? = null,
    val payNote: String = "",
)

// When the person has a lesson, once the organizer publishes it.
@Serializable
data class CampPlanLesson(val date: String, val start: String, val end: String, val trainer: String)

// One's own registration with its payment; the token is its secret address.
@Serializable
data class CampPaymentResponse(
    val camp: Camp,
    val payment: CampPayment? = null,
    val registration: CampRegistration,
    // What cancelling it costs today; null: it cannot be cancelled.
    val cancellation: CampCancellation? = null,
    val lessonPlan: List<CampPlanLesson> = emptyList(),
)

@Serializable
data class CampCancellation(val fee: Int = 0, val percent: Int = 0)

@Serializable
data class MyCamp(
    val token: String,
    val title: String = "",
    val from: String = "",
    val to: String = "",
    val amount: Int = 0,
    val isAmountOpen: Boolean = false,
    val paidAt: String? = null,
    val cancelledAt: String? = null,
    // Whose it is: one account may have sent it for more people.
    val name: String = "",
) {
    val state
        get() = when {
            cancelledAt != null -> "Zrušená"
            paidAt != null -> "Zaplaceno"
            isAmountOpen -> "Částka dohodou"
            amount > 0 -> "K zaplacení ${czk(amount)}"
            else -> "Přihlášeno"
        }
}

@Serializable
data class CampsResponse(
    val camps: List<Camp> = emptyList(),
    val mine: List<MyCamp> = emptyList(),
    // Those the person does not want in Moje přihlášky; null: an older web,
    // which cannot hide them.
    val hiddenMine: List<MyCamp>? = null,
    // Where the account teaches.
    val teaching: List<CampTeaching> = emptyList(),
    // The timetables that are out, for everybody.
    val timetables: List<CampTimetableLink> = emptyList(),
    // The account all camps share (for their managers).
    val defaultAccount: String = "",
)

@Serializable
data class CampResponse(val camp: Camp? = null, val freePlaces: Map<String, Int> = emptyMap())

@Serializable
data class CampRegisterResponse(val message: String? = null, val token: String? = null)

fun plural(count: Int, one: String, few: String, many: String) = if (count == 1) one else if (count in 2..4) few else many

fun money(price: Int, currency: String): String =
    if (currency == "EUR") "${NumberFormat.getIntegerInstance(Dates.czech).format(price)} €" else czk(price)

fun czk(amount: Int): String = "${NumberFormat.getIntegerInstance(Dates.czech).format(amount)} Kč"

fun campRange(from: String, to: String) = if (from == to) Dates.shortDay(from) else "${Dates.shortDay(from)} – ${Dates.shortDay(to)}"

fun freePlacesText(count: Int) = "$count ${plural(count, "volné místo", "volná místa", "volných míst")}"

object Camps {
    private lateinit var prefs: SharedPreferences

    var camps by mutableStateOf<List<Camp>>(emptyList())
        private set
    var mine by mutableStateOf<List<MyCamp>>(emptyList())
        private set
    var hiddenMine by mutableStateOf<List<MyCamp>>(emptyList())
        private set
    // The registrations of the account; only those can be hidden.
    var ownTokens by mutableStateOf<Set<String>>(emptySet())
        private set
    var teaching by mutableStateOf<List<CampTeaching>>(emptyList())
        private set
    var timetables by mutableStateOf<List<CampTimetableLink>>(emptyList())
        private set
    // The timetable open over the app.
    var openedTimetable by mutableStateOf<CampTimetableLink?>(null)
    var error by mutableStateOf<String?>(null)
        private set

    // The camp whose registration Info should open, or one's own registration
    // (by its token).
    var pending by mutableStateOf<String?>(null)
    var pendingRegistration by mutableStateOf<String?>(null)

    fun init(context: Context) {
        prefs = context.getSharedPreferences("camps", Context.MODE_PRIVATE)
    }

    suspend fun load() {
        if (Tour.isActive) return
        runCatching { Api.get<CampsResponse>("/api/soustredeni") }
            .onSuccess {
                camps = it.camps
                timetables = it.timetables
                val hidden = it.hiddenMine.orEmpty()
                ownTokens = if (it.hiddenMine == null) emptySet() else (it.mine + hidden).map { item -> item.token }.toSet()
                hiddenMine = hidden
                mine = it.mine + saved(it.mine + hidden)
                teaching = it.teaching + fromLinks(it.teaching)
                TrainerTimer.keep(it.teaching.map { item -> item.token } + TrainerAccess.tokens)
                // The countdown and the notifications of the next days.
                val soon = Dates.addDays(2, Dates.todayKey())
                it.teaching.filter { item -> item.from <= soon }.forEach { item ->
                    runCatching { Api.get<TrainerSchedule>("/api/soustredeni/trener/${Api.segment(item.token)}") }
                        .onSuccess { found -> TrainerTimer.show(item.token, found) }
                }
                error = null
            }
            // A web without camps yet: nothing to show.
            .onFailure { error = it.message }
    }

    // Hides one's own registration (null: all of them), or shows it again; the
    // registration stays.
    suspend fun hide(hidden: Boolean, token: String? = null) {
        val body = if (token == null) mapOf("hidden" to hidden) else mapOf("hidden" to hidden, "token" to token)
        Api.send<MessageResponse>("PATCH", "/api/soustredeni/moje", body)
        load()
    }

    // Registrations sent without an account are found only by their tokens.
    fun remember(token: String) {
        val tokens = (listOf(token) + tokens()).distinct().take(8)
        prefs.edit().putString("tokens", tokens.joinToString(" ")).apply()
    }

    fun tokens() = prefs.getString("tokens", "").orEmpty().split(" ").filter { it.isNotEmpty() }

    // The lessons opened from a trainer's link belong here too.
    private suspend fun fromLinks(own: List<CampTeaching>): List<CampTeaching> =
        TrainerAccess.tokens.filter { token -> own.none { it.token == token } }.mapNotNull { token ->
            runCatching { Api.get<TrainerSchedule>("/api/soustredeni/trener/${Api.segment(token)}") }.getOrNull()
                ?.takeIf { it.camp.to >= Dates.todayKey() }
                ?.also { TrainerTimer.show(token, it) }
                ?.let { CampTeaching(token, it.camp.title, it.camp.from, it.camp.to, it.trainer) }
        }

    private suspend fun saved(own: List<MyCamp>): List<MyCamp> =
        tokens().filter { token -> own.none { it.token == token } }.mapNotNull { token ->
            val found = runCatching { Api.get<CampPaymentResponse>("/api/soustredeni/platba/${Api.segment(token)}") }.getOrNull()
            val days = found?.camp?.sortedDays.orEmpty()
            if (found == null || days.isEmpty() || days.last().date < Dates.todayKey()) {
                null
            } else {
                MyCamp(
                    token,
                    found.camp.title,
                    days.first().date,
                    days.last().date,
                    found.registration.amount,
                    found.registration.isAmountOpen,
                    found.registration.paidAt,
                    found.registration.cancelledAt,
                )
            }
        }
}

// The registration for a camp and one's own registrations open over the screen
// (Info), as their own windows.
@Composable
fun CampSheets(session: SessionModel) {
    var registering by remember { mutableStateOf<Camp?>(null) }
    var paying by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(Camps.pending) {
        val id = Camps.pending ?: return@LaunchedEffect
        // Not loaded yet, or just opened.
        if (Camps.camps.none { it.id == id }) Camps.load()
        registering = Camps.camps.firstOrNull { it.id == id }
        Camps.pending = null
    }
    LaunchedEffect(Camps.pendingRegistration) {
        paying = Camps.pendingRegistration ?: return@LaunchedEffect
        Camps.pendingRegistration = null
    }

    registering?.let { camp ->
        CampRegisterSheet(camp, session, onDismiss = { registering = null }) { token ->
            registering = null
            paying = token
        }
    }
    paying?.let { token -> CampPaymentSheet(token) { paying = null } }
}

// Moje přihlášky. Somebody who registered others too can hide them here; the
// registrations stay.
@Composable
fun MyCampsSection() {
    if (Camps.mine.isEmpty() && Camps.hiddenMine.isEmpty()) return
    val scope = rememberCoroutineScope()
    var open by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun hide(hidden: Boolean, token: String? = null) {
        busy = true
        scope.launch {
            runCatching { Camps.hide(hidden, token) }
                .onSuccess { error = null }
                .onFailure { error = it.message }
            busy = false
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        SectionTitle("Moje přihlášky", Icons.Rounded.TaskAlt)
        error?.let { ErrorBanner(it) }
        Camps.mine.forEach { item -> HideableCampRow(item, false, busy) { hide(true, item.token) } }
        if (Camps.mine.count { it.token in Camps.ownTokens } > 1) {
            SmallTextButton("Skrýt všechny", Icons.Rounded.VisibilityOff, !busy) { hide(true) }
        }
        if (Camps.hiddenMine.isNotEmpty()) {
            SmallTextButton(
                "Skryté přihlášky (${Camps.hiddenMine.size})",
                if (open) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
            ) { open = !open }
            if (open) {
                Camps.hiddenMine.forEach { item -> HideableCampRow(item, true, busy) { hide(false, item.token) } }
                if (Camps.hiddenMine.size > 1) SmallTextButton("Vrátit všechny", Icons.Rounded.Visibility, !busy) { hide(false) }
            }
        }
    }
}

@Composable
private fun HideableCampRow(item: MyCamp, hidden: Boolean, busy: Boolean, onToggle: () -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.weight(1f)) { MyCampRow(item) { Camps.pendingRegistration = item.token } }
        if (item.token in Camps.ownTokens) {
            IconButton(onClick = onToggle, enabled = !busy) {
                Icon(
                    if (hidden) Icons.Rounded.Visibility else Icons.Rounded.VisibilityOff,
                    contentDescription = if (hidden) "Vrátit přihlášku" else "Skrýt přihlášku",
                    tint = P.inkMuted,
                )
            }
        }
    }
}

@Composable
private fun SmallTextButton(text: String, icon: ImageVector, enabled: Boolean = true, onClick: () -> Unit) {
    TextButton(onClick = onClick, enabled = enabled) {
        Icon(icon, contentDescription = null, tint = P.accent, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(8.dp))
        Text(text, color = P.accent, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
fun MyCampRow(item: MyCamp, onClick: () -> Unit) {
    Card(Modifier.clip(RoundedCornerShape(18.dp)).clickable(onClick = onClick), padding = 14) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(item.title, color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                if (item.name.isNotEmpty()) Text(item.name, color = P.ink, fontSize = 14.sp)
                Muted(campRange(item.from, item.to), 13)
            }
            Spacer(Modifier.width(8.dp))
            Badge(item.state, if (item.cancelledAt != null) P.closed else if (item.paidAt != null) P.free else P.cleanup)
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = P.inkSoft)
        }
    }
}

// A card's title with a note on the right.
@Composable
fun CardHead(title: String, note: String? = null) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(title, color = P.ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
        if (note != null) Text(note, color = P.accent, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
    }
}

// A day or a meal that can be switched on and off.
@Composable
fun ChoiceChip(
    title: String,
    isOn: Boolean,
    modifier: Modifier = Modifier,
    detail: String = "",
    warning: String? = null,
    onClick: () -> Unit,
) {
    val shape = RoundedCornerShape(13.dp)
    Row(
        modifier
            .clip(shape)
            .background(if (isOn) P.training.background else P.subtle)
            .border(1.dp, if (isOn) P.training.line else P.line, shape)
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            if (isOn) Icons.Rounded.CheckCircle else Icons.Rounded.RadioButtonUnchecked,
            contentDescription = if (isOn) "vybráno" else null,
            tint = if (isOn) P.accent else P.inkSoft,
            modifier = Modifier.size(22.dp),
        )
        Spacer(Modifier.width(10.dp))
        Column {
            Text(title, color = P.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
            if (detail.isNotEmpty()) Muted(detail, 12)
            if (warning != null) Text(warning, color = P.busy.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}

// Two chips in a row.
@Composable
fun <T> ChipGrid(items: List<T>, chip: @Composable (T, Modifier) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        items.chunked(2).forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                row.forEach { chip(it, Modifier.weight(1f)) }
                if (row.size == 1) Spacer(Modifier.weight(1f))
            }
        }
    }
}

// --- Registration ---

@Composable
private fun CampRegisterSheet(initial: Camp, session: SessionModel, onDismiss: () -> Unit, onSent: (String) -> Unit) {
    val scope = rememberCoroutineScope()
    var camp by remember { mutableStateOf(initial) }
    var chosen by remember { mutableStateOf(initial.days.map { it.date }.toSet()) }
    var meals by remember { mutableStateOf(initial.meals.map { it.id }.toSet()) }
    var lessons by remember { mutableStateOf(emptyMap<String, Int>()) }
    var wanted by remember { mutableStateOf("camp") }
    var isCouple by remember { mutableStateOf(false) }
    var firstName by remember { mutableStateOf("") }
    var lastName by remember { mutableStateOf("") }
    var partnerName by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var club by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    var arrival by remember { mutableStateOf("day") }
    var departure by remember { mutableStateOf("day") }
    var diet by remember { mutableStateOf("") }
    var health by remember { mutableStateOf("") }
    var consent by remember { mutableStateOf(false) }
    // For the timetable in the app; the account goes after the camp.
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var passwordAgain by remember { mutableStateOf("") }
    val asksLogin = camp.takesLogin && !session.isSignedIn
    var sending by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val days = camp.sortedDays.map { it.date }.filter { it in chosen }
    val people = if (isCouple) 2 else 1
    val choices = camp.accommodations(days, people)
    val accommodation = if (wanted in choices) wanted else choices.firstOrNull()
    val isOwn = accommodation == "own"
    val left = camp.free(days)
    val isFull = days.isNotEmpty() && left != null && left < people
    val amount = camp.amount(days.size, isCouple, accommodation ?: "camp", meals)
    fun count(trainer: CampTrainer) = minOf(lessons[trainer.id] ?: 0, camp.lessonLimit(trainer, days))
    val lessonsText = camp.lessonsTotal(camp.trainers.map { CampLesson(count(it), it.name, it.price, it.id, it.currency) })
    val ready = days.isNotEmpty() && accommodation != null && consent && (!camp.asksHealth || health.isNotEmpty()) &&
        (!camp.phoneRequired || phone.count { it.isDigit() } >= 9) && firstName.isNotBlank() && lastName.isNotBlank() &&
        "@" in email && (!isCouple || partnerName.isNotBlank()) &&
        (!asksLogin || (username.trim().length >= 3 && password.length >= 8 && passwordAgain.isNotEmpty()))

    // The places left now.
    suspend fun refreshCamp() {
        runCatching { Api.get<CampResponse>("/api/soustredeni/${Api.segment(camp.id)}") }
            .onSuccess { response -> response.camp?.let { camp = it.copy(freePlaces = response.freePlaces) } }
    }

    LaunchedEffect(Unit) {
        refreshCamp()
        if (!session.isSignedIn) return@LaunchedEffect
        if (session.info?.clubMember == true && club.isEmpty()) club = "TK Koškovi"
        runCatching { Api.get<ProfileResponse>("/api/account/profile").profile }.onSuccess {
            if (firstName.isEmpty()) firstName = it.firstName.orEmpty()
            if (lastName.isEmpty()) lastName = it.lastName.orEmpty()
            if (email.isEmpty()) email = it.email.orEmpty()
            if (partnerName.isEmpty()) partnerName = it.partnerName.orEmpty()
        }
    }

    BrandSheet(
        title = camp.title,
        subtitle = camp.range,
        onDismiss = onDismiss,
        primaryTitle = if (accommodation == null) "Obsazeno" else if (isOwn) "Odeslat (vlastní ubytování)" else "Odeslat přihlášku",
        primaryEnabled = ready,
        working = sending,
        onPrimary = send@{
            if (asksLogin && password != passwordAgain) {
                error = "Hesla do aplikace se neshodují."
                return@send
            }
            val login: Map<String, String> = if (asksLogin) mapOf("username" to username.trim(), "password" to password) else emptyMap()
            sending = true
            scope.launch {
                runCatching {
                    Api.send<CampRegisterResponse>(
                        "POST",
                        "/api/soustredeni/${Api.segment(camp.id)}/prihlasky",
                        mapOf(
                            "accommodation" to accommodation,
                            "arrival" to arrival,
                            "departure" to departure,
                            "club" to club,
                            "consent" to consent,
                            "days" to days,
                            "email" to email.trim(),
                            "firstName" to firstName,
                            "diet" to diet,
                            "health" to health,
                            "isCouple" to isCouple,
                            "lastName" to lastName,
                            "lessons" to camp.trainers.associate { it.id to count(it) },
                            "meals" to camp.meals.map { it.id }.filter { it in meals },
                            "note" to note,
                            "partnerName" to partnerName,
                            "phone" to phone,
                        ) + login,
                    )
                }
                    .onSuccess { response ->
                        val token = response.token
                        if (token == null) {
                            error = response.message
                        } else {
                            Camps.remember(token)
                            // Signed in with the new login.
                            if (login.isNotEmpty()) session.refresh()
                            Camps.load()
                            onSent(token)
                        }
                    }
                    .onFailure {
                        error = it.message
                        refreshCamp()
                    }
                sending = false
            }
        },
    ) {
        if (camp.notice.isNotBlank()) WarningBanner(camp.notice)

        Card {
            if (camp.description.isNotBlank()) Muted(camp.description, 15)
            if (camp.place.isNotBlank()) InfoLine("Místo", camp.place)
            InfoLine("Tance", camp.styleLabel)
            if (camp.arrivalInfo.isNotBlank()) InfoLine("Příjezd", camp.arrivalInfo)
            if (camp.departureInfo.isNotBlank()) InfoLine("Odjezd", camp.departureInfo)
            if (camp.trainers.isNotEmpty()) InfoLine("Trenéři", camp.trainers.joinToString(", ") { it.name })
            camp.deadline?.let { InfoLine("Přihlášky do", Dates.shortDay(it)) }
        }

        if (camp.sections.isNotEmpty()) {
            Card {
                camp.sections.forEachIndexed { index, section ->
                    if (index > 0) HorizontalDivider(color = P.line)
                    var open by remember(section.id) { mutableStateOf(false) }
                    Row(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).clickable { open = !open }.heightIn(min = 36.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(section.title, color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                        Text(if (open) "Skrýt" else "Ukázat", color = P.accent, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                    }
                    if (open) Muted(section.text, 14)
                }
            }
        }

        if (camp.isExternal) {
            WarningBanner(
                if (session.isSignedIn) {
                    "Ceny jsou pro tanečníky mimo TK Koškovi. Jsi člen a nemáš slevu? Ozvi se správci, ať tvůj účet označí."
                } else {
                    "Ceny jsou pro tanečníky mimo TK Koškovi. Členové klubu mají slevu, přihlas se v Účtu."
                },
            )
        }

        if (isFull) FullNotice(camp, left ?: 0)

        Card {
            val price = if (isOwn) camp.ownPricePerDay else camp.pricePerDay
            CardHead("Které dny přijedeš", price?.let { "${czk(it)} ${camp.priceUnit}" } ?: "cena dohodou")
            camp.sortedDays.forEach { day ->
                val free = camp.freePlaces[day.date]
                ChoiceChip(
                    Dates.shortDay(day.date),
                    day.date in chosen,
                    Modifier.fillMaxWidth(),
                    detail = listOfNotNull(
                        listOfNotNull(day.program, day.note).filter { it.isNotBlank() }.joinToString(" · ").takeIf { it.isNotEmpty() },
                        free?.takeIf { it > 0 }?.let { "ubytování: ${freePlacesText(it)}" },
                    ).joinToString("\n"),
                    warning = if (free != null && free <= 0) "ubytování je obsazené" else null,
                ) { if (!camp.wholeOnly) chosen = if (day.date in chosen) chosen - day.date else chosen + day.date }
            }
            if (camp.wholeOnly) {
                FieldNote("Soustředění jde jen celé.")
            } else if (camp.isWhole && days.isNotEmpty() && days.size < camp.days.size) {
                FieldNote("Cena je poměrná podle počtu dní (${days.size} z ${camp.days.size}).")
            }
            if (days.isNotEmpty()) {
                MenuField("Příjezd ${Dates.shortDay(days.first())}", Camp.arrivals, arrival) { arrival = it }
                MenuField("Odjezd ${Dates.shortDay(days.last())}", Camp.departures, departure) { departure = it }
            }
        }

        if (choices.size > 1) {
            Card {
                CardHead("Ubytování")
                ChoicePills(choices.map { it to if (it == "own") "Vlastní" else "S ubytováním" }, accommodation.orEmpty()) { wanted = it }
                FieldNote(
                    when {
                        !isOwn -> "Ubytování je v ceně."
                        camp.ownPricePerDay == null -> "Částku bez ubytování s tebou domluví organizátor."
                        else -> "Bez ubytování je to ${czk(camp.ownPricePerDay ?: 0)} ${camp.priceUnit}."
                    },
                )
            }
        }

        if (camp.meals.isNotEmpty()) {
            Card {
                CardHead("Jídlo a další", "v ceně")
                FieldNote(
                    if (camp.meals.any { it.discount != null }) {
                        "Odškrtni, co nechceš, cena se o to sníží (částka je za osobu)."
                    } else {
                        "Odškrtni, co nechceš, ať víme, kolik toho objednat."
                    },
                )
                ChipGrid(camp.meals) { meal, modifier ->
                    ChoiceChip(meal.name, meal.id in meals, modifier, detail = meal.discount?.let { czk(it) }.orEmpty()) {
                        meals = if (meal.id in meals) meals - meal.id else meals + meal.id
                    }
                }
            }
        }

        if (camp.trainers.isNotEmpty()) {
            Card {
                CardHead("Lekce s trenéry", "platí se na místě")
                FieldNote("Kolik lekcí bys u koho chtěl/a${if (camp.maxLessons > 0) ", nejvýš ${camp.maxLessons} u jednoho trenéra" else ""}. Je to předběžné, organizátor je potvrdí podle počtu přihlášek.")
                camp.trainers.forEachIndexed { index, trainer ->
                    if (index > 0) HorizontalDivider(color = P.line)
                    val most = camp.lessonLimit(trainer, days)
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(trainer.name, color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                        Muted("${money(trainer.price, trainer.currency)} za lekci · učí ${trainer.days.sorted().joinToString(", ") { Dates.shortDay(it) }}", 12)
                        if (most > 0) {
                            CountStepper("Lekcí", count(trainer), 0..most) { lessons = lessons + (trainer.id to it) }
                        } else {
                            Text("Ve vybraných dnech neučí.", color = P.inkSoft, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
        }

        Card {
            CardHead("Kdo se hlásí")
            ChoicePills(listOf("one" to "Jednotlivec", "couple" to "Pár"), if (isCouple) "couple" else "one") { isCouple = it == "couple" }
            Field("Jméno", firstName, { firstName = it }, placeholder = "Jana")
            Field("Příjmení", lastName, { lastName = it }, placeholder = "Nováková")
            if (isCouple) Field("Partner/ka (jméno a příjmení)", partnerName, { partnerName = it }, placeholder = "jméno")
            Field("E-mail", email, { email = it }, placeholder = "jana@seznam.cz", keyboard = KeyboardType.Email)
            Field(if (camp.phoneRequired) "Telefon" else "Telefon (nepovinné)", phone, { phone = it }, placeholder = "777 123 456", keyboard = KeyboardType.Phone)
            Field("Klub (nepovinné)", club, { club = it }, placeholder = "TK Koškovi")
            if (camp.meals.isNotEmpty()) Field("Alergie a dieta (nepovinné)", diet, { diet = it }, placeholder = "např. bez lepku")
            if (camp.asksHealth) {
                Text(
                    "Zdravotní způsobilost${if (isCouple) " (oba)" else ""}",
                    color = P.inkMuted,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                Camp.healthChoices.forEach { (value, label) ->
                    ChoiceChip(label, health == value, Modifier.fillMaxWidth()) { health = value }
                }
            }
            Field(
                "Poznámka (nepovinné)",
                note,
                { note = it },
                placeholder = "např. s kým chceš na pokoj",
                singleLine = false,
                minLines = 2,
            )
        }

        if (asksLogin) {
            Card {
                CardHead("Přihlášení do aplikace")
                val lastDay = camp.sortedDays.lastOrNull()?.let { " (${Dates.shortDay(it.date)})" }.orEmpty()
                FieldNote("Zvol si jméno a heslo. V aplikaci pak uvidíš rozpis soustředění a svoje lekce${if (isCouple) ", stačí jeden účet pro oba" else ""}. Účet je jen na tohle soustředění, po jeho skončení$lastDay se sám smaže.")
                Field("Přihlašovací jméno", username, { username = it }, placeholder = "jméno")
                Field("Heslo (aspoň 8 znaků)", password, { password = it }, password = true)
                Field("Heslo znovu", passwordAgain, { passwordAgain = it }, password = true)
                FieldNote("Účet TK Koškovi už máš? Zavři přihlášku a nejdřív se přihlas v záložce Účet.")
            }
        }

        Card {
            CardHead("Souhrn")
            InfoLine(
                "Soustředění, ${days.size} ${plural(days.size, "den", "dny", "dní")}${if (isCouple && camp.pricePer == "person") " × 2 osoby" else ""}",
                amount?.let { czk(it) } ?: "dohodou",
            )
            if (camp.places > 0 || isOwn) InfoLine("Ubytování", if (isOwn) "vlastní" else if (accommodation == null) "obsazené" else "v ceně")
            lessonsText?.let { InfoLine("Lekce (na místě)", it) }
            HorizontalDivider(color = P.line)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    if (amount == null) "Cena" else "Zaplatíš teď",
                    color = P.ink,
                    fontSize = 17.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.weight(1f),
                )
                Text(amount?.let { czk(it) } ?: "dohodou", color = P.ink, fontSize = 23.sp, fontWeight = FontWeight.ExtraBold)
            }
            FieldNote(
                (if (amount == null) {
                    "Částku bez ubytování s tebou domluví organizátor. QR kód k platbě pak najdeš u své přihlášky."
                } else {
                    "Po odeslání uvidíš QR kód k platbě."
                }) + " Lekce se doplácejí na místě.",
            )
            if (camp.cancelFees.isNotEmpty()) {
                FieldNote("Storno: ${camp.cancelFees.joinToString(", ") { it.text }} z ceny. Přihlášku můžeš zrušit v Moje přihlášky.")
            }
            ToggleRow("Souhlas", consent, "Souhlasím${if (camp.sections.isEmpty() && camp.cancelFees.isEmpty()) "" else " s podmínkami soustředění a s tím"}, aby klub použil tyhle údaje k pořádání soustředění.") { consent = it }
        }
        error?.let { ErrorBanner(it) }
    }
}

// In red: the accommodation is taken, and what is still possible.
@Composable
private fun FullNotice(camp: Camp, left: Int) {
    val shape = RoundedCornerShape(18.dp)
    Row(
        Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(P.busy.background)
            .border(1.5.dp, P.busy.line, shape)
            .padding(16.dp),
    ) {
        Icon(Icons.Rounded.Hotel, contentDescription = null, tint = P.busy.ink, modifier = Modifier.size(24.dp))
        Spacer(Modifier.width(12.dp))
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(
                if (left > 0) {
                    "Ubytování: zbývá už jen $left ${plural(left, "místo", "místa", "míst")}, pro pár nestačí."
                } else {
                    "Ubytování na tyhle dny je obsazené."
                },
                color = P.busy.ink,
                fontSize = 17.sp,
                lineHeight = 22.sp,
                fontWeight = FontWeight.Bold,
            )
            Text(
                when {
                    camp.ownAccommodation == "never" ->
                        "Zkus vybrat jiné dny, nebo se ozvi organizátorovi, kdyby se nějaké místo uvolnilo."
                    camp.ownPricePerDay == null ->
                        "Na soustředění můžeš přijet s vlastním ubytováním – upravenou částku bez ubytování s tebou domluvíme."
                    else ->
                        "Na soustředění můžeš přijet s vlastním ubytováním, cena bez ubytování je ${czk(camp.ownPricePerDay)} ${camp.priceUnit}."
                },
                color = P.busy.ink,
                fontSize = 14.sp,
                lineHeight = 19.sp,
                fontWeight = FontWeight.Medium,
            )
        }
    }
}

// --- Payment ---

// One's own registration: what to pay and how (QR code), and what it holds.
@Composable
private fun CampPaymentSheet(token: String, onDismiss: () -> Unit) {
    var found by remember { mutableStateOf<CampPaymentResponse?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var cancelling by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    suspend fun load() {
        runCatching { Api.get<CampPaymentResponse>("/api/soustredeni/platba/${Api.segment(token)}") }
            .onSuccess { found = it }
            .onFailure { error = it.message }
    }

    LaunchedEffect(token) { load() }

    val data = found
    BrandSheet(
        title = if (data?.registration?.cancelledAt != null) "Přihláška je zrušená" else "Přihláška je odeslaná",
        subtitle = data?.let { "${it.camp.title} · ${it.camp.range}" },
        onDismiss = onDismiss,
        tall = true,
    ) {
        error?.let { ErrorBanner(it) }
        if (data == null) {
            if (error == null) {
                Box(Modifier.fillMaxWidth().padding(vertical = 40.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = P.accent)
                }
            }
            return@BrandSheet
        }

        val registration = data.registration
        when {
            registration.cancelledAt != null -> {
                WarningBanner(cancelledText(registration))
                data.payment?.let { PaymentCard(it, "Zaplať storno QR kódem") }
            }
            registration.paidAt != null -> NoticeBanner("Platbu máme, děkujeme. Těšíme se na tebe!")
            data.payment != null -> PaymentCard(data.payment)
            registration.isAmountOpen ->
                WarningBanner("Přijedeš s vlastním ubytováním. Částku s tebou domluví organizátor, QR kód k platbě se pak objeví tady.")
            else -> NoticeBanner("Za soustředění se předem nic neplatí.")
        }

        if (data.lessonPlan.isNotEmpty()) {
            Card {
                CardHead("Tvoje lekce")
                data.lessonPlan.forEach { InfoLine("${Dates.shortDay(it.date)} · ${it.start}–${it.end}", it.trainer) }
                FieldNote("Časy se můžou ještě změnit, před soustředěním se sem podívej znovu.")
            }
        }
        Card {
            CardHead("Tvoje přihláška")
            InfoLine("Kdo", registration.name)
            InfoLine("Dny", registration.days.joinToString(", ") { Dates.shortDay(it) })
            if (registration.arrivalText.isNotEmpty()) InfoLine("Příjezd a odjezd", registration.arrivalText)
            if (data.camp.places > 0 || registration.accommodation == "own") {
                InfoLine("Ubytování", if (registration.accommodation == "own") "vlastní" else "v ceně")
            }
            if (data.camp.meals.isNotEmpty()) {
                InfoLine("Jídlo", registration.meals.joinToString(", ") { it.name }.ifEmpty { "bez jídla" })
            }
            registration.lessons.forEach { InfoLine("Lekce · ${it.name}", "${it.count} × ${money(it.price, it.currency)}") }
            data.camp.lessonsTotal(registration.lessons)?.let { InfoLine("Lekce celkem (na místě)", it) }
            FieldNote("Přihlášku najdeš v Info v Moje přihlášky. Potřebuješ něco změnit? Ozvi se organizátorovi.")
        }
        if (data.cancellation != null) {
            DangerButton("Zrušit přihlášku", icon = Icons.Rounded.Cancel) { cancelling = true }
        }
    }

    val cancellation = data?.cancellation
    if (cancelling && cancellation != null) {
        ConfirmDialog(
            title = "Zrušit přihlášku?",
            confirm = "Zrušit přihlášku",
            text = when {
                cancellation.fee > 0 -> "Storno je dnes ${cancellation.percent} %, tedy ${czk(cancellation.fee)}."
                cancellation.percent > 0 && data.registration.isAmountOpen ->
                    "Storno je dnes ${cancellation.percent} %, částku domluvíš s organizátorem."
                else -> "Dnes je zrušení zdarma."
            } + " Obnovit ji pak může jen organizátor.",
            onDismiss = { cancelling = false },
        ) {
            scope.launch {
                runCatching {
                    Api.send<MessageResponse>(
                        "POST",
                        "/api/soustredeni/platba/${Api.segment(token)}/zrusit",
                        mapOf("fee" to cancellation.fee),
                    )
                }
                    .onSuccess { error = null }
                    .onFailure { error = it.message }
                load()
                Camps.load()
            }
        }
    }
}

private fun cancelledText(registration: CampRegistration): String {
    val fee = registration.cancelFee
    val percent = registration.cancelPercent ?: 0
    return when {
        fee > 0 -> "Přihláška je zrušená, storno $percent % je ${czk(fee)}." +
            if (registration.paidAt == null) "" else " Organizátor ti vrátí ${czk(registration.amount - fee)}."
        registration.paidAt != null -> "Přihláška je zrušená, organizátor ti vrátí ${czk(registration.amount)}."
        registration.isAmountOpen && percent > 0 -> "Přihláška je zrušená, storno je $percent %. Částku s tebou domluví organizátor."
        else -> "Přihláška je zrušená, nic neplatíš."
    }
}

@Composable
private fun PaymentCard(payment: CampPayment, title: String = "Zaplať QR kódem") {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val code = remember(payment.qrText) { qrBitmap(payment.qrText) }
    var saved by remember { mutableStateOf<String?>(null) }

    Card {
        CardHead(title, czk(payment.amount))
        Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
            Image(
                code.asImageBitmap(),
                contentDescription = "QR kód k platbě",
                filterQuality = FilterQuality.None,
                modifier = Modifier.size(230.dp).clip(RoundedCornerShape(12.dp)),
            )
        }
        // Older phones would need a permission to write among the pictures.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            SecondaryButton("Uložit QR kód do galerie", icon = Icons.Rounded.SaveAlt) {
                scope.launch {
                    val done = withContext(Dispatchers.IO) { runCatching { saveToGallery(context, code, payment.variableSymbol) }.getOrDefault(false) }
                    saved = if (done) "QR kód je v galerii (Obrázky)." else "Uložení se nepovedlo, zadej platbu ručně."
                }
            }
            saved?.let { FieldNote(it) }
        }
        FieldNote("Platíš na tomhle telefonu? QR kód ulož a v bankovní aplikaci ho otevři z galerie, nebo zadej platbu ručně.")
        CopyLine("Částka", czk(payment.amount), payment.amount.toString())
        CopyLine("Číslo účtu", payment.account)
        CopyLine("Variabilní symbol", payment.variableSymbol)
        payment.message?.let { CopyLine("Zpráva", it) }
        payment.payBy?.let { InfoLine("Zaplať do", Dates.shortDay(it)) }
        if (payment.payNote.isNotBlank()) FieldNote(payment.payNote)
    }
}

// A value to copy into the bank's app.
@Composable
private fun CopyLine(label: String, value: String, copied: String = value) {
    val clipboard = LocalClipboardManager.current
    var done by remember { mutableStateOf(false) }
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 40.dp)
            .clip(RoundedCornerShape(10.dp))
            .clickable(onClickLabel = "Kopírovat") {
                clipboard.setText(AnnotatedString(copied))
                done = true
            },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, color = P.inkMuted, fontSize = 14.sp)
        Spacer(Modifier.width(12.dp))
        Text(
            value,
            color = P.ink,
            fontSize = 15.sp,
            fontWeight = FontWeight.SemiBold,
            textAlign = androidx.compose.ui.text.style.TextAlign.End,
            modifier = Modifier.weight(1f),
        )
        Spacer(Modifier.width(8.dp))
        Icon(
            if (done) Icons.Rounded.CheckCircle else Icons.Rounded.ContentCopy,
            contentDescription = "Kopírovat",
            tint = if (done) P.free.ink else P.accent,
            modifier = Modifier.size(19.dp),
        )
    }
}

private fun qrBitmap(text: String): Bitmap {
    val hints = mapOf(EncodeHintType.ERROR_CORRECTION to ErrorCorrectionLevel.M, EncodeHintType.MARGIN to 3)
    val code = QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, 900, 900, hints)
    val pixels = IntArray(code.width * code.height) { index ->
        if (code[index % code.width, index / code.width]) 0xFF003758.toInt() else 0xFFFFFFFF.toInt()
    }
    return Bitmap.createBitmap(pixels, code.width, code.height, Bitmap.Config.ARGB_8888)
}

private fun saveToGallery(context: Context, code: Bitmap, name: String): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false
    val values = ContentValues().apply {
        put(MediaStore.Images.Media.DISPLAY_NAME, "QR platba $name.png")
        put(MediaStore.Images.Media.MIME_TYPE, "image/png")
        put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/TK Koškovi")
    }
    val uri = context.contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: return false
    return context.contentResolver.openOutputStream(uri)?.use { code.compress(Bitmap.CompressFormat.PNG, 100, it) } ?: false
}
