package cz.tkkoskovi.sal

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import kotlinx.serialization.Serializable

@Serializable
data class MailLogEntry(
    val id: Long,
    val createdAt: String = "",
    val recipient: String = "",
    val subject: String = "",
    val sent: Boolean = false,
    val reason: String? = null,
)

@Serializable
data class MailLogResponse(val mails: List<MailLogEntry> = emptyList())

// Správa → Maily: what the web sent to whom, and what it did not and why.
@Composable
fun AdminMails(onBack: () -> Unit) {
    var mails by remember { mutableStateOf<List<MailLogEntry>>(emptyList()) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var onlyFailed by remember { mutableStateOf(false) }
    val shown = mails.filter { !onlyFailed || !it.sent }

    suspend fun load() {
        loading = true
        runCatching { Api.get<MailLogResponse>("/api/maily").mails }
            .onSuccess {
                mails = it
                error = null
            }
            .onFailure { error = it.message }
        loading = false
    }

    LaunchedEffect(Unit) { load() }

    ScreenScaffold(header = { SubHeader("Maily", "Správa", onBack) }, onRefresh = { load() }) {
        item {
            ChoicePills(listOf("all" to "Všechny", "failed" to "Neodeslané"), if (onlyFailed) "failed" else "all") {
                onlyFailed = it == "failed"
            }
        }
        item {
            ListState(loading, error, shown.isEmpty(), if (onlyFailed) "Všechno se odeslalo." else "Za poslední měsíc zatím žádný mail.")
        }
        shown.forEach { mail ->
            item(key = mail.id) {
                Card(padding = 12) {
                    Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Alignment.CenterVertically) {
                        Badge(if (mail.sent) "Odesláno" else "Neodesláno", if (mail.sent) P.free else P.busy)
                        Text(Dates.dateTime(mail.createdAt), color = P.inkSoft, fontSize = 12.sp)
                    }
                    Text(mail.recipient, color = P.ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                    Muted(mail.subject, 13)
                    mail.reason?.let { Text(it, color = P.busy.ink, fontSize = 13.sp, lineHeight = 18.sp) }
                }
            }
        }
        item {
            FieldNote("Odesláno znamená, že mail převzala služba Resend. Když ho člověk nemá, ať se podívá do spamu. Záznamy se po měsíci mažou.")
        }
    }
}
