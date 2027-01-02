package cz.tkkoskovi.sal

import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.runtime.DisposableEffect
import androidx.compose.foundation.lazy.rememberLazyListState
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.material3.HorizontalDivider
import androidx.compose.ui.Alignment
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AccountCircle
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.Campaign
import androidx.compose.material.icons.rounded.EmojiPeople
import androidx.compose.material.icons.rounded.EventNote
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import kotlinx.coroutines.coroutineScope
import androidx.compose.ui.platform.LocalContext
import androidx.glance.appwidget.updateAll
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import kotlinx.coroutines.launch
import java.text.Normalizer

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Api.init(applicationContext)
        Appearance.init(applicationContext)
        Camps.init(applicationContext)
        TrainerAccess.init(applicationContext)
        TrainerTimer.init(applicationContext)
        Demo.start(intent)
        Push.init(applicationContext)
        Push.registerIfAllowed()
        // White icons in the status bar: there is always the dark header under it.
        enableEdgeToEdge(statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT))
        // Not again after the phone is turned.
        if (savedInstanceState == null) openFrom(intent)
        setContent {
            KoskoviTheme { App() }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        openFrom(intent)
    }

    // A tapped notification says which screen it is about.
    private fun openFrom(intent: Intent?) {
        intent?.getStringExtra("url")?.takeIf { it.startsWith("/") }?.let { AppNavigation.open(it) }
        // The link of a couple without an account (tkkoskovi://par/<camp>/<token>):
        // the camp's timetable with their lessons, until the camp is over.
        intent?.data?.takeIf { it.host == "par" && it.pathSegments.size == 2 }?.pathSegments?.let { (camp, token) ->
            Camps.remember(token)
            TrainerAccess.showOnly(false)
            AppNavigation.open("/soustredeni/$camp/rozpis")
        }
        // A trainer's link from the web (tkkoskovi://trener/<token>).
        intent?.dataString?.let { TrainerAccess.tokenIn(it) }?.let { TrainerAccess.arriving = it }
    }
}

// Who is signed in, as the web's /api/auth/session says.
class SessionModel {
    var info by mutableStateOf<SessionInfo?>(null)
        private set

    val isSignedIn get() = info?.authenticated == true
    val role get() = Role.of(info?.role)
    val permissions get() = info?.permissions ?: Permissions.preset(role)
    val hasTrainerRequest get() = info?.trainerRequest == "pending"

    // What the account may do (permissions.ts on the web; the server checks it).
    val canManageHall get() = isSignedIn && permissions.hall == "all"
    val canAddHallEvents get() = isSignedIn && permissions.hall != "view"
    val seesLessons get() = !isSignedIn || permissions.lessons != "none"
    // Those here only for a camp see the camps instead of Info.
    val seesNews get() = !isSignedIn || permissions.news != "none"
    val canEditSchedule get() = isSignedIn && permissions.schedule == "edit"
    val canEditNews get() = isSignedIn && permissions.news == "edit"
    val canManageCamps get() = isSignedIn && permissions.camps == "manage"
    val canManageUsers get() = isSignedIn && permissions.users == "manage"
    val canSeeStats get() = isSignedIn && permissions.stats == "view"
    val canAdminister get() = canManageHall || canEditSchedule || canManageCamps || canManageUsers || canSeeStats
    val username get() = info?.username
    val displayName get() = info?.displayName ?: info?.username.orEmpty()
    val scheduleName get() = info?.scheduleName?.trim()?.takeIf { it.isNotEmpty() }

    suspend fun refresh() {
        runCatching { Api.get<SessionInfo>("/api/auth/session") }.onSuccess { info = it }
    }

    suspend fun signIn(username: String, password: String) {
        Api.send<MessageResponse>("POST", "/api/auth/login", mapOf("password" to password, "username" to username))
        refresh()
    }

    suspend fun signOut() {
        runCatching { Api.send<MessageResponse>("POST", "/api/auth/logout") }
        // The cookie goes away even when the server could not be reached.
        Api.clearCookies()
        info = SessionInfo(authenticated = false)
    }

    // Trainers may change only what they added themselves; trainings are
    // changed by hall managers only.
    fun canEdit(booking: Booking): Boolean {
        if (!canAddHallEvents) return false
        if (canManageHall) return true
        val createdBy = booking.createdBy ?: return false
        val username = username ?: return false
        return !booking.isTraining && fold(createdBy) == fold(username)
    }

    private fun fold(value: String) =
        Normalizer.normalize(value, Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "").lowercase()
}

private enum class Tab(val title: String, val icon: ImageVector) {
    Calendar("Kalendář", Icons.Rounded.CalendarMonth),
    Lessons("Lekce", Icons.Rounded.EmojiPeople),
    Info("Info", Icons.Rounded.Campaign),
    Admin("Správa", Icons.Rounded.Tune),
    Account("Účet", Icons.Rounded.AccountCircle),
}

@Composable
fun App() {
    val session = remember { SessionModel() }
    val hall = remember { HallModel() }
    val schedule = remember { ScheduleModel() }
    val context = LocalContext.current
    val info = remember { InfoModel(context.applicationContext) }
    val scope = rememberCoroutineScope()
    var tab by rememberSaveable { mutableStateOf(Tab.Calendar) }

    LaunchedEffect(Unit) {
        session.refresh()
    }

    // The phone's notifications follow the signed-in account (own lessons).
    LaunchedEffect(session.username) {
        Push.accountChanged()
        // Announcements and camps for members only.
        info.load()
        Camps.load()
        PersonalCalendar.load(session.isSignedIn)
        Tickets.load(fresh = true)
    }

    // A trainer's link: over the app for those signed in, for the others there
    // is only their lessons then.
    LaunchedEffect(TrainerAccess.arriving) {
        val token = TrainerAccess.arriving ?: return@LaunchedEffect
        TrainerAccess.remember(token)
        if (!session.isSignedIn) session.refresh()
        TrainerAccess.showOnly(!session.isSignedIn)
        if (session.isSignedIn) TrainerAccess.opened = token
        AppNavigation.signingIn = false
        // This effect ends with the token.
        scope.launch { Camps.load() }
        TrainerAccess.arriving = null
    }

    // The guide shows made-up data, then the real ones again.
    var toured by remember { mutableStateOf(false) }
    LaunchedEffect(Tour.isActive) {
        if (Tour.isActive) toured = true
        if (toured) {
            launch { hall.load() }
            launch { schedule.load() }
            launch { info.load() }
            if (!Tour.isActive) runCatching { HallWidget().updateAll(context) }
        }
    }

    // A notification or a link inside the app opens its screen.
    LaunchedEffect(AppNavigation.pending) {
        val path = AppNavigation.pending ?: return@LaunchedEffect
        if (!path.startsWith("/soustredeni/trener/")) TrainerAccess.opened = null
        if (!path.startsWith("/soustredeni/") || !path.endsWith("/rozpis")) Camps.openedTimetable = null
        tab = when {
            path.startsWith("/rozpis") || path.startsWith("/lekce") || path.startsWith("/burza-lekci") -> Tab.Lessons
            path.startsWith("/info") || path.startsWith("/soustredeni") -> Tab.Info
            path.startsWith("/profil") -> Tab.Account
            path.startsWith("/admin") && session.canAdminister -> Tab.Admin
            else -> Tab.Calendar
        }
        AppNavigation.done()
    }

    // The visiting trainer's schedule is checked whenever the app comes back.
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
        scope.launch {
            schedule.load()
            hall.load()
            info.load()
            Camps.load()
            launch { Tickets.load() }
            launch { Updates.check(context) }
            // The home screen widget shows the same fresh data.
            if (!Tour.isActive) runCatching { HallWidget().updateAll(context) }
        }
    }

    val tabs = Tab.entries.filter {
        when (it) {
            Tab.Admin -> session.canAdminister
            else -> true
        }
    }
    if (tab !in tabs) tab = Tab.Calendar
    val openAccount = { AppNavigation.signingIn = true }

    // Pulling any screen down also checks the account and whether the visiting
    // trainer's schedule was published.
    val refreshApp: suspend () -> Unit = {
        coroutineScope {
            launch { session.refresh() }
            launch { schedule.load() }
            launch { info.load() }
            launch { Camps.load() }
            launch { Tickets.load() }
        }
    }

    val trainerToken = TrainerAccess.tokens.firstOrNull()
    if (TrainerAccess.only && !session.isSignedIn && trainerToken != null) {
        Column(Modifier.fillMaxSize().background(P.page)) {
            Box(Modifier.weight(1f)) { TrainerOnlyScreen(trainerToken) }
            UpdateBar()
        }
        return
    }

    Column(Modifier.fillMaxSize().background(P.page)) {
        Box(Modifier.weight(1f)) {
            CompositionLocalProvider(LocalRefreshApp provides refreshApp) {
                val opened = TrainerAccess.opened
                val timetable = Camps.openedTimetable
                if (opened != null) TrainerPlanScreen(opened, onBack = { TrainerAccess.opened = null })
                else if (timetable != null) CampTimetableScreen(timetable, onBack = { Camps.openedTimetable = null })
                else when (tab) {
                    Tab.Calendar -> CalendarScreen(hall, session, openAccount)
                    Tab.Lessons -> when (AppNavigation.lessonsSection(session)) {
                        LessonsSection.Trainers -> LessonsScreen(session, openAccount)
                        LessonsSection.Schedule -> ScheduleScreen(schedule, session, openAccount)
                        LessonsSection.Market -> LessonMarketScreen(session)
                    }
                    Tab.Info -> InfoScreen(info, session)
                    Tab.Admin -> AdminScreen(session)
                    Tab.Account -> AccountScreen(session)
                }
            }
        }
        if (!Tour.isActive) UpdateBar()
        val badges = mapOf(Tab.Info to info.unread, Tab.Admin to Tickets.staffUnread, Tab.Account to Tickets.unread)
        TabBar(tabs, tab, badges, session.seesNews) {
            TrainerAccess.opened = null
            Camps.openedTimetable = null
            tab = it
        }
    }

    if (AppNavigation.showingMails && session.canManageUsers) {
        // Nothing under it can be tapped.
        Box(Modifier.fillMaxSize().background(P.page).pointerInput(Unit) { detectTapGestures {} }) {
            BackHandler { AppNavigation.showingMails = false }
            AdminMails { AppNavigation.showingMails = false }
        }
    }

    // A chat about a problem or idea.
    AppNavigation.ticket?.takeIf { session.isSignedIn }?.let { id ->
        key(id) {
            TicketChat(id) {
                AppNavigation.ticket = null
                scope.launch { Tickets.load() }
            }
        }
    }

    if (AppNavigation.signingIn && !session.isSignedIn) {
        LoginScreen(session) { AppNavigation.signingIn = false }
    }

    // What's new, once after an update.
    HelpOnUpdate(session)

    if (Tour.isActive) TourLayer()
}

// The bottom bar as on the iPhone: icon and name, the open one in colour.
@Composable
private fun TabBar(tabs: List<Tab>, selected: Tab, badges: Map<Tab, Int>, seesNews: Boolean, onSelect: (Tab) -> Unit) {
    Column(Modifier.fillMaxWidth().background(P.surface)) {
        HorizontalDivider(color = P.line, thickness = 0.5.dp)
        Row(Modifier.fillMaxWidth().navigationBarsPadding().height(56.dp)) {
            tabs.forEach { item ->
                val color = if (item == selected) P.accent else P.inkSoft
                Column(
                    Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .selectable(
                            selected = item == selected,
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            role = androidx.compose.ui.semantics.Role.Tab,
                        ) { onSelect(item) },
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                ) {
                    BadgedBox(badge = {
                        val unread = badges[item] ?: 0
                        if (unread > 0) {
                            androidx.compose.material3.Badge(containerColor = P.now, contentColor = Color.White) { Text("$unread") }
                        }
                    }) {
                        val icon = if (item == Tab.Info && !seesNews) Icons.Rounded.EventNote else item.icon
                        Icon(icon, contentDescription = null, tint = color, modifier = Modifier.size(25.dp))
                    }
                    Spacer(Modifier.height(2.dp))
                    val title = if (item == Tab.Info && !seesNews) "Soustředění" else item.title
                    Text(title, color = color, fontSize = 11.sp, lineHeight = 14.sp, fontWeight = FontWeight.Medium, maxLines = 1)
                }
            }
        }
    }
}

val LocalRefreshApp = staticCompositionLocalOf<suspend () -> Unit> { {} }

// A screen: header, then content scrolling under it, and an optional bar
// that stays at the bottom (a save button). Pulling it down runs `onRefresh`
// together with the app's own refresh.
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ScreenScaffold(
    header: @Composable () -> Unit,
    onRefresh: (suspend () -> Unit)? = null,
    bottomBar: (@Composable () -> Unit)? = null,
    content: LazyListScope.() -> Unit,
) {
    val refreshApp = LocalRefreshApp.current
    val scope = rememberCoroutineScope()
    val keyboard = LocalSoftwareKeyboardController.current
    val focus = LocalFocusManager.current
    var refreshing by remember { mutableStateOf(false) }
    val listState = rememberLazyListState()

    // The guide scrolls the screen that is open.
    DisposableEffect(listState) {
        Tour.list = listState
        onDispose { if (Tour.list === listState) Tour.list = null }
    }

    Column(Modifier.fillMaxSize()) {
        header()
        PullToRefreshBox(
            isRefreshing = refreshing,
            onRefresh = {
                scope.launch {
                    refreshing = true
                    try {
                        coroutineScope {
                            onRefresh?.let { launch { it() } }
                            launch { refreshApp() }
                        }
                    } finally {
                        refreshing = false
                    }
                }
            },
            modifier = Modifier.weight(1f),
        ) {
            LazyColumn(
                state = listState,
                modifier = Modifier
                    .fillMaxSize()
                    .onGloballyPositioned { Tour.listTop = it.positionInRoot().y }
                    // A tap outside a field puts the keyboard away.
                    .pointerInput(Unit) {
                        detectTapGestures {
                            focus.clearFocus()
                            keyboard?.hide()
                        }
                    },
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
                content = content,
            )
        }
        bottomBar?.invoke()
    }
}
