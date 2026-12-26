package cz.tkkoskovi.sal

import android.content.Context
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.MenuBook
import androidx.compose.material.icons.rounded.TouchApp
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay

// The guide to the app's features (Účet → Návod a novinky), opened once by
// itself after an update to a new version. The text is in HelpContent.kt,
// the same as on iOS.

enum class HelpAudience { All, Dancer, Trainer, Admin }

data class HelpTopic(
    val id: String,
    val icon: ImageVector,
    val audience: HelpAudience,
    val isNew: Boolean,
    val title: String,
    // Where in the app it is.
    val place: String,
    val text: String,
    // Opens the screen (AppNavigation.open); null: nothing to open.
    val path: String?,
)

@Composable
fun HelpSheet(session: SessionModel, onDismiss: () -> Unit) {
    var open by remember { mutableStateOf(setOf<String>()) }
    val topics = HelpContent.all.filter {
        when (it.audience) {
            HelpAudience.All, HelpAudience.Dancer -> true
            HelpAudience.Trainer -> session.permissions.lessons == "trainer"
            HelpAudience.Admin -> session.canAdminister
        }
    }

    BrandSheet(title = "Návod a novinky", subtitle = "TK Koškovi ${HelpContent.VERSION}", onDismiss = onDismiss, tall = true) {
        Card {
            CardTitle("Co je nového ve verzi ${HelpContent.VERSION}", Icons.Rounded.AutoAwesome)
            HelpContent.news.forEach { line ->
                Row {
                    Text("•", color = P.accent, fontSize = 15.sp)
                    Spacer(Modifier.width(8.dp))
                    Muted(line, 15)
                }
            }
        }

        SectionTitle("Jak co funguje", Icons.Rounded.MenuBook)

        topics.forEach { topic ->
            val isOpen = topic.id in open
            Card(padding = 14) {
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clickable { open = if (isOpen) open - topic.id else open + topic.id },
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(Modifier.width(34.dp)) {
                        Icon(topic.icon, contentDescription = null, tint = P.accent, modifier = Modifier.size(24.dp))
                    }
                    Spacer(Modifier.width(8.dp))
                    Column(Modifier.weight(1f)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(topic.title, color = P.ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f, fill = false))
                            if (topic.isNew) Badge("Novinka", P.free)
                        }
                        Muted(topic.place, 13)
                    }
                    Icon(
                        if (isOpen) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                        contentDescription = if (isOpen) "Sbalit" else "Rozbalit",
                        tint = P.inkSoft,
                    )
                }
                AnimatedVisibility(isOpen) {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Muted(topic.text, 15)
                        topic.path?.let { path ->
                            SecondaryButton("Ukázat v aplikaci") {
                                onDismiss()
                                AppNavigation.open(path)
                            }
                        }
                    }
                }
            }
        }

        SecondaryButton("Pustit průvodce aplikací", icon = Icons.Rounded.TouchApp) {
            onDismiss()
            Tour.start()
        }
    }
}

// Shows the guide once after an update to a new version (for people who
// already use the app; new accounts get the tour after registration).
@Composable
fun HelpOnUpdate(session: SessionModel) {
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences("help", Context.MODE_PRIVATE) }
    var shown by remember { mutableStateOf(false) }

    LaunchedEffect(session.isSignedIn) {
        if (!session.isSignedIn || prefs.getString("seenVersion", null) == HelpContent.VERSION) return@LaunchedEffect
        delay(1500)
        if (!Tour.isActive) shown = true
    }

    if (shown) {
        HelpSheet(session) {
            shown = false
            prefs.edit().putString("seenVersion", HelpContent.VERSION).apply()
        }
    }
}
