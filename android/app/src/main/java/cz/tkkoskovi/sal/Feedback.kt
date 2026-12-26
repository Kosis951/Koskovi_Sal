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
// accounts gets it on their phone and in Správa → Problémy a nápady.
@Composable
fun FeedbackSheet(isSignedIn: Boolean, onDismiss: () -> Unit, onSent: (String) -> Unit) {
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
                    Api.send<MessageResponse>(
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
                    .onSuccess { onSent(it.message ?: "Odesláno, díky.") }
                    .onFailure { error = it.message }
                working = false
            }
        },
    ) {
        Card {
            Muted("Něco nefunguje, jak má, nebo ti v aplikaci něco chybí? Napiš nám to.")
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
)

@Serializable
data class FeedbackResponse(val feedback: List<FeedbackItem> = emptyList())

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

    LaunchedEffect(Unit) { load() }

    ScreenScaffold(header = { SubHeader("Problémy a nápady", "Správa", onBack) }, onRefresh = { load() }) {
        item {
            ChoicePills(listOf("new" to "Nové", "all" to "Všechny"), if (showAll) "all" else "new") {
                showAll = it == "all"
            }
        }
        item { ListState(loading, error, shown.isEmpty(), if (showAll) "Zatím nikdo nic neposlal." else "Nic nového.") }
        shown.forEach { item ->
            item(key = item.id) {
                Card {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Badge(if (item.kind == "problem") "Problém" else "Nápad", if (item.kind == "problem") P.busy else P.training)
                        if (item.status == "done") Badge("Vyřízeno", P.free)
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
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        SecondaryButton(if (item.status == "done") "Vrátit mezi nové" else "Vyřízeno", Modifier.weight(1f)) {
                            scope.launch {
                                runCatching {
                                    Api.send<MessageResponse>(
                                        "PATCH",
                                        "/api/feedback/${Api.segment(item.id)}",
                                        mapOf("status" to if (item.status == "done") "new" else "done"),
                                    )
                                }.onFailure { error = it.message }
                                load()
                            }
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
            text = "Zpráva zmizí natrvalo. Když je jen vyřízená, stačí Vyřízeno.",
            onDismiss = { deleting = null },
        ) {
            scope.launch {
                runCatching { Api.send<MessageResponse>("DELETE", "/api/feedback/${Api.segment(item.id)}") }
                    .onFailure { error = it.message }
                load()
            }
        }
    }
}
