package cz.tkkoskovi.sal

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CreditCard
import androidx.compose.material.icons.rounded.FileDownload
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable

// Who had how many lessons with a visiting trainer and how many are paid
// (GET /api/rozpis/platby).
@Serializable
data class PaymentPerson(
    val key: String,
    val name: String = "",
    val lessons: Int = 0,
    val paid: Int = 0,
    val times: List<String> = emptyList(),
)

@Serializable
data class SchedulePayments(val id: Int, val title: String = "", val price: Int? = null, val people: List<PaymentPerson> = emptyList())

@Serializable
private data class SchedulePaymentsList(val schedules: List<SchedulePayments> = emptyList())

@Serializable
private data class SchedulePaymentsSaved(val schedule: SchedulePayments)

@Composable
fun SchedulePaymentsSheet(schedule: Int, onDismiss: () -> Unit) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    var data by remember { mutableStateOf<SchedulePayments?>(null) }
    var price by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(true) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var notice by remember { mutableStateOf<String?>(null) }

    fun show(loaded: SchedulePayments?) {
        data = loaded
        price = loaded?.price?.toString().orEmpty()
    }

    fun save(change: Map<String, Any?>) {
        saving = true
        scope.launch {
            runCatching { Api.send<SchedulePaymentsSaved>("PUT", "/api/rozpis/platby", change + ("id" to schedule)) }
                .onSuccess {
                    show(it.schedule)
                    error = null
                }
                .onFailure { error = it.message }
            saving = false
        }
    }

    // The table for Excel; it needs the mark at the start for Czech letters.
    val saver = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("text/csv")) { uri ->
        if (uri != null) {
            scope.launch {
                runCatching {
                    val table = Api.raw("GET", "/api/rozpis/platby?id=$schedule&tabulka=1")
                    withContext(Dispatchers.IO) {
                        context.contentResolver.openOutputStream(uri)!!.use { it.write(("\uFEFF" + table.removePrefix("\uFEFF")).toByteArray()) }
                    }
                }
                    .onSuccess { notice = "Tabulka je uložená." }
                    .onFailure { error = it.message ?: "Tabulku se nepodařilo uložit." }
            }
        }
    }

    LaunchedEffect(Unit) {
        runCatching { Api.get<SchedulePaymentsList>("/api/rozpis/platby") }
            .onSuccess { loaded -> show(loaded.schedules.firstOrNull { it.id == schedule }) }
            .onFailure { error = it.message }
        loading = false
    }

    BrandSheet(title = "Lekce a platby", subtitle = data?.title, onDismiss = onDismiss, tall = true) {
        error?.let { ErrorBanner(it) }
        notice?.let { NoticeBanner(it) }
        val shown = data
        if (shown == null) {
            if (loading) ListState(loading = true, error = null, empty = true, emptyText = "")
            else if (error == null) EmptyCard(Icons.Rounded.CreditCard, "Zatím žádné lekce", "Až budou v uloženém rozpisu jména, uvidíš tu lekce a platby.")
            return@BrandSheet
        }
        val lessons = shown.people.sumOf { it.lessons }
        val paid = shown.people.sumOf { it.paid }

        fun amount(count: Int) = "$count" + (shown.price?.let { " (${czk(count * it)})" } ?: "")

        Card {
            InfoLine("Lekcí", "$lessons")
            InfoLine("Zaplaceno", amount(paid))
            InfoLine("Zbývá", amount(lessons - paid))
            Field("Cena lekce (Kč)", price, { text -> price = text.filter { it.isDigit() }.take(6) }, placeholder = "bez ceny", keyboard = KeyboardType.Number)
            if (price != shown.price?.toString().orEmpty()) {
                SecondaryButton("Uložit cenu", enabled = !saving) { save(mapOf("price" to price.toIntOrNull())) }
            }
            SecondaryButton("Stáhnout tabulku", icon = Icons.Rounded.FileDownload) { saver.launch("lekce-platby.csv") }
        }
        Card {
            shown.people.forEachIndexed { index, person ->
                if (index > 0) HorizontalDivider(color = P.line)
                Text(person.name, color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                Muted(person.times.joinToString(", "), 12)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    PaidStep("−", "${person.name}: o zaplacenou lekci méně", person.paid > 0 && !saving) {
                        save(mapOf("key" to person.key, "paid" to person.paid - 1))
                    }
                    Spacer(Modifier.width(8.dp))
                    Badge("zaplaceno ${person.paid} z ${person.lessons}", if (person.paid == person.lessons) P.free else P.cleanup)
                    Spacer(Modifier.width(8.dp))
                    PaidStep("+", "${person.name}: o zaplacenou lekci víc", person.paid < person.lessons && !saving) {
                        save(mapOf("key" to person.key, "paid" to person.paid + 1))
                    }
                    Spacer(Modifier.weight(1f))
                    if (person.paid < person.lessons) {
                        Text(
                            "Vše",
                            color = P.accent,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.clickable(enabled = !saving) { save(mapOf("key" to person.key, "paid" to person.lessons)) }.padding(10.dp),
                        )
                    }
                }
                if (shown.price != null && person.paid < person.lessons) {
                    Text("Zbývá ${czk((person.lessons - person.paid) * shown.price)}", color = P.cleanup.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}

@Composable
private fun PaidStep(text: String, label: String, enabled: Boolean, onClick: () -> Unit) {
    Box(
        Modifier
            .size(38.dp)
            .clip(CircleShape)
            .background(P.subtle)
            .border(1.dp, P.line, CircleShape)
            .clickable(enabled = enabled, onClick = onClick)
            .semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) {
        Text(text, color = if (enabled) P.ink else P.inkSoft, fontSize = 18.sp, fontWeight = FontWeight.Bold)
    }
}
