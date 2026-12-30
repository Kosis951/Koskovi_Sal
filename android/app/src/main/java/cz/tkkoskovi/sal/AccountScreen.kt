package cz.tkkoskovi.sal

import androidx.compose.material.icons.rounded.Contrast
import androidx.compose.material.icons.rounded.MenuBook

import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.draw.shadow
import androidx.compose.material3.HorizontalDivider
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.border
import androidx.compose.material.icons.rounded.PrivacyTip
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.QuestionMark
import androidx.compose.material.icons.rounded.NotificationsActive
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.HelpOutline
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Badge
import androidx.compose.material.icons.rounded.ArrowOutward
import androidx.compose.material.icons.rounded.AccountCircle
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.activity.compose.BackHandler
import android.Manifest
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch

@Composable
fun AccountScreen(session: SessionModel) {
    val scope = rememberCoroutineScope()
    val uri = LocalUriHandler.current
    var notice by remember { mutableStateOf<String?>(null) }
    var editingProfile by remember { mutableStateOf(false) }
    var changingPassword by remember { mutableStateOf(false) }
    var deletingAccount by remember { mutableStateOf(false) }
    var signingOut by remember { mutableStateOf(false) }
    var sendingFeedback by remember { mutableStateOf(false) }
    var showingHelp by remember { mutableStateOf(false) }
    var showingSettings by remember { mutableStateOf(false) }
    // The diary open over the account: "" the own one, else a student's couple.
    var diary by remember { mutableStateOf<Pair<String, String>?>(null) }

    diary?.let { (key, name) ->
        DiaryScreen(key.ifEmpty { null }, name.ifEmpty { "Tréninkový deník" }) { diary = null }
        return
    }

    ScreenScaffold(header = {
        BrandHeader("Účet", if (session.isSignedIn) session.displayName else "Nepřihlášen/a") {
            HeaderButton(Icons.Rounded.QuestionMark, "Nahlásit problém nebo poslat nápad") { sendingFeedback = true }
        }
    }) {
        notice?.let { item { NoticeBanner(it) } }

        if (session.isSignedIn) {
            item {
                Card {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            Modifier.size(58.dp).clip(CircleShape).background(brandBrush),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                session.displayName.take(1).uppercase(),
                                color = Color.White,
                                fontSize = 26.sp,
                                fontWeight = FontWeight.ExtraBold,
                            )
                        }
                        Spacer(Modifier.width(14.dp))
                        Column(Modifier.weight(1f)) {
                            Text(session.displayName, color = P.ink, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                            Muted(listOfNotNull(session.username, session.role?.label).joinToString(" · "), 15)
                            session.scheduleName?.let { Muted("V rozpisu: $it", 13) }
                        }
                    }
                    if (session.hasTrainerRequest) {
                        WarningBanner("Žádost o trenérský účet čeká na schválení správcem. Do té doby máš účet tanečníka.")
                    }
                    session.info?.temporaryUntil?.let {
                        WarningBanner("Účet máš z přihlášky na soustředění. Po jeho skončení (${Dates.shortDay(it)}) se sám smaže.")
                    }
                    Column {
                        AccountRow(Icons.Rounded.Badge, "Můj profil", "Jméno, příjmení, e-mail, telefon") { editingProfile = true }
                        RowDivider()
                        AccountRow(Icons.Rounded.Key, "Změnit heslo", null) { changingPassword = true }
                        RowDivider()
                        AccountRow(Icons.Rounded.AutoAwesome, "Průvodce aplikací", "Ukáže, kde co najdeš") { Tour.start() }
                        RowDivider()
                        AccountRow(Icons.AutoMirrored.Rounded.Logout, "Odhlásit se", null, P.busy.ink) { signingOut = true }
                    }
                }
            }

            if (!Tour.isActive && Tickets.mine.isNotEmpty()) item { MyTicketsCard() }

            // An account from a camp's registration: nobody's partner, no diary.
            val isTemporary = session.info?.temporaryUntil != null
            if (!isTemporary || Tour.isActive) {
                item { Box(Modifier.tourTarget(TourTarget.Partner)) { PartnerCard() } }
            }
            if (!Tour.isActive && !isTemporary) {
                item { DiaryLinkCard { diary = "" to "" } }
                item { StudentsSection { student -> diary = student.key to student.name } }
            }
        } else {
            item {
                SignInPrompt(
                    Icons.Rounded.AccountCircle,
                    "Přihlášení",
                    "Stejný účet jako na webu. Bez přihlášení vidíš kalendář sálu a rozpis, s účtem i své lekce.",
                ) { AppNavigation.signingIn = true }
            }
        }

        item {
            Box(Modifier.tourTarget(TourTarget.Settings)) {
                Card(padding = 8) {
                    Box(Modifier.padding(horizontal = 8.dp)) {
                        AccountRow(Icons.Rounded.Settings, "Nastavení aplikace", "Upozornění a vzhled") { showingSettings = true }
                    }
                }
            }
        }

        item {
            Card(padding = 8) {
                Column {
                    Box(Modifier.padding(horizontal = 8.dp)) {
                        AccountRow(Icons.Rounded.MenuBook, "Návod a novinky", "Jak fungují funkce aplikace, co je nového") { showingHelp = true }
                    }
                    RowDivider()
                    LinkRow(Icons.Rounded.HelpOutline, "Podpora") { uri.openUri("https://app.tkkoskovi.cz/support") }
                    RowDivider()
                    LinkRow(Icons.Rounded.PrivacyTip, "Ochrana soukromí") { uri.openUri("https://app.tkkoskovi.cz/privacy") }
                }
            }
        }

        // Out of the way at the very bottom, so nobody taps it by chance.
        item {
            Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
                if (session.isSignedIn) {
                    Row(
                        Modifier
                            .clip(CapsuleShape)
                            .clickable { deletingAccount = true }
                            .padding(horizontal = 16.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(Icons.Rounded.Delete, contentDescription = null, tint = P.busy.ink, modifier = Modifier.size(17.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Smazat účet", color = P.busy.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    }
                    Spacer(Modifier.height(8.dp))
                }
                Text(
                    "TK Koškovi ${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})",
                    color = P.inkSoft,
                    fontSize = 13.sp,
                )
            }
        }
    }

    if (signingOut) {
        ConfirmDialog(
            title = "Odhlásit se?",
            confirm = "Odhlásit se",
            onDismiss = { signingOut = false },
        ) { scope.launch { session.signOut() } }
    }

    if (showingSettings) {
        AppSettingsSheet(session) { showingSettings = false }
    }

    if (showingHelp) {
        HelpSheet(session) { showingHelp = false }
    }

    if (sendingFeedback) {
        FeedbackSheet(session.isSignedIn, onDismiss = { sendingFeedback = false }) { message, id ->
            notice = message
            sendingFeedback = false
            // Signed-in people go straight to the chat about it.
            id?.let { AppNavigation.ticket = it }
        }
    }

    if (editingProfile) {
        ProfileSheet(onDismiss = { editingProfile = false }) { message ->
            notice = message
            editingProfile = false
            scope.launch { session.refresh() }
        }
    }

    if (changingPassword) {
        PasswordSheet(onDismiss = { changingPassword = false }) { message ->
            notice = message
            changingPassword = false
        }
    }

    if (deletingAccount) {
        DeleteAccountSheet(onDismiss = { deletingAccount = false }) {
            deletingAccount = false
            scope.launch { session.signOut() }
        }
    }
}

// Deletes the signed-in account for good (asks for the password).
@Composable
private fun DeleteAccountSheet(onDismiss: () -> Unit, onDeleted: () -> Unit) {
    val scope = rememberCoroutineScope()
    var password by remember { mutableStateOf("") }
    var working by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    BrandSheet(
        title = "Smazat účet",
        subtitle = "Tohle nejde vrátit",
        onDismiss = onDismiss,
        primaryTitle = "Smazat účet natrvalo",
        primaryEnabled = password.isNotEmpty(),
        working = working,
        onPrimary = {
            working = true
            scope.launch {
                runCatching { Api.send<MessageResponse>("DELETE", "/api/account", mapOf("password" to password)) }
                    .onSuccess { onDeleted() }
                    .onFailure { error = it.message }
                working = false
            }
        },
    ) {
        Card {
            Muted("Smažeme tvůj profil (jméno, příjmení, e-mail, telefon, partnera) i propojení s partnery a rozpisem. Telefon ti přestane posílat připomínky lekcí. Potvrzené lekce, které tě čekají, zůstanou trenérovi v kalendáři se jménem, nevyřízené žádosti se zruší.")
            Field("Heslo pro potvrzení", password, { password = it }, password = true)
        }
        error?.let { ErrorBanner(it) }
    }
}

// Účet → Nastavení aplikace: the notifications and the look.
@Composable
private fun AppSettingsSheet(session: SessionModel, onDismiss: () -> Unit) {
    BrandSheet(title = "Nastavení aplikace", subtitle = "Upozornění a vzhled", onDismiss = onDismiss, tall = true) {
        NotificationsCard(session)
        // Light or dark, as on the web (the sun and moon in its header).
        Card {
            CardTitle("Vzhled", Icons.Rounded.Contrast)
            ChoicePills(Appearance.options, Appearance.mode) { Appearance.set(it) }
        }
    }
}

// Notifications through Google, as in the iPhone app.
@Composable
private fun NotificationsCard(session: SessionModel) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    var pending by remember { mutableStateOf<PushTopic?>(null) }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val topic = pending
        pending = null
        if (granted && topic != null) {
            scope.launch { Push.set(topic, true) }
        } else if (!granted) {
            Push.message = "Upozornění jsou pro aplikaci vypnutá. Zapni je v nastavení telefonu: Nastavení → Aplikace → TK Koškovi → Oznámení."
        }
    }

    Card {
        CardTitle("Upozornění", Icons.Rounded.NotificationsActive)
        if (!Push.isAvailable) {
            Muted("Upozornění v této verzi aplikace nejsou zapnutá.")
        } else {
            Muted("Dáme ti vědět o novinkách v klubu, obsazeném sálu, zrušeném tréninku nebo úklidu.")
            PushTopic.entries.forEach { topic ->
                ToggleRow(topic.title, topic in Push.topics) { enabled ->
                    if (enabled && !Push.hasPermission(context) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        pending = topic
                        permission.launch(Manifest.permission.POST_NOTIFICATIONS)
                    } else {
                        scope.launch { Push.set(topic, enabled) }
                    }
                }
            }
            if (PushTopic.lessons in Push.topics) {
                FieldNote(
                    when (val name = session.scheduleName) {
                        null -> "Pro připomínky lekcí vyplň v profilu, jak tě píše trenér v rozpisu. Na soustředění stačí jméno a příjmení z profilu."
                        else -> "Hodinu před tvou lekcí ($name) přijde upozornění s odpočtem do začátku. Na soustředění přijde i před lekcemi z jeho rozpisu a před společným blokem."
                    },
                )
            }
            if (Push.topics.isNotEmpty()) {
                SecondaryButton("Poslat zkušební upozornění", enabled = !Push.busy) {
                    scope.launch { Push.sendTest() }
                }
            }
        }
        Push.message?.let { FieldNote(it) }
    }
}

@Composable
private fun RowDivider() {
    HorizontalDivider(color = P.line, modifier = Modifier.padding(start = 44.dp))
}

@Composable
private fun AccountRow(icon: ImageVector, title: String, detail: String?, tint: Color? = null, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.width(32.dp)) {
            Icon(icon, contentDescription = null, tint = tint ?: P.accent, modifier = Modifier.size(23.dp))
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(title, color = tint ?: P.ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
            if (detail != null) Muted(detail, 12)
        }
        Icon(Icons.Rounded.ChevronRight, contentDescription = null, tint = P.inkSoft, modifier = Modifier.size(20.dp))
    }
}

@Composable
private fun LinkRow(icon: ImageVector, title: String, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .clip(androidx.compose.foundation.shape.RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 13.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.width(30.dp)) {
            Icon(icon, contentDescription = null, tint = P.accent, modifier = Modifier.size(22.dp))
        }
        Spacer(Modifier.width(12.dp))
        Text(title, color = P.ink, fontSize = 17.sp, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f))
        Icon(Icons.Rounded.ArrowOutward, contentDescription = null, tint = P.inkSoft, modifier = Modifier.size(18.dp))
    }
}

// Full-screen sign-in in the club's colours.
@Composable
fun LoginScreen(session: SessionModel, onClose: () -> Unit) {
    val scope = rememberCoroutineScope()
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var working by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var registering by remember { mutableStateOf(false) }
    // A trainer's link pasted by hand.
    var linking by remember { mutableStateOf(false) }

    if (linking) {
        TrainerLinkDialog(onDismiss = { linking = false }) { token ->
            linking = false
            TrainerAccess.arriving = token
        }
    }
    BackHandler(onBack = onClose)
    val forgotUri = LocalUriHandler.current

    Box(
        Modifier
            .fillMaxSize()
            .background(brandBrush)
            // Nothing under the sign-in can be tapped.
            .pointerInput(Unit) { detectTapGestures {} },
    ) {
        Column(
            Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .navigationBarsPadding()
                .padding(start = 20.dp, end = 20.dp, bottom = 30.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Spacer(Modifier.height(52.dp))
            Icon(
                painter = painterResource(R.drawable.logo_mark),
                contentDescription = null,
                tint = Color.Unspecified,
                modifier = Modifier.size(width = 92.dp, height = 82.dp),
            )
            Spacer(Modifier.height(14.dp))
            Text(
                "Vítej v TK Koškovi",
                color = Color.White,
                fontSize = 32.sp,
                lineHeight = 38.sp,
                fontWeight = FontWeight.ExtraBold,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(10.dp))
            Text(
                "Přihlas se stejným účtem jako na webu sal.tkkoskovi.cz.",
                color = P.accentSoft,
                fontSize = 16.sp,
                lineHeight = 22.sp,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(26.dp))
            Column(
                Modifier
                    .fillMaxWidth()
                    .shadow(16.dp, androidx.compose.foundation.shape.RoundedCornerShape(26.dp))
                    .clip(androidx.compose.foundation.shape.RoundedCornerShape(26.dp))
                    .background(P.surface)
                    .padding(22.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                Field("Přihlašovací jméno", username, { username = it }, placeholder = "jméno", autofill = SavedPassword.Username)
                Field("Heslo", password, { password = it }, password = true, autofill = SavedPassword.Password)
                error?.let { ErrorBanner(it) }
                PrimaryButton("Přihlásit se", working = working) {
                    if (username.isBlank() || password.isEmpty()) {
                        error = "Vyplň přihlašovací jméno i heslo."
                        return@PrimaryButton
                    }
                    working = true
                    scope.launch {
                        runCatching { session.signIn(username.trim(), password) }
                            .onSuccess {
                                error = null
                                onClose()
                            }
                            .onFailure { error = it.message }
                        working = false
                    }
                }
                Text(
                    "Zapomenuté heslo?",
                    color = P.accent,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier
                        .align(Alignment.CenterHorizontally)
                        .clickable { forgotUri.openUri(Api.web("/zapomenute-heslo")) }
                        .padding(4.dp),
                )
            }
            Spacer(Modifier.height(26.dp))
            Text("Nemáš účet?", color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(10.dp))
            Box(
                Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp)
                    .heightIn(min = 48.dp)
                    .clip(CapsuleShape)
                    .border(1.5.dp, Color.White.copy(alpha = 0.7f), CapsuleShape)
                    .clickable { registering = true },
                contentAlignment = Alignment.Center,
            ) {
                Text("Zaregistrovat se", color = Color.White, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
            }
            Spacer(Modifier.height(10.dp))
            Text(
                "Jsem externí trenér a mám odkaz",
                color = Color.White,
                fontSize = 15.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.clickable { linking = true }.padding(horizontal = 12.dp, vertical = 10.dp),
            )
            Spacer(Modifier.height(4.dp))
            Text(
                "Kalendář sálu a rozpis vidíš i bez přihlášení.",
                color = P.accentSoft,
                fontSize = 13.sp,
                textAlign = TextAlign.Center,
            )
        }
        Box(
            Modifier
                .align(Alignment.TopEnd)
                .statusBarsPadding()
                .padding(16.dp)
                .size(36.dp)
                .clip(CircleShape)
                .background(Color.White.copy(alpha = 0.18f))
                .clickable(onClick = onClose),
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.Rounded.Close, contentDescription = "Zavřít", tint = Color.White, modifier = Modifier.size(20.dp))
        }
    }

    if (registering) {
        RegisterSheet(session, onDismiss = { registering = false }) {
            registering = false
            onClose()
            Tour.startAfterRegistration()
        }
    }
}

@Composable
private fun RegisterSheet(session: SessionModel, onDismiss: () -> Unit, onDone: () -> Unit) {
    val scope = rememberCoroutineScope()
    var firstName by remember { mutableStateOf("") }
    var lastName by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var passwordAgain by remember { mutableStateOf("") }
    var wantsTrainer by remember { mutableStateOf(false) }
    var working by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    BrandSheet(
        title = "Registrace",
        subtitle = "Účet je hned aktivní",
        onDismiss = onDismiss,
        primaryTitle = "Vytvořit účet",
        primaryEnabled = firstName.isNotBlank() && lastName.isNotBlank() && email.isNotBlank() && username.isNotBlank() && password.isNotEmpty(),
        working = working,
        onPrimary = {
            if (password != passwordAgain) {
                error = "Hesla se neshodují."
            } else {
                working = true
                scope.launch {
                    runCatching {
                        Api.send<MessageResponse>(
                            "POST",
                            "/api/auth/register",
                            mapOf(
                                "email" to email.trim(),
                                "firstName" to firstName.trim(),
                                "lastName" to lastName.trim(),
                                "password" to password,
                                "trainerRequest" to wantsTrainer,
                                "username" to username.trim(),
                            ),
                        )
                        session.refresh()
                    }
                        .onSuccess { onDone() }
                        .onFailure { error = it.message }
                    working = false
                }
            }
        },
    ) {
        Card {
            Field("Jméno", firstName, { firstName = it })
            Field("Příjmení", lastName, { lastName = it })
            FieldNote("Podle příjmení najdeme tvoje lekce v rozpisu externího trenéra.")
            Field("E-mail", email, { email = it }, keyboard = KeyboardType.Email)
        }
        Card {
            Field("Přihlašovací jméno", username, { username = it }, placeholder = "jméno")
            FieldNote("3 až 40 znaků: písmena, číslice, mezera, tečka, pomlčka.")
            Field("Heslo", password, { password = it }, password = true)
            Field("Heslo znovu", passwordAgain, { passwordAgain = it }, password = true)
        }
        Card {
            ToggleRow(
                "Jsem trenér",
                wantsTrainer,
                "Vlastní kalendář lekcí dostaneš, až to schválí správce. Do té doby máš účet tanečníka.",
            ) { wantsTrainer = it }
        }
        error?.let { ErrorBanner(it) }
    }
}

@Composable
private fun ProfileSheet(onDismiss: () -> Unit, onSaved: (String) -> Unit) {
    val scope = rememberCoroutineScope()
    var firstName by remember { mutableStateOf("") }
    var lastName by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var partnerName by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var scheduleName by remember { mutableStateOf("") }
    var cstsIdt by remember { mutableStateOf("") }
    var csts by remember { mutableStateOf<CompetitionMe?>(null) }
    var loaded by remember { mutableStateOf(false) }
    var working by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(Unit) {
        runCatching { Api.get<ProfileResponse>("/api/account/profile") }
            .onSuccess { response ->
                csts = response.csts
                cstsIdt = response.csts?.idt?.toString().orEmpty()
            }
            .map { it.profile }
            .onSuccess {
                firstName = it.firstName.orEmpty()
                lastName = it.lastName.orEmpty()
                // Older accounts: split the shown name once.
                if (firstName.isEmpty() && lastName.isEmpty()) {
                    val parts = it.displayName.orEmpty().trim().split(" ", limit = 2)
                    firstName = parts.getOrElse(0) { "" }
                    lastName = parts.getOrElse(1) { "" }
                }
                email = it.email.orEmpty()
                partnerName = it.partnerName.orEmpty()
                phone = it.phone.orEmpty()
                scheduleName = it.scheduleName.orEmpty()
            }
            .onFailure { error = it.message }
        loaded = true
    }

    BrandSheet(
        title = "Profil",
        subtitle = "Jak tě uvidí trenéři a správci",
        onDismiss = onDismiss,
        primaryTitle = "Uložit",
        primaryEnabled = loaded,
        working = working,
        onPrimary = {
            working = true
            scope.launch {
                runCatching {
                    Api.send<MessageResponse>(
                        "PUT",
                        "/api/account/profile",
                        mapOf(
                            "displayName" to listOf(firstName.trim(), lastName.trim()).filter { it.isNotEmpty() }.joinToString(" "),
                            "email" to email.trim(),
                            "firstName" to firstName.trim(),
                            "lastName" to lastName.trim(),
                            "partnerName" to partnerName.trim(),
                            "phone" to phone.trim(),
                            "scheduleName" to scheduleName.trim(),
                            "cstsIdt" to cstsIdt,
                        ),
                    )
                }
                    .onSuccess {
                        scope.launch { Competitions.load() }
                        onSaved(it.message ?: "Profil je uložený.")
                    }
                    .onFailure { error = it.message }
                working = false
            }
        },
    ) {
        Card {
            Field("Jméno", firstName, { firstName = it })
            Field("Příjmení", lastName, { lastName = it })
            FieldNote("Podle příjmení najdeme tvoje lekce v rozpisu externího trenéra.")
            Field("E-mail", email, { email = it }, keyboard = KeyboardType.Email)
            Field("Telefon", phone, { phone = it }, keyboard = KeyboardType.Phone, placeholder = "nepovinné")
            FieldNote("Vidí ho jen trenér, u kterého máš lekci, aby ti mohl napsat přes WhatsApp.")
        }
        Card {
            Field("Partner/ka bez vlastního účtu", partnerName, { partnerName = it }, placeholder = "nepovinné")
            FieldNote("Když tančí s tebou na jeden účet. Partner/ka s vlastním účtem se propojí v Účtu → Partner/ka.")
            Field("Jméno v rozpisu (jen když tě trenér píše jinak)", scheduleName, { scheduleName = it }, placeholder = "např. Novák")
        }
        Card {
            Field(
                "IDT v ČSTS",
                cstsIdt,
                { value -> cstsIdt = value.filter { it.isDigit() }.take(8) },
                placeholder = "nepovinné, např. 10512345",
                keyboard = KeyboardType.Number,
            )
            FieldNote(
                when (csts?.state) {
                    "linked" -> "Propojeno s ČSTS: ${csts?.name.orEmpty()}. Svoje soutěže, výsledky páru a porotování najdeš v Infu → Soutěže."
                    "notFound" -> "Tohle IDT v ČSTS nenacházím, zkontroluj ho."
                    "pending" -> "Hledám v ČSTS, chvilku to trvá."
                    else -> "Číslo z průkazu ČSTS. Propojí účet s tvým párem: uvidíš svoje soutěže, výsledky ti přijdou samy a trenéři uvidí, kde porotují."
                },
            )
        }
        error?.let { ErrorBanner(it) }
    }
}

@Composable
private fun PasswordSheet(onDismiss: () -> Unit, onSaved: (String) -> Unit) {
    val scope = rememberCoroutineScope()
    var current by remember { mutableStateOf("") }
    var new by remember { mutableStateOf("") }
    var repeated by remember { mutableStateOf("") }
    var working by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    BrandSheet(
        title = "Změna hesla",
        onDismiss = onDismiss,
        primaryTitle = "Změnit heslo",
        primaryEnabled = current.isNotEmpty() && new.isNotEmpty(),
        working = working,
        onPrimary = {
            if (new != repeated) {
                error = "Nová hesla se neshodují."
            } else {
                working = true
                scope.launch {
                    runCatching {
                        Api.send<MessageResponse>(
                            "POST",
                            "/api/account/password",
                            mapOf("currentPassword" to current, "newPassword" to new),
                        )
                    }
                        .onSuccess { onSaved(it.message ?: "Heslo je změněné.") }
                        .onFailure { error = it.message }
                    working = false
                }
            }
        },
    ) {
        Card {
            Field("Současné heslo", current, { current = it }, password = true)
            Field("Nové heslo", new, { new = it }, password = true)
            Field("Nové heslo znovu", repeated, { repeated = it }, password = true)
        }
        error?.let { ErrorBanner(it) }
    }
}
