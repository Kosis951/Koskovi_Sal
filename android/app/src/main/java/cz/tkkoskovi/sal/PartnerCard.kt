package cz.tkkoskovi.sal

import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.PersonOff
import androidx.compose.material.icons.rounded.People
import androidx.compose.material.icons.Icons
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import java.net.URLEncoder

// A dancing couple with two accounts: one asks, the other accepts, and both
// then see the lessons of either of them. Only names are shown.

@Serializable
data class PartnerPerson(val id: String = "", val name: String = "", val username: String = "")

@Serializable
data class Partnerships(
    val partner: PartnerPerson? = null,
    val incoming: List<PartnerPerson> = emptyList(),
    val outgoing: List<PartnerPerson> = emptyList(),
    val message: String? = null,
)

@Serializable
data class FoundPeople(val people: List<PartnerPerson> = emptyList())

@Composable
fun PartnerCard() {
    val scope = rememberCoroutineScope()
    var state by remember { mutableStateOf<Partnerships?>(null) }
    var message by remember { mutableStateOf<String?>(null) }
    var searching by remember { mutableStateOf(false) }
    var confirmingEnd by remember { mutableStateOf(false) }

    suspend fun load() {
        runCatching { Api.get<Partnerships>("/api/account/partners") }.onSuccess { state = it }
    }

    fun respond(id: String, action: String) {
        scope.launch {
            runCatching { Api.send<Partnerships>("PATCH", "/api/account/partners/${Api.segment(id)}", mapOf("action" to action)) }
                .onSuccess {
                    state = it
                    message = it.message
                }
                .onFailure { message = it.message }
        }
    }

    LaunchedEffect(Tour.isActive) { load() }

    Card {
        CardTitle("Partner/ka", Icons.Rounded.People)
        val partner = state?.partner
        if (partner != null) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(partner.name, color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                Badge("Spojeno", P.free)
            }
            Muted("Vidíte společně svoje lekce z rozpisu a oběma chodí připomínky.", 13)
            Text(
                "Ukončit partnerství",
                color = P.busy.ink,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.clickable { confirmingEnd = true },
            )
        } else {
            state?.incoming.orEmpty().forEach { person ->
                Column(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(P.training.background)
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text("${person.name} tě žádá o partnerství", color = P.ink, fontWeight = FontWeight.SemiBold)
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                        PrimaryButton("Přijmout", Modifier.weight(1f)) { respond(person.id, "accept") }
                        SecondaryButton("Odmítnout", Modifier.weight(1f)) { respond(person.id, "decline") }
                    }
                }
            }
            state?.outgoing.orEmpty().forEach { person ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(person.name, color = P.ink, fontWeight = FontWeight.SemiBold)
                        Muted("Čeká na potvrzení", 12)
                    }
                    Text(
                        "Zrušit",
                        color = P.accent,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.clickable { respond(person.id, "cancel") }.padding(8.dp),
                    )
                }
            }
            Muted("Tančíte každý na svůj účet? Najdi partnera/ku podle příjmení a pošli žádost – pak uvidíte lekce společně.", 13)
            SecondaryButton("Najít partnera/ku") { searching = true }
        }
        message?.let { Text(it, color = P.accent, fontSize = 13.sp, fontWeight = FontWeight.SemiBold) }
    }

    if (searching) {
        PartnerSearchSheet(onDismiss = { searching = false }) { text ->
            searching = false
            message = text
            scope.launch { load() }
        }
    }

    if (confirmingEnd) {
        ConfirmDialog(
            title = "Ukončit partnerství?",
            text = "Přestanete vidět lekce toho druhého.",
            confirm = "Ukončit",
            onDismiss = { confirmingEnd = false },
        ) {
            state?.partner?.id?.let { respond(it, "end") }
        }
    }
}

@Composable
private fun PartnerSearchSheet(onDismiss: () -> Unit, onSent: (String) -> Unit) {
    val scope = rememberCoroutineScope()
    var query by remember { mutableStateOf("") }
    var people by remember { mutableStateOf<List<PartnerPerson>>(emptyList()) }
    var searched by remember { mutableStateOf(false) }
    var sending by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    // Suggestions while typing: a short pause after the last letter, then ask.
    LaunchedEffect(query) {
        val wanted = query.trim()
        if (wanted.length < 3) {
            people = emptyList()
            searched = false
            return@LaunchedEffect
        }
        delay(300)
        runCatching { Api.get<FoundPeople>("/api/account/partners/search?q=${URLEncoder.encode(wanted, "UTF-8")}").people }
            .onSuccess {
                people = it
                searched = true
                error = null
            }
            .onFailure { if (it !is CancellationException) error = it.message }
    }

    BrandSheet(
        title = "Najít partnera/ku",
        subtitle = "Napiš aspoň 3 písmena jména nebo příjmení",
        onDismiss = onDismiss,
    ) {
        Card {
            Field("Jméno nebo příjmení", query, { query = it }, placeholder = "např. Dvořáková", icon = Icons.Rounded.Search)
            FieldNote("Na velikosti písmen ani háčcích a čárkách nezáleží.")
        }
        if (searched && people.isEmpty()) {
            EmptyCard(Icons.Rounded.PersonOff, "Nikoho jsme nenašli", "Partner/ka si musí v profilu vyplnit jméno a příjmení.")
        }
        if (people.isNotEmpty()) {
            Card(padding = 14) {
                people.forEachIndexed { index, person ->
                    if (index > 0) HorizontalDivider(color = P.line)
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 10.dp)) {
                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier.size(36.dp).clip(CircleShape).background(Brush.linearGradient(P.gradient)),
                        ) {
                            Text(
                                person.name.split(" ").filter { it.isNotEmpty() }.take(2).joinToString("") { it.take(1) }.uppercase(),
                                color = Color.White,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                        Spacer(Modifier.width(12.dp))
                        Text(person.name, color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                        Spacer(Modifier.width(8.dp))
                        Text(
                            "Poslat žádost",
                            color = P.accent,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.clickable(enabled = !sending) {
                                sending = true
                                scope.launch {
                                    runCatching { Api.send<Partnerships>("POST", "/api/account/partners", mapOf("username" to person.username)) }
                                        .onSuccess { onSent(it.message ?: "Žádost je odeslaná.") }
                                        .onFailure { error = it.message }
                                    sending = false
                                }
                            },
                        )
                    }
                }
            }
        }
        error?.let { ErrorBanner(it) }
    }
}
