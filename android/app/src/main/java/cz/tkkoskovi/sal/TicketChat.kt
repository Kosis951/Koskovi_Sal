package cz.tkkoskovi.sal

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.BugReport
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Lightbulb
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable

// The problems and ideas people sent (Feedback.kt) are tickets: each has a
// chat between its sender and whoever manages the accounts.

@Serializable
data class MyTicket(
    val id: String,
    val kind: String = "",
    val message: String = "",
    val status: String = "",
    val unread: Boolean = false,
)

@Serializable
data class MyTicketsResponse(val feedback: List<MyTicket> = emptyList(), val unread: Int = 0, val staffUnread: Int = 0)

// The account's own tickets and the numbers on the tabs.
object Tickets {
    var mine by mutableStateOf<List<MyTicket>>(emptyList())
        private set
    var unread by mutableIntStateOf(0)
        private set

    // For the managers: tickets nobody of them has read yet.
    var staffUnread by mutableIntStateOf(0)
        private set

    // Offline keeps what is there; `fresh` forgets it first (another account).
    suspend fun load(fresh: Boolean = false) {
        if (fresh) show(MyTicketsResponse())
        runCatching { Api.get<MyTicketsResponse>("/api/feedback/mine") }.onSuccess { show(it) }
    }

    private fun show(response: MyTicketsResponse) {
        mine = response.feedback
        unread = response.unread
        staffUnread = response.staffUnread
    }
}

// Účet → Moje hlášení, once there is something.
@Composable
fun MyTicketsCard() {
    Card(padding = 8) {
        Column {
            Box(Modifier.padding(start = 8.dp, top = 8.dp, bottom = 4.dp)) { CardTitle("Moje hlášení") }
            Tickets.mine.forEachIndexed { index, ticket ->
                if (index > 0) HorizontalDivider(color = P.line, modifier = Modifier.padding(start = 44.dp))
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .clickable { AppNavigation.ticket = ticket.id }
                        .padding(horizontal = 8.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(
                        if (ticket.kind == "problem") Icons.Rounded.BugReport else Icons.Rounded.Lightbulb,
                        contentDescription = null,
                        tint = P.accent,
                        modifier = Modifier.size(22.dp),
                    )
                    Spacer(Modifier.width(14.dp))
                    Column(Modifier.weight(1f)) {
                        Text(
                            ticket.message,
                            color = P.ink,
                            fontSize = 16.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            if (ticket.unread) "Nová odpověď" else if (ticket.status == "done") "Vyřízeno" else "Řeší se",
                            color = if (ticket.unread) P.accent else P.inkMuted,
                            fontSize = 12.sp,
                            fontWeight = if (ticket.unread) FontWeight.Bold else FontWeight.Normal,
                        )
                    }
                    if (ticket.unread) {
                        Spacer(Modifier.width(8.dp))
                        Box(Modifier.size(9.dp).clip(CircleShape).background(P.now))
                    }
                    Icon(Icons.Rounded.ChevronRight, contentDescription = null, tint = P.inkSoft)
                }
            }
        }
    }
}

@Serializable
data class TicketMessage(
    val id: String,
    val message: String = "",
    val createdAt: String = "",
    val authorName: String = "",
    val mine: Boolean = false,
)

@Serializable
data class TicketDetail(
    val kind: String = "",
    val message: String = "",
    val status: String = "",
    val createdAt: String = "",
    val authorName: String? = null,
    val mine: Boolean = false,
)

@Serializable
data class TicketChatResponse(
    val feedback: TicketDetail,
    val canReply: Boolean = false,
    val messages: List<TicketMessage> = emptyList(),
)

// The chat itself over the whole app, for the sender and the managers.
@Composable
fun TicketChat(id: String, onClose: () -> Unit) {
    val scope = rememberCoroutineScope()
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val list = rememberLazyListState()
    var chat by remember { mutableStateOf<TicketChatResponse?>(null) }
    var text by remember { mutableStateOf("") }
    var sending by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val path = "/api/feedback/${Api.segment(id)}"

    suspend fun load() {
        runCatching { Api.get<TicketChatResponse>(path) }
            .onSuccess {
                chat = it
                error = null
            }
            .onFailure { error = it.message }
    }

    fun send() {
        val message = text.trim()
        if (message.isEmpty() || sending) return
        sending = true
        scope.launch {
            val failure = runCatching { Api.send<MessageResponse>("POST", "$path/zpravy", mapOf("message" to message)) }.exceptionOrNull()
            if (failure == null) {
                text = ""
                load()
            } else {
                error = failure.message
            }
            sending = false
        }
    }

    BackHandler(onBack = onClose)

    // New messages come by themselves while the chat is on the screen.
    LaunchedEffect(lifecycle) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            while (true) {
                load()
                delay(10_000)
            }
        }
    }

    // To the end: at the start and with every new message.
    LaunchedEffect(chat?.messages?.size) {
        chat?.let { list.scrollToItem(it.messages.size + 1) }
    }

    val ticket = chat?.feedback
    Column(
        Modifier
            .fillMaxSize()
            .background(P.page)
            // Nothing under the chat can be tapped.
            .pointerInput(Unit) { detectTapGestures {} }
            .imePadding(),
    ) {
        SubHeader(
            when {
                ticket == null -> "Chat"
                ticket.mine -> "Chat se správcem"
                else -> ticket.authorName ?: "Bez přihlášení"
            },
            ticket?.let { (if (it.kind == "problem") "Nahlášený problém" else "Nápad na zlepšení") + if (it.status == "done") " · Vyřízeno" else "" },
            onClose,
        )
        LazyColumn(
            Modifier.weight(1f).fillMaxWidth(),
            state = list,
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            val current = chat
            if (current == null) {
                if (error == null) {
                    item {
                        Box(Modifier.fillMaxWidth().padding(vertical = 30.dp), contentAlignment = Alignment.Center) {
                            CircularProgressIndicator(color = P.accent)
                        }
                    }
                }
            } else {
                item(key = "first") {
                    TicketBubble(current.feedback.authorName ?: "Bez přihlášení", current.feedback.createdAt, current.feedback.message, current.feedback.mine)
                }
                items(current.messages, key = { it.id }) { TicketBubble(it.authorName, it.createdAt, it.message, it.mine) }
                val note = when {
                    !current.canReply -> "Tohle přišlo bez přihlášení, odpovědět v aplikaci nejde."
                    current.feedback.mine && current.feedback.status == "done" -> "Je to vyřízené. Když napíšeš, znovu se to otevře."
                    current.feedback.mine && current.messages.isEmpty() -> "Odpověď správce najdeš tady."
                    else -> null
                }
                if (note != null) {
                    item(key = "note") {
                        Text(note, color = P.inkMuted, fontSize = 13.sp, lineHeight = 18.sp, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
                    }
                }
            }
            error?.let { item(key = "error") { ErrorBanner(it) } }
        }
        if (chat?.canReply == true) {
            HorizontalDivider(color = P.line)
            Row(
                Modifier.fillMaxWidth().background(P.surface).navigationBarsPadding().padding(horizontal = 16.dp, vertical = 10.dp),
                verticalAlignment = Alignment.Bottom,
            ) {
                val shape = RoundedCornerShape(20.dp)
                BasicTextField(
                    value = text,
                    onValueChange = { text = it.take(2000) },
                    maxLines = 5,
                    textStyle = TextStyle(color = P.ink, fontSize = 16.sp, lineHeight = 22.sp),
                    cursorBrush = SolidColor(P.accent),
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                    modifier = Modifier
                        .weight(1f)
                        .clip(shape)
                        .background(P.subtle)
                        .border(1.dp, P.line, shape)
                        .padding(horizontal = 14.dp, vertical = 11.dp)
                        .semantics { contentDescription = "Zpráva" },
                    decorationBox = { inner ->
                        Box {
                            if (text.isEmpty()) Text("Napiš zprávu…", color = P.inkSoft, fontSize = 16.sp, lineHeight = 22.sp)
                            inner()
                        }
                    },
                )
                Spacer(Modifier.width(10.dp))
                val enabled = text.isNotBlank() && !sending
                Box(
                    Modifier
                        .size(44.dp)
                        .clip(CircleShape)
                        .background(P.accent.copy(alpha = if (enabled) 1f else 0.5f))
                        .clickable(enabled = enabled) { send() },
                    contentAlignment = Alignment.Center,
                ) {
                    if (sending) {
                        CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
                    } else {
                        Icon(Icons.AutoMirrored.Rounded.Send, contentDescription = "Odeslat", tint = Color.White, modifier = Modifier.size(20.dp))
                    }
                }
            }
        }
    }
}

@Composable
private fun TicketBubble(author: String, createdAt: String, text: String, mine: Boolean) {
    val shape = RoundedCornerShape(18.dp)
    Column(Modifier.fillMaxWidth(), horizontalAlignment = if (mine) Alignment.End else Alignment.Start) {
        Text("${if (mine) "Ty" else author} · ${Dates.dateTime(createdAt)}", color = P.inkSoft, fontSize = 12.sp)
        Spacer(Modifier.height(4.dp))
        SelectionContainer {
            Text(
                text,
                color = if (mine) Color.White else P.ink,
                fontSize = 16.sp,
                lineHeight = 22.sp,
                modifier = Modifier
                    .widthIn(max = 300.dp)
                    .clip(shape)
                    .background(if (mine) P.accent else P.surface)
                    .border(1.dp, if (mine) Color.Transparent else P.line, shape)
                    .padding(horizontal = 14.dp, vertical = 9.dp),
            )
        }
    }
}
