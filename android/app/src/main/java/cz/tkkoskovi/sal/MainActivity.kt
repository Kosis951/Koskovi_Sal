package cz.tkkoskovi.sal

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountCircle
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.Campaign
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material.icons.filled.Tune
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
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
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
        Push.init(applicationContext)
        Push.registerIfAllowed()
        enableEdgeToEdge()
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
    val canEditSchedule get() = isSignedIn && permissions.schedule == "edit"
    val canEditNews get() = isSignedIn && permissions.news == "edit"
    val canManageUsers get() = isSignedIn && permissions.users == "manage"
    val canSeeStats get() = isSignedIn && permissions.stats == "view"
    val canAdminister get() = canManageHall || canEditSchedule || canManageUsers || canSeeStats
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
    Calendar("Kalendář", Icons.Filled.CalendarMonth),
    Lessons("Lekce", Icons.Filled.Groups),
    Info("Info", Icons.Filled.Campaign),
    Admin("Správa", Icons.Filled.Tune),
    Account("Účet", Icons.Filled.AccountCircle),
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
        // Announcements for members only.
        info.load()
    }

    // A notification or a link inside the app opens its screen.
    LaunchedEffect(AppNavigation.pending) {
        val path = AppNavigation.pending ?: return@LaunchedEffect
        tab = when {
            path.startsWith("/rozpis") || path.startsWith("/lekce") -> Tab.Lessons
            path.startsWith("/info") -> Tab.Info
            path.startsWith("/profil") -> Tab.Account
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
            // The home screen widget shows the same fresh data.
            runCatching { HallWidget().updateAll(context) }
        }
    }

    val tabs = Tab.entries.filter {
        when (it) {
            Tab.Admin -> session.canAdminister
            else -> true
        }
    }
    if (tab !in tabs) tab = Tab.Calendar
    val openAccount = { tab = Tab.Account }

    // Pulling any screen down also checks the account and whether the visiting
    // trainer's schedule was published.
    val refreshApp: suspend () -> Unit = {
        coroutineScope {
            launch { session.refresh() }
            launch { schedule.load() }
            launch { info.load() }
        }
    }

    Column(Modifier.fillMaxSize().background(P.page)) {
        Box(Modifier.weight(1f)) {
            CompositionLocalProvider(LocalRefreshApp provides refreshApp) {
                when (tab) {
                    Tab.Calendar -> CalendarScreen(hall, session, openAccount)
                    Tab.Lessons -> when (AppNavigation.lessonsSection(session)) {
                        LessonsSection.Trainers -> LessonsScreen(session, openAccount)
                        LessonsSection.Schedule -> ScheduleScreen(schedule, session, openAccount)
                    }
                    Tab.Info -> InfoScreen(info, session)
                    Tab.Admin -> AdminScreen(session)
                    Tab.Account -> AccountScreen(session)
                }
            }
        }
        NavigationBar(containerColor = P.surface) {
            tabs.forEach { item ->
                NavigationBarItem(
                    selected = item == tab,
                    onClick = { tab = item },
                    icon = {
                        BadgedBox(badge = {
                            if (item == Tab.Info && info.unread > 0) {
                                androidx.compose.material3.Badge { Text("${info.unread}") }
                            }
                        }) {
                            Icon(item.icon, contentDescription = null)
                        }
                    },
                    label = { Text(item.title) },
                    colors = NavigationBarItemDefaults.colors(
                        selectedIconColor = P.brand,
                        selectedTextColor = P.brand,
                        indicatorColor = P.accentSoft.copy(alpha = 0.5f),
                        unselectedIconColor = P.inkSoft,
                        unselectedTextColor = P.inkSoft,
                    ),
                )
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
                modifier = Modifier
                    .fillMaxSize()
                    // A tap outside a field puts the keyboard away.
                    .pointerInput(Unit) {
                        detectTapGestures {
                            focus.clearFocus()
                            keyboard?.hide()
                        }
                    },
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
                content = content,
            )
        }
        bottomBar?.invoke()
    }
}
