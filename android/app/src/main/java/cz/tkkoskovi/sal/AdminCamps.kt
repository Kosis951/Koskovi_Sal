package cz.tkkoskovi.sal

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.MoreHoriz
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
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
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import java.text.Collator

@Serializable
private data class RegistrationsResponse(val registrations: List<CampRegistration> = emptyList())

// Správa → Soustředění: the camps, their settings and who is registered.
@Composable
fun AdminCamps(onBack: () -> Unit) {
    val scope = rememberCoroutineScope()
    var camps by remember { mutableStateOf<List<Camp>>(emptyList()) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var notice by remember { mutableStateOf<String?>(null) }
    var editing by remember { mutableStateOf<Camp?>(null) }
    var opened by remember { mutableStateOf<String?>(null) }
    var account by remember { mutableStateOf("") }

    suspend fun load() {
        loading = true
        runCatching { Api.get<CampsResponse>("/api/soustredeni?vse=1") }
            .onSuccess {
                camps = it.camps
                account = it.defaultAccount
                error = null
            }
            .onFailure { error = it.message }
        loading = false
    }

    LaunchedEffect(Unit) { load() }

    val shown = camps.firstOrNull { it.id == opened }
    if (shown != null) {
        BackHandler { opened = null }
        AdminCampRegistrations(shown, onBack = { opened = null }) { scope.launch { load() } }
        return
    }

    ScreenScaffold(
        header = {
            SubHeader(AdminPage.Camps.title, "Správa", onBack) {
                HeaderButton(Icons.Rounded.Add, "Nové soustředění") {
                    editing = Camp(
                        isPlanned = true,
                        maxLessons = 5,
                        pricePeriod = "camp",
                        phoneRequired = true,
                        meals = listOf(CampMeal("obedy", "Obědy"), CampMeal("svaciny", "Svačiny")),
                    )
                }
            }
        },
        onRefresh = { load() },
    ) {
        notice?.let { item { NoticeBanner(it) } }
        item { ListState(loading, error, camps.isEmpty(), "Zatím žádné soustředění. Přidáš ho nahoře plusem.") }
        item {
            Card {
                Field("Číslo účtu pro všechna soustředění", account, { account = it }, placeholder = "123456789/0100")
                SecondaryButton("Uložit účet") {
                    scope.launch {
                        runCatching { Api.send<MessageResponse>("PUT", "/api/soustredeni/nastaveni", mapOf("account" to account)) }
                            .onSuccess {
                                notice = it.message
                                error = null
                            }
                            .onFailure { error = it.message }
                    }
                }
            }
        }
        camps.forEach { camp ->
            item(key = camp.id) {
                Card {
                    Row(verticalAlignment = Alignment.Top) {
                        Column(Modifier.weight(1f)) {
                            Text(camp.title, color = P.ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
                            Muted(listOf(camp.range, camp.styleLabel, camp.place).filter { it.isNotBlank() }.joinToString(" · "), 13)
                        }
                        Spacer(Modifier.width(8.dp))
                        Badge(
                            if (camp.isOpen) "Spuštěné" else if (camp.isPlanned) "Plánované" else "Vypnuté",
                            if (camp.isOpen) P.free else if (camp.isPlanned) P.training else P.closed,
                        )
                    }
                    Text(
                        "${camp.registrationCount} ${plural(camp.registrationCount, "přihláška", "přihlášky", "přihlášek")}, zaplaceno ${camp.paidCount}",
                        color = P.ink,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    camp.freePlaces.values.minOrNull()?.let { free ->
                        Text(
                            when {
                                free > 0 -> "Ubytování: volno $free z ${camp.places} míst"
                                free == 0 -> "Ubytování je plné (${camp.places} míst)"
                                else -> "Ubytování je přeplněné o ${-free} (${camp.places} míst)"
                            },
                            color = if (free > 0) P.inkMuted else P.busy.ink,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                    Muted("Uvidí: ${camp.audienceLabel}", 13)
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        SecondaryButton("Přihlášky", Modifier.weight(1f)) { opened = camp.id }
                        SecondaryButton("Upravit", Modifier.weight(1f)) { editing = camp }
                    }
                }
            }
        }
    }

    editing?.let { camp ->
        CampEditSheet(camp, onDismiss = { editing = null }) { message ->
            notice = message
            editing = null
            scope.launch {
                load()
                Camps.load()
            }
        }
    }
}

// --- Who is registered ---

@Composable
private fun AdminCampRegistrations(camp: Camp, onBack: () -> Unit, onChange: () -> Unit) {
    val scope = rememberCoroutineScope()
    var registrations by remember { mutableStateOf<List<CampRegistration>>(emptyList()) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var pricing by remember { mutableStateOf<CampRegistration?>(null) }
    var renaming by remember { mutableStateOf<CampRegistration?>(null) }
    var pairing by remember { mutableStateOf<CampRegistration?>(null) }
    var staying by remember { mutableStateOf<CampRegistration?>(null) }
    var notice by remember { mutableStateOf<String?>(null) }
    var deleting by remember { mutableStateOf<CampRegistration?>(null) }
    val path = "/api/soustredeni/${Api.segment(camp.id)}/prihlasky"

    suspend fun load() {
        loading = true
        runCatching { Api.get<RegistrationsResponse>(path).registrations }
            .onSuccess {
                registrations = it
                error = null
            }
            .onFailure { error = it.message }
        loading = false
    }

    fun send(method: String, registration: CampRegistration, body: Map<String, Any?>? = null) {
        notice = null
        scope.launch {
            runCatching { Api.send<MessageResponse>(method, "$path/${registration.id}", body) }
                .onFailure { error = it.message }
                .onSuccess {
                    load()
                    onChange()
                }
        }
    }

    LaunchedEffect(Unit) { load() }

    val active = registrations.filter { it.cancelledAt == null }
    var filter by remember { mutableStateOf("all") }
    fun matches(item: CampRegistration, value: String) = when (value) {
        "unpaid" -> item.owes != null
        "paid" -> item.paidAt != null
        "cancelled" -> item.cancelledAt != null
        else -> true
    }
    // The club's members first, then the others, by surname.
    val listed = registrations
        .filter { matches(it, filter) }
        .sortedWith(compareByDescending<CampRegistration> { it.isClub }.thenBy(Collator.getInstance(Dates.czech)) { it.lastName })
    ScreenScaffold(header = { SubHeader(camp.title, "Přihlášky", onBack) }, onRefresh = { load() }) {
        item { ListState(loading, error, registrations.isEmpty(), "Zatím se nikdo nepřihlásil.") }
        notice?.let { item { NoticeBanner(it) } }
        if (registrations.isNotEmpty()) {
            item {
                Card {
                    InfoLine("Zaplaceno", "${czk(active.filter { it.paidAt != null }.sumOf { it.amount })} z ${czk(active.sumOf { it.amount })}")
                    val open = active.count { it.isAmountOpen }
                    if (open > 0) {
                        Text("$open× částka k domluvení", color = P.busy.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
            item {
                Card {
                    CardHead("Kolik lidí který den")
                    camp.sortedDays.forEachIndexed { index, day ->
                        if (index > 0) HorizontalDivider(color = P.line)
                        val there = active.filter { day.date in it.days }
                        val beds = there.filter { it.accommodation == "camp" }.sumOf { it.people }
                        InfoLine(
                            Dates.shortDay(day.date),
                            "${there.sumOf { it.people }}" + if (camp.places > 0) " (ubytování $beds z ${camp.places})" else "",
                        )
                        camp.meals.forEach { meal ->
                            InfoLine("   ${meal.name}", "${there.filter { item -> item.meals.any { it.id == meal.id } }.sumOf { it.people }}")
                        }
                    }
                }
            }
            if (camp.trainers.isNotEmpty()) {
                item {
                    Card {
                        CardHead("Zájem o lekce")
                        camp.trainers.forEach { trainer ->
                            val wanted = active.flatMap { it.lessons }.filter { it.trainerId == trainer.id }.sumOf { it.count }
                            InfoLine(trainer.name, "$wanted z ${camp.lessons(trainer)}")
                            // Who wants how many.
                            active.forEach { item ->
                                item.lessons.firstOrNull { it.trainerId == trainer.id }?.let { InfoLine("   ${item.name}", "${it.count}×") }
                            }
                            if (trainer.id != camp.trainers.last().id) HorizontalDivider(color = P.line)
                        }
                    }
                }
            }
            item {
                Card {
                    MenuField(
                        "Ukázat",
                        listOf("all" to "Všechny přihlášky", "unpaid" to "Nezaplacené", "paid" to "Zaplacené", "cancelled" to "Zrušené")
                            .map { (value, label) -> value to "$label (${registrations.count { matches(it, value) }})" },
                        filter,
                    ) { filter = it }
                    if (filter == "unpaid") {
                        Text(
                            "Chybí ${czk(registrations.sumOf { it.owes ?: 0 })}",
                            color = P.busy.ink,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
            }
            if (listed.isEmpty()) item { FieldNote("Žádná taková přihláška.") }
            listed.forEach { registration ->
                item(key = registration.id) {
                    RegistrationCard(
                        camp,
                        registration,
                        onAmount = { pricing = registration },
                        onName = { renaming = registration },
                        onPartner = { pairing = registration },
                        onStay = { staying = registration },
                        onDelete = { deleting = registration },
                        onChange = { send("PATCH", registration, it) },
                    )
                }
            }
        }
    }

    renaming?.let { registration ->
        NamesDialog(registration, onDismiss = { renaming = null }) { names ->
            renaming = null
            send("PATCH", registration, mapOf("names" to names))
        }
    }
    pairing?.let { registration ->
        PartnerDialog(registration, onDismiss = { pairing = null }) { partner ->
            pairing = null
            send("PATCH", registration, mapOf("partner" to partner))
        }
    }
    staying?.let { registration ->
        StaySheet(camp, registration, onDismiss = { staying = null }) { stay ->
            val answer = Api.send<MessageResponse>("PATCH", "$path/${registration.id}", mapOf("stay" to stay))
            notice = answer.message?.let { "${registration.name}: $it" }
            staying = null
            load()
            onChange()
        }
    }
    pricing?.let { registration ->
        AmountDialog(registration, onDismiss = { pricing = null }) { amount ->
            pricing = null
            send("PATCH", registration, mapOf("amount" to amount))
        }
    }
    deleting?.let { registration ->
        ConfirmDialog(
            title = "Smazat přihlášku?",
            confirm = "Smazat",
            text = "${registration.name} – smažou se i údaje. Nejde to vrátit.",
            onDismiss = { deleting = null },
        ) { send("DELETE", registration) }
    }
}

@Composable
private fun RegistrationCard(
    camp: Camp,
    item: CampRegistration,
    onAmount: () -> Unit,
    onName: () -> Unit,
    onPartner: () -> Unit,
    onStay: () -> Unit,
    onDelete: () -> Unit,
    onChange: (Map<String, Any?>) -> Unit,
) {
    var menu by remember { mutableStateOf(false) }
    val cancelled = item.cancelledAt != null

    Card(Modifier.alpha(if (cancelled) 0.6f else 1f), padding = 14) {
        Row(verticalAlignment = Alignment.Top) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(item.name, color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f, fill = false))
                    if (item.isClub) {
                        Spacer(Modifier.width(6.dp))
                        Badge("TK", P.training)
                    }
                }
                if (item.isExternal) Text("externí cena", color = P.cleanup.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                SelectionContainer { Muted(listOf(item.email, item.phone, item.club).filter { it.isNotBlank() }.joinToString(" · "), 12) }
                Muted(item.days.joinToString(", ") { Dates.shortDay(it) }, 12)
                if (item.arrivalText.isNotEmpty()) {
                    Text(item.arrivalText, color = P.inkMuted, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
                if (item.accommodation == "own") {
                    Text("vlastní ubytování", color = P.busy.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
                if (camp.meals.isNotEmpty()) Muted("jídlo: ${item.meals.joinToString(", ") { it.name }.ifEmpty { "nic" }}", 12)
                if (item.lessons.isNotEmpty()) Muted("lekce: ${item.lessons.joinToString(", ") { "${it.name} ${it.count}×" }}", 12)
                camp.lessonsTotal(item.lessons)?.let { Muted("lekce celkem: $it", 12) }
                if (item.diet.isNotBlank()) {
                    Text("alergie a dieta: ${item.diet}", color = P.cleanup.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
                Camp.healthChoices.firstOrNull { it.first == item.health }?.let { Muted("způsobilost: ${it.second}", 12) }
                if (item.note.isNotBlank()) Muted("„${item.note}“", 12)
            }
            Spacer(Modifier.width(8.dp))
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(
                    if (item.isAmountOpen) "dohodou" else czk(item.amount),
                    color = if (item.isAmountOpen) P.busy.ink else P.ink,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                )
                Text("VS ${item.variableSymbol}", color = P.inkSoft, fontSize = 11.sp)
                item.cancelPercent?.let { percent ->
                    Text("storno $percent % = ${czk(item.cancelFee)}", color = P.busy.ink, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                    if (item.paidAt != null) {
                        Text("vrátit ${czk(item.amount - item.cancelFee)}", color = P.busy.ink, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
                if (cancelled) Badge("Zrušená", P.closed) else if (item.paidAt != null) Badge("Zaplaceno", P.free)
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (cancelled) {
                SecondaryButton("Obnovit", Modifier.weight(1f)) { onChange(mapOf("cancelled" to false)) }
            } else if (item.isAmountOpen) {
                SecondaryButton("Zadat částku", Modifier.weight(1f), onClick = onAmount)
            } else {
                SecondaryButton(if (item.paidAt == null) "Označit zaplacené" else "Zrušit zaplacení", Modifier.weight(1f)) {
                    onChange(mapOf("paid" to (item.paidAt == null)))
                }
            }
            Spacer(Modifier.width(6.dp))
            Box {
                IconButton(onClick = { menu = true }) {
                    Icon(Icons.Rounded.MoreHoriz, contentDescription = "Další možnosti", tint = P.accent)
                }
                DropdownMenu(expanded = menu, onDismissRequest = { menu = false }, containerColor = P.surface) {
                    @Composable
                    fun option(text: String, action: () -> Unit) = DropdownMenuItem(
                        text = { Text(text, color = P.ink, fontSize = 16.sp) },
                        onClick = {
                            menu = false
                            action()
                        },
                    )
                    if (!cancelled && !item.isCouple) option("Doplnit partnera/ku", onPartner)
                    if (!cancelled) option("Upravit dny a odjezd", onStay)
                    option("Upravit jméno", onName)
                    if (!cancelled && item.paidAt == null) {
                        option(if (item.isAmountOpen) "Zadat částku" else "Změnit částku", onAmount)
                        if (camp.externalMode != "none") {
                            option(if (item.isExternal) "Dát cenu TK" else "Dát externí cenu") {
                                onChange(mapOf("isExternal" to !item.isExternal))
                            }
                        }
                        if (camp.places > 0 || item.accommodation == "own") {
                            val own = item.accommodation == "own"
                            option(if (own) "Dát s ubytováním" else "Dát bez ubytování") {
                                onChange(mapOf("accommodation" to if (own) "camp" else "own"))
                            }
                        }
                    }
                    if (cancelled && item.cancelFee > 0) {
                        option(if (item.paidAt == null) "Storno zaplaceno" else "Zrušit zaplacení") { onChange(mapOf("paid" to (item.paidAt == null))) }
                    }
                    if (cancelled) option("Smazat", onDelete) else option("Zrušit přihlášku") { onChange(mapOf("cancelled" to true)) }
                }
            }
        }
    }
}

// Somebody registered alone: the partner's name makes it a couple's registration.
@Composable
private fun PartnerDialog(registration: CampRegistration, onDismiss: () -> Unit, onSave: (String) -> Unit) {
    var partner by remember { mutableStateOf(registration.partnerName) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Doplnit partnera/ku", fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(registration.name, color = P.ink, fontWeight = FontWeight.SemiBold)
                Field("Partner/ka (jméno a příjmení)", partner, { partner = it.take(80) })
                Text("Z přihlášky bude přihláška páru, i v rozpisu lekcí. Částka se přepočítá na dva, když přihláška není zaplacená a částka nebyla domluvená zvlášť.")
            }
        },
        confirmButton = {
            TextButton(onClick = { onSave(partner) }, enabled = partner.isNotBlank()) {
                Text("Doplnit", color = P.accent, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Zpět") } },
        containerColor = P.surface,
        titleContentColor = P.ink,
        textContentColor = P.inkMuted,
    )
}

// The days of somebody who leaves earlier or comes later than registered.
@Composable
private fun StaySheet(camp: Camp, registration: CampRegistration, onDismiss: () -> Unit, onSave: suspend (Map<String, Any?>) -> Unit) {
    val scope = rememberCoroutineScope()
    var chosen by remember { mutableStateOf(registration.days.toSet()) }
    var arrival by remember { mutableStateOf(registration.arrival) }
    var departure by remember { mutableStateOf(registration.departure) }
    var working by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val days = camp.sortedDays.map { it.date }.filter { it in chosen }

    BrandSheet(
        "Upravit dny a odjezd",
        registration.name,
        onDismiss = onDismiss,
        primaryTitle = "Uložit",
        primaryEnabled = days.isNotEmpty(),
        working = working,
        onPrimary = {
            scope.launch {
                working = true
                runCatching { onSave(mapOf("days" to days, "arrival" to arrival, "departure" to departure)) }
                    .onFailure { error = it.message }
                working = false
            }
        },
    ) {
        error?.let { ErrorBanner(it) }
        Card {
            CardHead("Které dny tam je")
            camp.sortedDays.forEach { day ->
                ChoiceChip(Dates.shortDay(day.date), day.date in chosen, Modifier.fillMaxWidth(), detail = day.program) {
                    chosen = if (day.date in chosen) chosen - day.date else chosen + day.date
                }
            }
            if (days.isEmpty()) {
                FieldNote("Vyber aspoň jeden den.")
            } else {
                MenuField("Příjezd ${Dates.shortDay(days.first())}", Camp.arrivals, arrival) { arrival = it }
                MenuField("Odjezd ${Dates.shortDay(days.last())}", Camp.departures, departure) { departure = it }
            }
            FieldNote("Lekce v rozpisu zůstanou na svém místě, ty, které by nestihl/a, budou v rozpisu červeně. Částka se přepočítá podle počtu dní, když přihláška není zaplacená a částka nebyla domluvená zvlášť.")
        }
    }
}

// People fill the names in any way they like; the timetable shows these.
@Composable
private fun NamesDialog(registration: CampRegistration, onDismiss: () -> Unit, onSave: (Map<String, String>) -> Unit) {
    var firstName by remember { mutableStateOf(registration.firstName) }
    var lastName by remember { mutableStateOf(registration.lastName) }
    var partnerName by remember { mutableStateOf(registration.partnerName) }
    val filled = firstName.isNotBlank() && lastName.isNotBlank() && (!registration.isCouple || partnerName.isNotBlank())
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Upravit jméno", fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Field("Jméno", firstName, { firstName = it.take(60) })
                Field("Příjmení", lastName, { lastName = it.take(60) })
                if (registration.isCouple) Field("Partner/ka (jméno a příjmení)", partnerName, { partnerName = it.take(80) })
                Text("Změní se v přihlášce, v rozpisu lekcí i na odkazech pro trenéry. Lekce zůstanou na svém místě.")
            }
        },
        confirmButton = {
            TextButton(
                onClick = { onSave(mapOf("firstName" to firstName, "lastName" to lastName, "partnerName" to partnerName)) },
                enabled = filled,
            ) {
                Text("Uložit", color = P.accent, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Zpět") } },
        containerColor = P.surface,
        titleContentColor = P.ink,
        textContentColor = P.inkMuted,
    )
}

@Composable
private fun AmountDialog(registration: CampRegistration, onDismiss: () -> Unit, onSave: (Int) -> Unit) {
    var text by remember { mutableStateOf(if (registration.isAmountOpen) "" else registration.amount.toString()) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Částka", fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("${registration.name} – na stránce přihlášky se podle ní ukáže QR kód.")
                Field("Kč", text, { text = it.filter(Char::isDigit).take(7) }, keyboard = KeyboardType.Number)
            }
        },
        confirmButton = {
            TextButton(onClick = { text.toIntOrNull()?.let(onSave) }, enabled = text.isNotEmpty()) {
                Text("Uložit", color = P.accent, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Zpět") } },
        containerColor = P.surface,
        titleContentColor = P.ink,
        textContentColor = P.inkMuted,
    )
}

// --- Settings ---

// A number typed on the number keyboard.
@Composable
private fun NumberField(label: String, value: Int, onChange: (Int) -> Unit) {
    Field(
        label,
        if (value == 0) "" else value.toString(),
        { text -> onChange((text.filter(Char::isDigit).take(6).toIntOrNull() ?: 0).coerceAtMost(100_000)) },
        placeholder = "0",
        keyboard = KeyboardType.Number,
    )
}

@Composable
private fun RemoveButton(label: String, onClick: () -> Unit) {
    IconButton(onClick = onClick, modifier = Modifier.size(40.dp)) {
        Icon(Icons.Rounded.Delete, contentDescription = label, tint = P.busy.ink)
    }
}

@Composable
private fun CampEditSheet(initial: Camp, onDismiss: () -> Unit, onDone: (String) -> Unit) {
    val scope = rememberCoroutineScope()
    var camp by remember { mutableStateOf(initial) }
    val next = initial.sortedDays.lastOrNull()?.let { Dates.addDays(1, it.date) } ?: Dates.todayKey()
    var from by remember { mutableStateOf(next) }
    var to by remember { mutableStateOf(next) }
    var rate by remember { mutableStateOf(initial.eurRate?.toString()?.removeSuffix(".0").orEmpty()) }
    var saving by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val isNew = initial.id.isEmpty()

    fun setDay(date: String, change: (CampDay) -> CampDay) {
        camp = camp.copy(days = camp.days.map { if (it.date == date) change(it) else it })
    }

    fun setTrainer(id: String, change: (CampTrainer) -> CampTrainer) {
        camp = camp.copy(trainers = camp.trainers.map { if (it.id == id) change(it) else it })
    }

    fun addDays() {
        val last = maxOf(from, to)
        val pattern = camp.sortedDays.lastOrNull()
        val added = mutableListOf<String>()
        var key = from
        while (key <= last && camp.days.size + added.size < 21) {
            if (camp.days.none { it.date == key }) added += key
            key = Dates.addDays(1, key)
        }
        camp = camp.copy(
            days = camp.days + added.map { CampDay(it, pattern?.lessons ?: 6, pattern?.seminars ?: 2) },
            // Trainers teach the new days too, unless said otherwise.
            trainers = camp.trainers.map { it.copy(days = it.days + added) },
        )
        from = key
        to = key
    }

    BrandSheet(
        title = if (isNew) "Nové soustředění" else "Upravit soustředění",
        subtitle = camp.range,
        onDismiss = onDismiss,
        primaryTitle = "Uložit",
        primaryEnabled = camp.title.isNotBlank() && camp.days.isNotEmpty(),
        working = saving,
        onPrimary = {
            saving = true
            scope.launch {
                runCatching {
                    Api.send<MessageResponse>(
                        if (isNew) "POST" else "PUT",
                        if (isNew) "/api/soustredeni" else "/api/soustredeni/${Api.segment(camp.id)}",
                        camp.payload(),
                    )
                }
                    .onSuccess { onDone(it.message ?: "Uloženo.") }
                    .onFailure { error = it.message }
                saving = false
            }
        },
    ) {
        Card {
            Field("Název", camp.title, { camp = camp.copy(title = it) }, placeholder = "Zimní soustředění")
            ChoicePills(Camp.styles, camp.style) { camp = camp.copy(style = it) }
            Field("Místo (nepovinné)", camp.place, { camp = camp.copy(place = it) }, placeholder = "Taneční sál Koškovi")
            Field("Popis (nepovinné)", camp.description, { camp = camp.copy(description = it) }, singleLine = false, minLines = 3)
        }

        Card {
            CardHead("Informace pro účastníky")
            Field("Příjezd (nepovinné)", camp.arrivalInfo, { camp = camp.copy(arrivalInfo = it) }, placeholder = "v pátek do 14:15")
            Field("Odjezd (nepovinné)", camp.departureInfo, { camp = camp.copy(departureInfo = it) }, placeholder = "v neděli asi v 18:30")
            Field(
                "Důležité upozornění (ukáže se výrazně)",
                camp.notice,
                { camp = camp.copy(notice = it) },
                placeholder = "Vstup do haly jen po přezutí!",
                singleLine = false,
                minLines = 2,
            )
            camp.sections.forEach { section ->
                fun set(value: CampSection) {
                    camp = camp.copy(sections = camp.sections.map { if (it.id == section.id) value else it })
                }
                HorizontalDivider(color = P.line)
                Row(verticalAlignment = Alignment.Bottom) {
                    Column(Modifier.weight(1f)) {
                        Field("Nadpis oddílu", section.title, { set(section.copy(title = it)) }, placeholder = "Co s sebou")
                    }
                    RemoveButton("Odebrat oddíl") { camp = camp.copy(sections = camp.sections.filter { it.id != section.id }) }
                }
                Field("Text", section.text, { set(section.copy(text = it)) }, singleLine = false, minLines = 4)
            }
            if (camp.sections.size < 10) {
                listOf("Co s sebou", "Zdravotní způsobilost", "Podmínky účasti", "Jiný oddíl")
                    .filter { title -> camp.sections.none { it.title == title } }
                    .forEach { title ->
                        SecondaryButton(title, icon = Icons.Rounded.Add) {
                            camp = camp.copy(
                                sections = camp.sections + CampSection("s${System.currentTimeMillis()}", if (title == "Jiný oddíl") "" else title),
                            )
                        }
                    }
            }
            ToggleRow("Ptát se na zdravotní způsobilost", camp.asksHealth, "Vyberou si: v evidenci ČSTS, nebo doložím na místě.") {
                camp = camp.copy(asksHealth = it)
            }
        }

        Card {
            CardHead("Dny a harmonogram")
            DateField("Od", from) {
                from = it
                if (to < it) to = it
            }
            DateField("Do", to) { to = it }
            SecondaryButton("Přidat dny", icon = Icons.Rounded.Add) { addDays() }
            camp.sortedDays.forEach { day ->
                HorizontalDivider(color = P.line)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(Dates.shortDay(day.date), color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                    RemoveButton("Odebrat ${Dates.shortDay(day.date)}") {
                        camp = camp.copy(
                            days = camp.days.filter { it.date != day.date },
                            trainers = camp.trainers.map { it.copy(days = it.days - day.date) },
                        )
                    }
                }
                CountStepper("Semináře", day.seminars, 0..20) { value -> setDay(day.date) { it.copy(seminars = value) } }
                CountStepper("Lekce na trenéra", day.lessons, 0..30) { value -> setDay(day.date) { it.copy(lessons = value) } }
                Field("Poznámka", day.note.orEmpty(), { value -> setDay(day.date) { it.copy(note = value) } }, placeholder = "např. začátek v 10:00")
            }
        }

        Card {
            CardHead("Trenéři")
            camp.trainers.forEach { trainer ->
                Row(verticalAlignment = Alignment.Bottom) {
                    Column(Modifier.weight(1f)) {
                        Field("Jméno", trainer.name, { value -> setTrainer(trainer.id) { it.copy(name = value) } }, placeholder = "jméno")
                    }
                    RemoveButton("Odebrat trenéra") { camp = camp.copy(trainers = camp.trainers.filter { it.id != trainer.id }) }
                }
                NumberField("Lekce (${if (trainer.currency == "EUR") "€" else "Kč"})", trainer.price) { value -> setTrainer(trainer.id) { it.copy(price = value) } }
                ChoicePills(listOf("CZK" to "Kč", "EUR" to "€"), trainer.currency) { value -> setTrainer(trainer.id) { it.copy(currency = value) } }
                if (camp.externalMode == "price") {
                    NumberField("Lekce pro externí (0 = stejně)", trainer.externalPrice ?: 0) { value ->
                        setTrainer(trainer.id) { it.copy(externalPrice = value.takeIf { price -> price > 0 }) }
                    }
                }
                Muted("Učí ve dnech · celkem ${camp.lessons(trainer)} lekcí", 12)
                ChipGrid(camp.sortedDays) { day, modifier ->
                    val on = day.date in trainer.days
                    ChoiceChip(Dates.shortDay(day.date), on, modifier) {
                        setTrainer(trainer.id) { it.copy(days = if (on) it.days - day.date else it.days + day.date) }
                    }
                }
                HorizontalDivider(color = P.line)
            }
            SecondaryButton("Přidat trenéra", icon = Icons.Rounded.Add) {
                camp = camp.copy(
                    trainers = camp.trainers + CampTrainer(
                        "t${System.currentTimeMillis()}",
                        "",
                        camp.trainers.lastOrNull()?.price ?: 0,
                        camp.days.map { it.date },
                    ),
                )
            }
        }

        Card {
            CardHead("Lekce")
            NumberField("Nejvíc lekcí u jednoho trenéra (0 = bez limitu)", camp.maxLessons) { camp = camp.copy(maxLessons = it.coerceAtMost(100)) }
            if (camp.trainers.any { it.currency == "EUR" }) {
                Field("Kurz (Kč za 1 €)", rate, { value ->
                    rate = value.filter { it.isDigit() || it == '.' || it == ',' }.take(7)
                    camp = camp.copy(eurRate = rate.replace(',', '.').toDoubleOrNull())
                }, placeholder = "např. 25", keyboard = KeyboardType.Decimal)
                FieldNote("S kurzem se u lekcí v eurech ukáže i přibližná cena v korunách.")
            }
        }

        Card {
            CardHead("Ubytování")
            NumberField("Počet míst (osob, 0 = bez omezení)", camp.places) { camp = camp.copy(places = it) }
            MenuField("Jde přijet s vlastním ubytováním?", Camp.ownModes, camp.ownAccommodation) { camp = camp.copy(ownAccommodation = it) }
            if (camp.ownAccommodation != "never") {
                val price = camp.ownPricePerDay
                ChoicePills(listOf("agreed" to "Částka dohodou", "fixed" to "Pevná cena"), if (price == null) "agreed" else "fixed") {
                    camp = camp.copy(ownPricePerDay = if (it == "agreed") null else price ?: camp.pricePerDay)
                }
                if (price != null) NumberField("Bez ubytování (Kč)", price) { camp = camp.copy(ownPricePerDay = it) }
                FieldNote("Když místa dojdou, v přihlášce se červeně ukáže možnost vlastního ubytování. Částku dohodou doplníš v přihlášce a QR kód se pak danému člověku objeví.")
            }
        }

        Card {
            CardHead("Jídlo a další v ceně")
            camp.meals.forEachIndexed { index, meal ->
                Row(verticalAlignment = Alignment.Bottom) {
                    Column(Modifier.weight(1f)) {
                        Field("Položka ${index + 1}", meal.name, { value ->
                            camp = camp.copy(meals = camp.meals.map { if (it.id == meal.id) it.copy(name = value) else it })
                        }, placeholder = "např. Večeře")
                    }
                    RemoveButton("Odebrat položku") { camp = camp.copy(meals = camp.meals.filter { it.id != meal.id }) }
                }
                NumberField("Sleva bez ${meal.name.ifEmpty { "položky" }} (Kč za osobu)", meal.discount ?: 0) { value ->
                    camp = camp.copy(meals = camp.meals.map { if (it.id == meal.id) it.copy(discount = value.takeIf { price -> price > 0 }) else it })
                }
            }
            if (camp.meals.size < 12) {
                SecondaryButton("Přidat položku", icon = Icons.Rounded.Add) {
                    camp = camp.copy(meals = camp.meals + CampMeal("m${System.currentTimeMillis()}"))
                }
            }
            FieldNote("Lidé mají všechno zaškrtnuté a můžou odebrat, co nechtějí. Slevu zaplatí méně (za osobu a celé soustředění), bez slevy se cena nemění.")
        }

        Card {
            CardHead("Cena a platba")
            NumberField("Cena (Kč)", camp.pricePerDay) { camp = camp.copy(pricePerDay = it) }
            ChoicePills(listOf("camp" to "Za soustředění", "day" to "Za den"), camp.pricePeriod) { camp = camp.copy(pricePeriod = it) }
            ToggleRow(
                "Jen na celé soustředění",
                camp.wholeOnly,
                "Dny nejdou vybírat. Jinak se cena za celé soustředění poměrně krátí podle dní.",
            ) { camp = camp.copy(wholeOnly = it) }
            ChoicePills(listOf("person" to "Za osobu", "couple" to "Za pár"), camp.pricePer) { camp = camp.copy(pricePer = it) }
            MenuField("Ceny pro externí (bez označení TK Koškovi)", Camp.externalModes, camp.externalMode) { camp = camp.copy(externalMode = it) }
            if (camp.externalMode == "price") {
                NumberField("Externí cena (Kč, 0 = stejně)", camp.externalDay ?: 0) { value ->
                    camp = camp.copy(externalDay = value.takeIf { it > 0 })
                }
                if (camp.ownAccommodation != "never" && camp.ownPricePerDay != null) {
                    NumberField("Externí bez ubytování (Kč, 0 = stejně)", camp.externalOwnDay ?: 0) { value ->
                        camp = camp.copy(externalOwnDay = value.takeIf { it > 0 })
                    }
                }
                FieldNote("Cenu lekce pro externí vyplníš u každého trenéra.")
            } else if (camp.externalMode == "surcharge") {
                NumberField("Přirážka k ceně (Kč)", camp.externalDay ?: 0) { value -> camp = camp.copy(externalDay = value.takeIf { it > 0 }) }
                NumberField("Přirážka za lekci (v měně trenéra)", camp.externalLesson ?: 0) { value ->
                    camp = camp.copy(externalLesson = value.takeIf { it > 0 })
                }
            }
            ToggleRow("Splatnost", camp.payBy != null) { on ->
                camp = camp.copy(payBy = if (on) camp.sortedDays.firstOrNull()?.date ?: Dates.todayKey() else null)
            }
            camp.payBy?.let { day -> DateField("Zaplatit do", day) { camp = camp.copy(payBy = it) } }
            Field("Poznámka k platbě (nepovinné)", camp.payNote, { camp = camp.copy(payNote = it) }, placeholder = "nebo v hotovosti na místě")
            Field("Jiné číslo účtu (nepovinné)", camp.account.orEmpty(), { camp = camp.copy(account = it) }, placeholder = "prázdné = společný účet")
            Field(
                "Variabilní symbol soustředění (nepovinné)",
                camp.vsPrefix,
                { value -> camp = camp.copy(vsPrefix = value.filter(Char::isDigit).take(7)) },
                placeholder = "např. 2601",
                keyboard = KeyboardType.Number,
            )
            FieldNote("Každá přihláška dostane svůj variabilní symbol, který jím začíná (2601 → 2601001, 2601002…). Platby různých soustředění se tak nepletou.")
            FieldNote("QR kód je jen na soustředění. Lekce se doplácejí na místě.")
        }

        Card {
            CardHead("Storno")
            FieldNote("Lidé můžou přihlášku sami zrušit až do dne začátku. Kolik z ceny přitom zaplatí podle toho, kolik dní předem: např. 14 dní = 50 %, 1 den = 100 %. Bez pravidel je zrušení zdarma.")
            camp.cancelFees.forEachIndexed { index, fee ->
                fun set(value: CampCancelFee) {
                    camp = camp.copy(cancelFees = camp.cancelFees.mapIndexed { position, other -> if (position == index) value else other })
                }
                Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Column(Modifier.weight(1f)) { NumberField("Dní předem", fee.daysBefore) { set(fee.copy(daysBefore = it.coerceAtMost(365))) } }
                    Column(Modifier.weight(1f)) { NumberField("Storno (%)", fee.percent) { set(fee.copy(percent = it.coerceAtMost(100))) } }
                    RemoveButton("Odebrat pravidlo") {
                        camp = camp.copy(cancelFees = camp.cancelFees.filterIndexed { position, _ -> position != index })
                    }
                }
            }
            if (camp.cancelFees.size < 10) {
                SecondaryButton("Přidat pravidlo", icon = Icons.Rounded.Add) {
                    camp = camp.copy(cancelFees = camp.cancelFees + if (camp.cancelFees.isEmpty()) CampCancelFee(14, 50) else CampCancelFee(1, 100))
                }
            }
        }

        Card {
            CardHead("Přihlášky")
            MenuField("Kdo soustředění uvidí a může se přihlásit", Camp.audiences, camp.audience) { camp = camp.copy(audience = it) }
            if (camp.audience != "all") {
                ToggleRow(
                    "Později zveřejnit pro všechny",
                    camp.publicFrom != null,
                    "Od zvoleného dne ho sami uvidí všichni, i na webu soustředění.",
                ) { on -> camp = camp.copy(publicFrom = if (on) Dates.addDays(7, Dates.todayKey()) else null) }
                camp.publicFrom?.let { from -> DateField("Pro všechny od", from) { camp = camp.copy(publicFrom = it) } }
            }
            ToggleRow("Uzávěrka", camp.deadline != null) { on ->
                camp = camp.copy(deadline = if (on) camp.sortedDays.firstOrNull()?.date ?: Dates.todayKey() else null)
            }
            camp.deadline?.let { deadline -> DateField("Přihlášky do", deadline) { camp = camp.copy(deadline = it) } }
            if (!camp.isOpen) {
                ToggleRow(
                    "Ukázat v plánovaných akcích",
                    camp.isPlanned,
                    "Vybraní lidé ho uvidí v Info už předem, ještě než spustíš přihlášky.",
                ) { camp = camp.copy(isPlanned = it) }
            }
            ToggleRow(
                "Spustit přihlášky",
                camp.isOpen,
                "Soustředění se vybraným lidem ukáže v Info a otevře se jim přihláška. Po uzávěrce a po skončení zmizí samo.",
            ) { camp = camp.copy(isOpen = it) }
        }

        error?.let { ErrorBanner(it) }
        if (!isNew) DangerButton("Smazat soustředění", icon = Icons.Rounded.Delete) { deleting = true }
    }

    if (deleting) {
        ConfirmDialog(
            title = "Smazat soustředění?",
            confirm = "Smazat",
            text = "Smažou se i všechny přihlášky. Nejde to vrátit.",
            onDismiss = { deleting = false },
        ) {
            scope.launch {
                runCatching { Api.send<MessageResponse>("DELETE", "/api/soustredeni/${Api.segment(camp.id)}") }
                    .onSuccess { onDone(it.message ?: "Smazáno.") }
                    .onFailure { error = it.message }
            }
        }
    }
}
