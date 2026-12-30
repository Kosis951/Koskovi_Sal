package cz.tkkoskovi.sal

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material3.Icon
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
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable

// The "?" in Účet: report a problem or send an idea. Whoever manages the
// accounts gets it on their phone and in Správa → Problémy a nápady; signed-in
// people then have a chat about it (its id goes to `onSent`).
@Composable
fun FeedbackSheet(isSignedIn: Boolean, onDismiss: () -> Unit, onSent: (String, String?) -> Unit) {
    val scope = rememberCoroutineScope()
    var kind by remember { mutableStateOf("problem") }
    var message by remember { mutableStateOf("") }
    var contact by remember { mutableStateOf("") }
    var working by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    BrandSheet(
        title = "Problém nebo nápad",
        subtitle = "Přečteme každou zprávu",
        onDismiss = onDismiss,
        primaryTitle = "Odeslat",
        primaryEnabled = message.trim().length >= 3,
        working = working,
        onPrimary = {
            working = true
            scope.launch {
                runCatching {
                    Api.send<FeedbackSent>(
                        "POST",
                        "/api/feedback",
                        mapOf(
                            "contact" to if (isSignedIn) "" else contact.trim(),
                            "kind" to kind,
                            "message" to message,
                            "platform" to "android ${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})",
                        ),
                    )
                }
                    .onSuccess { onSent(it.message ?: "Odesláno, díky.", it.id) }
                    .onFailure { error = it.message }
                working = false
            }
        },
    ) {
        Card {
            Muted(
                "Něco nefunguje, jak má, nebo ti v aplikaci něco chybí? Napiš nám to. " +
                    if (isSignedIn) "Odpovíme ti v chatu, najdeš ho v Účtu." else "Když se přihlásíš, odpovíme ti přímo v aplikaci.",
            )
            ChoicePills(listOf("problem" to "Problém", "idea" to "Nápad na zlepšení"), kind) { kind = it }
            Field(
                if (kind == "problem") "Co se stalo?" else "Co bys chtěl/a přidat nebo změnit?",
                message,
                { message = it.take(2000) },
                placeholder = if (kind == "problem") "Např. Po klepnutí na Objednat se nic nestane…" else "Např. Bylo by fajn vidět v kalendáři i…",
                singleLine = false,
                minLines = 5,
            )
            if (kind == "problem") FieldNote("Pomůže, když napíšeš, kde v aplikaci to bylo a co jsi zrovna dělal/a.")
            if (!isSignedIn) {
                Field(
                    "Kontakt (nepovinné)",
                    contact,
                    { contact = it.take(120) },
                    placeholder = "E-mail nebo telefon, ať ti můžeme odpovědět",
                    keyboard = KeyboardType.Email,
                )
            }
        }
        error?.let { ErrorBanner(it) }
    }
}

@Serializable
data class FeedbackSent(val message: String? = null, val id: String? = null)

// --- Správa ---

@Serializable
data class FeedbackItem(
    val id: String,
    val kind: String = "",
    val message: String = "",
    val status: String = "",
    val createdAt: String = "",
    val authorName: String? = null,
    val username: String? = null,
    val contact: String? = null,
    val platform: String? = null,
    // "high", "normal" or "low"; an older web leaves these out.
    val priority: String? = null,
    val messageCount: Int = 0,
    val unread: Boolean = false,
    val awaitsReply: Boolean = false,
)

@Serializable
data class FeedbackResponse(val feedback: List<FeedbackItem> = emptyList())

private val ticketPriorities = listOf("high" to "Vysoká", "normal" to "Běžná", "low" to "Nízká")

// Each one is a ticket: the urgent ones first, with a chat with its sender.
@Composable
fun AdminFeedback(onBack: () -> Unit) {
    val scope = rememberCoroutineScope()
    var items by remember { mutableStateOf<List<FeedbackItem>>(emptyList()) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var showAll by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf<FeedbackItem?>(null) }
    val shown = items.filter { showAll || it.status == "new" }

    suspend fun load() {
        loading = true
        runCatching { Api.get<FeedbackResponse>("/api/feedback").feedback }
            .onSuccess {
                items = it
                error = null
            }
            .onFailure { error = it.message }
        loading = false
    }

    // Again when a chat closes: it marks the ticket read and moves it up.
    LaunchedEffect(AppNavigation.ticket) { if (AppNavigation.ticket == null) load() }

    fun change(item: FeedbackItem, patch: Map<String, String>) {
        scope.launch {
            val failure = runCatching {
                Api.send<MessageResponse>("PATCH", "/api/feedback/${Api.segment(item.id)}", patch)
            }.exceptionOrNull()
            load()
            failure?.let { error = it.message }
            Tickets.load()
        }
    }

    ScreenScaffold(header = { SubHeader("Problémy a nápady", "Správa", onBack) }, onRefresh = { load() }) {
        item {
            ChoicePills(listOf("new" to "Otevřené", "all" to "Všechny"), if (showAll) "all" else "new") {
                showAll = it == "all"
            }
        }
        item { ListState(loading, error, shown.isEmpty(), if (showAll) "Zatím nikdo nic neposlal." else "Nic otevřeného.") }
        shown.forEach { item ->
            item(key = item.id) {
                Card {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Badge(if (item.kind == "problem") "Problém" else "Nápad", if (item.kind == "problem") P.busy else P.training)
                        if (item.status == "done") Badge("Vyřízeno", P.free)
                        if (item.unread) {
                            Badge("Nepřečtené", P.event)
                        } else if (item.awaitsReply && item.username != null) {
                            Badge("Čeká na odpověď", P.cleanup)
                        }
                    }
                    Text(item.message, color = P.ink, fontSize = 15.sp, lineHeight = 21.sp)
                    Muted(
                        listOfNotNull(
                            item.authorName ?: "Bez přihlášení",
                            item.contact,
                            item.platform?.replace("ios", "iPhone")?.replace("android", "Android"),
                            Dates.dateTime(item.createdAt),
                        ).filter { it.isNotBlank() }.joinToString(" · "),
                        13,
                    )
                    item.priority?.let { priority ->
                        Muted("Priorita", 13)
                        ChoicePills(ticketPriorities, priority) { if (it != priority) change(item, mapOf("priority" to it)) }
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        if (item.priority != null) {
                            val title = when {
                                item.username == null -> "Otevřít"
                                item.messageCount > 0 -> "Chat (${item.messageCount})"
                                else -> "Odepsat"
                            }
                            SecondaryButton(title, Modifier.weight(1f)) { AppNavigation.ticket = item.id }
                            Spacer(Modifier.size(10.dp))
                        }
                        SecondaryButton(if (item.status == "done") "Znovu otevřít" else "Vyřízeno", Modifier.weight(1f)) {
                            change(item, mapOf("status" to if (item.status == "done") "new" else "done"))
                        }
                        Spacer(Modifier.size(10.dp))
                        Box(
                            Modifier.size(44.dp).clip(CircleShape).clickable { deleting = item },
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(Icons.Rounded.Delete, contentDescription = "Smazat", tint = P.busy.ink, modifier = Modifier.padding(2.dp))
                        }
                    }
                }
            }
        }
    }

    deleting?.let { item ->
        ConfirmDialog(
            title = "Smazat zprávu?",
            confirm = "Smazat",
            text = "Zmizí natrvalo i s chatem, také odesílateli. Když je jen vyřízená, stačí Vyřízeno.",
            onDismiss = { deleting = null },
        ) {
            scope.launch {
                runCatching { Api.send<MessageResponse>("DELETE", "/api/feedback/${Api.segment(item.id)}") }
                    .onFailure { error = it.message }
                load()
                Tickets.load()
            }
        }
    }
}
