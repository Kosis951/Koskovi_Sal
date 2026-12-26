package cz.tkkoskovi.sal

import android.app.Activity
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Log
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.SystemUpdate
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.google.android.play.core.appupdate.AppUpdateInfo
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.UpdateAvailability
import com.google.android.play.core.ktx.requestAppUpdateInfo
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

// The newest version, as the Android workflow publishes it next to the APK
// (version.json of the release "android-latest"; only builds signed with the
// release key, as only those can update each other).
@Serializable
data class AppUpdate(
    val versionCode: Int = 0,
    val versionName: String = "",
    val url: String = "",
    val sha256: String = "",
)

// Updates of the app itself: finds a newer version, downloads it and hands it
// to Android's installer. The Google Play build asks Google Play instead
// (in-app updates): the same bar, the store downloads and installs it.
object Updates {
    enum class Step { Offered, Downloading, Installing, Failed }

    var available by mutableStateOf<AppUpdate?>(null)
        private set
    var step by mutableStateOf(Step.Offered)
        private set
    var progress by mutableFloatStateOf(0f)
        private set
    var message by mutableStateOf<String?>(null)
        private set

    // An update signed by another key cannot be installed over this app.
    var needsReinstall by mutableStateOf(false)
        private set

    private const val TAG = "KoskoviUpdate"
    private const val CHECK_EVERY_MS = 30 * 60 * 1000L
    private var checkedAt = 0L
    private var dismissed = 0

    private val client by lazy {
        OkHttpClient.Builder()
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(60, TimeUnit.SECONDS)
            .build()
    }

    val isBusy get() = step == Step.Downloading || step == Step.Installing

    // What Google Play offers (the Google Play build only).
    private var playInfo: AppUpdateInfo? = null

    // On start and whenever the app comes back, at most every half an hour.
    suspend fun check(context: Context) {
        Demo.update()?.let {
            available = it
            return
        }
        val now = System.currentTimeMillis()
        if (BuildConfig.DEBUG || isBusy || now - checkedAt < CHECK_EVERY_MS) return
        checkedAt = now

        if (!BuildConfig.SELF_UPDATE) {
            checkPlay(context)
            return
        }

        latest()?.let { found ->
            val isNew = found.versionCode > BuildConfig.VERSION_CODE && found.versionCode != dismissed
            if (isNew && found.url.startsWith("https://") && found.sha256.length == 64) {
                available = found
                step = Step.Offered
                message = null
            }
        }
    }

    private suspend fun checkPlay(context: Context) {
        val info = runCatching { AppUpdateManagerFactory.create(context.applicationContext).requestAppUpdateInfo() }
            .onFailure { Log.w(TAG, "Google Play", it) }
            .getOrNull() ?: return
        val code = info.availableVersionCode()
        if (info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE &&
            info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE) &&
            code != dismissed
        ) {
            playInfo = info
            available = AppUpdate(versionCode = code)
            step = Step.Offered
            message = null
        }
    }

    // Google Play shows its own update screen, then starts the app again.
    private fun installFromPlay(context: Context) {
        val info = playInfo ?: return
        val activity = context.findActivity()
        if (activity == null) {
            fail("Aktualizaci se nepodařilo otevřít, zkus to v Obchodě Play.")
            return
        }
        runCatching {
            AppUpdateManagerFactory.create(activity.applicationContext)
                .startUpdateFlow(info, activity, AppUpdateOptions.defaultOptions(AppUpdateType.IMMEDIATE))
        }.onFailure {
            Log.w(TAG, "Google Play", it)
            fail("Aktualizaci se nepodařilo otevřít, zkus to v Obchodě Play.")
        }
        // Asked again on the next check (the info is used only once).
        playInfo = null
        checkedAt = 0L
    }

    private fun Context.findActivity(): Activity? {
        var current: Context? = this
        while (current is ContextWrapper) {
            if (current is Activity) return current
            current = current.baseContext
        }
        return null
    }

    private suspend fun latest(): AppUpdate? = runCatching {
        withContext(Dispatchers.IO) {
            val request = Request.Builder()
                .url("${BuildConfig.UPDATE_URL}?t=${System.currentTimeMillis()}")
                .header("Cache-Control", "no-cache")
                .build()
            client.newCall(request).execute().use {
                if (it.isSuccessful) Api.json.decodeFromString<AppUpdate>(it.body?.string().orEmpty()) else null
            }
        }
    }.onFailure { Log.w(TAG, "popis verze", it) }.getOrNull()

    // Until the app is started again (or a newer version comes).
    fun dismiss() {
        dismissed = available?.versionCode ?: 0
        available = null
    }

    suspend fun install(context: Context) {
        val update = available ?: return
        val app = context.applicationContext
        if (isBusy || BuildConfig.DEBUG) return
        if (!BuildConfig.SELF_UPDATE) {
            installFromPlay(context)
            return
        }

        // Android asks once whether this app may install updates.
        if (!app.packageManager.canRequestPackageInstalls()) {
            message = "Povol aplikaci TK Koškovi instalovat aktualizace, vrať se sem a klepni znovu."
            context.startActivity(
                Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${app.packageName}")),
            )
            return
        }

        message = null
        needsReinstall = false
        progress = 0f
        step = Step.Downloading
        val file = runCatching { download(app, update) }
            .recoverCatching { first ->
                // A newer version may have come out meanwhile: once more by
                // its fresh description.
                Log.w(TAG, "stažení", first)
                val fresh = latest()?.takeIf { it.versionCode >= update.versionCode && it != update } ?: throw first
                available = fresh
                download(app, fresh)
            }
            .onFailure { Log.w(TAG, "stažení", it) }
            .getOrNull()

        if (file == null) {
            fail("Aktualizaci se nepodařilo stáhnout. Zkontroluj připojení a zkus to znovu.")
            return
        }

        step = Step.Installing
        runCatching { withContext(Dispatchers.IO) { handOver(app, file, update) } }.onFailure {
            Log.w(TAG, "instalace", it)
            fail("Instalaci se nepodařilo spustit. Zkus to znovu.")
        }
    }

    private suspend fun download(app: Context, update: AppUpdate): File = withContext(Dispatchers.IO) {
        val file = File(app.cacheDir, "update.apk")
        val digest = MessageDigest.getInstance("SHA-256")

        client.newCall(Request.Builder().url(update.url).build()).execute().use { response ->
            val body = response.body
            check(response.isSuccessful && body != null) { "stažení ${response.code}" }
            val total = body.contentLength()
            var done = 0L

            body.byteStream().use { input ->
                file.outputStream().use { output ->
                    val buffer = ByteArray(64 * 1024)
                    while (true) {
                        val read = input.read(buffer)
                        if (read < 0) break
                        output.write(buffer, 0, read)
                        digest.update(buffer, 0, read)
                        done += read
                        if (total > 0) progress = (done.toFloat() / total).coerceIn(0f, 1f)
                    }
                }
            }
        }

        // Exactly the file the workflow published.
        val sum = digest.digest().joinToString("") { "%02x".format(it) }
        check(sum.equals(update.sha256, ignoreCase = true)) { "jiný soubor: ${update.url} má $sum, čekal se ${update.sha256}" }
        file
    }

    private fun handOver(app: Context, file: File, update: AppUpdate) {
        val installer = app.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
            setAppPackageName(app.packageName)
            setSize(file.length())
            // Once the app has updated itself, newer Androids do not ask again.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
            }
        }
        val id = installer.createSession(params)

        installer.openSession(id).use { session ->
            session.openWrite("update-${update.versionCode}", 0, file.length()).use { output ->
                file.inputStream().use { it.copyTo(output) }
                session.fsync(output)
            }
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or
                (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0)
            val result = PendingIntent.getBroadcast(app, id, Intent(app, UpdateReceiver::class.java), flags)
            session.commit(result.intentSender)
        }
    }

    internal fun onResult(context: Context, intent: Intent) {
        val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
        Log.i(TAG, "instalátor: $status ${intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE).orEmpty()}")
        when (status) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                @Suppress("DEPRECATION")
                val confirm = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
                if (confirm != null) {
                    runCatching { context.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
                        .onFailure { fail("Instalaci se nepodařilo otevřít. Zkus to znovu.") }
                } else {
                    fail("Instalaci se nepodařilo otevřít. Zkus to znovu.")
                }
            }

            PackageInstaller.STATUS_SUCCESS -> {
                available = null
                step = Step.Offered
            }

            PackageInstaller.STATUS_FAILURE_ABORTED -> {
                step = Step.Offered
                message = null
            }

            PackageInstaller.STATUS_FAILURE_CONFLICT, PackageInstaller.STATUS_FAILURE_INCOMPATIBLE -> {
                needsReinstall = true
                fail("Tuhle verzi nejde nainstalovat přes starou. Odinstaluj aplikaci a stáhni ji znovu.")
            }

            PackageInstaller.STATUS_FAILURE_STORAGE -> fail("V telefonu není dost místa.")
            else -> fail("Aktualizace se nenainstalovala. Zkus to znovu.")
        }
    }

    private fun fail(text: String) {
        step = Step.Failed
        message = text
    }
}

// What Android's installer answers.
class UpdateReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = Updates.onResult(context, intent)
}

// Pops up above the bottom bar when there is a newer version.
@Composable
fun UpdateBar() {
    val update = Updates.available
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val uri = LocalUriHandler.current

    AnimatedVisibility(
        visible = update != null,
        enter = fadeIn() + expandVertically(),
        exit = fadeOut() + shrinkVertically(),
    ) {
        Column(
            Modifier
                .fillMaxWidth()
                .background(P.page)
                .padding(horizontal = 12.dp, vertical = 8.dp)
                .clip(RoundedCornerShape(18.dp))
                .background(brandBrush)
                .padding(start = 14.dp, end = 8.dp, top = 10.dp, bottom = 10.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Rounded.SystemUpdate, contentDescription = null, tint = Color.White, modifier = Modifier.size(24.dp))
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(
                        when (Updates.step) {
                            Updates.Step.Downloading -> "Stahuje se…"
                            Updates.Step.Installing -> "Instaluje se…"
                            else -> "Nová verze aplikace"
                        },
                        color = Color.White,
                        fontSize = 15.sp,
                        lineHeight = 19.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        Updates.message ?: when (Updates.step) {
                            Updates.Step.Downloading -> "${(Updates.progress * 100).toInt()} %"
                            Updates.Step.Installing -> "Aplikace se pak zavře, otevři ji znovu."
                            else -> update?.versionName?.ifEmpty { null } ?: "Stáhne se z Obchodu Play"
                        },
                        color = P.accentSoft,
                        fontSize = 12.sp,
                        lineHeight = 16.sp,
                    )
                }
                if (!Updates.isBusy) {
                    Spacer(Modifier.width(8.dp))
                    Box(
                        Modifier
                            .heightIn(min = 38.dp)
                            .clip(CapsuleShape)
                            .background(Color.White)
                            .clickable {
                                if (Updates.needsReinstall) {
                                    uri.openUri("https://app.tkkoskovi.cz")
                                } else {
                                    scope.launch { Updates.install(context) }
                                }
                            }
                            .padding(horizontal = 14.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            if (Updates.needsReinstall) "Stáhnout" else "Aktualizovat",
                            color = Color(0xFF003758),
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                    Box(
                        Modifier.size(36.dp).clip(CircleShape).clickable { Updates.dismiss() },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(Icons.Rounded.Close, contentDescription = "Později", tint = Color.White.copy(alpha = 0.8f), modifier = Modifier.size(18.dp))
                    }
                }
            }
            if (Updates.step == Updates.Step.Downloading) {
                Spacer(Modifier.size(8.dp))
                LinearProgressIndicator(
                    progress = { Updates.progress },
                    color = Color.White,
                    trackColor = Color.White.copy(alpha = 0.25f),
                    modifier = Modifier.fillMaxWidth().padding(end = 6.dp).clip(CapsuleShape),
                )
            }
        }
    }
}
