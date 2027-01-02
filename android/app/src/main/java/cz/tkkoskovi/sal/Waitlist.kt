package cz.tkkoskovi.sal

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.HourglassTop
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable

@Serializable
data class WaitlistOffer(val date: String, val start: String, val end: String = "", val until: String = "")

@Serializable
data class WaitlistMine(val name: String = "", val position: Int = 1, val offer: WaitlistOffer? = null)

// held: the times offered to somebody else ("date|start").
@Serializable
data class ScheduleWaitlist(val count: Int = 0, val held: List<String> = emptyList(), val mine: WaitlistMine? = null)

// Waiting for a free time of the visiting trainer: joining, one's place, and
// the time offered to take.
@Composable
fun WaitlistCard(
    schedule: Int,
    waitlist: ScheduleWaitlist,
    // Whom the account can sign up with one tap.
    names: List<String>,
    isSignedIn: Boolean,
    onSignIn: () -> Unit,
    onTake: (WaitlistOffer) -> Unit,
    onDone: (Result<String>) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var name by remember(schedule, names.firstOrNull()) { mutableStateOf(names.firstOrNull().orEmpty()) }
    // Writing another name than those offered.
    var isOther by remember { mutableStateOf(false) }
    var working by remember { mutableStateOf(false) }
    val mine = waitlist.mine
    val offer = mine?.offer

    fun change(method: String) {
        working = true
        scope.launch {
            val result = runCatching {
                Api.send<MessageResponse>(method, "/api/rozpis/nahradnici", mapOf("id" to schedule, "name" to name.trim())).message ?: "Hotovo."
            }
            working = false
            onDone(result)
        }
    }

    Card(if (offer != null) Modifier.border(2.dp, P.accent, RoundedCornerShape(18.dp)) else Modifier, padding = 14) {
        Row {
            Icon(Icons.Rounded.HourglassTop, contentDescription = null, tint = P.accent, modifier = Modifier.size(24.dp))
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    when {
                        mine == null -> "Náhradníci"
                        offer == null -> "Jsi mezi náhradníky, v pořadí ${mine.position}."
                        else -> "Uvolnila se ti lekce"
                    },
                    color = P.ink,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                )
                Muted(
                    when {
                        mine == null -> "Když se někdo odepíše, nabídneme jeho čas prvnímu v pořadí. Na potvrzení má 2 hodiny." +
                            if (waitlist.count > 0) " Teď čeká: ${waitlist.count}." else ""
                        offer == null -> "Čekáš jako ${mine.name}. Když se uvolní čas, pošleme ti upozornění a budeš mít 2 hodiny na potvrzení."
                        else -> "${Dates.shortDay(offer.date)} ${offer.start}–${offer.end}. Držíme ti ji do ${Dates.dateTime(offer.until)}, pak ji nabídneme dalšímu."
                    },
                    13,
                )
            }
        }
        if (mine != null) {
            if (offer != null) PrimaryButton("Vzít si lekci", enabled = !working) { onTake(offer) }
            SecondaryButton(if (offer == null) "Už nechci čekat" else "Nechci ji", Modifier.fillMaxWidth(), enabled = !working) { change("DELETE") }
        } else if (!isSignedIn) {
            SecondaryButton("Přihlásit se a čekat", Modifier.fillMaxWidth(), onClick = onSignIn)
        } else {
            if (names.size > 1) {
                MenuField("Koho zapsat", names.map { it to it } + ("" to "Jiné jméno"), if (isOther) "" else name) {
                    isOther = it.isEmpty()
                    name = it
                }
            }
            if (names.size < 2 || isOther) {
                Field("Jméno v rozpisu", name, { name = it }, placeholder = "Jan Novák / Eva Dvořáková")
            }
            PrimaryButton("Přidat mezi náhradníky", enabled = name.isNotBlank(), working = working) { change("POST") }
        }
    }
}
