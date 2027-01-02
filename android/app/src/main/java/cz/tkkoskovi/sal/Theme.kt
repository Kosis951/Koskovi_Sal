package cz.tkkoskovi.sal

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.UnfoldMore
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.material3.ripple
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.AutofillNode
import androidx.compose.ui.autofill.AutofillType
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.scale
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalAutofill
import androidx.compose.ui.platform.LocalAutofillTree
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// A calendar item's look: background, text and border.
data class KindStyle(val background: Color, val ink: Color, val line: Color)

// The web's colours (src/app/globals.css), light and dark.
data class Palette(
    val page: Color,
    val surface: Color,
    val subtle: Color,
    val line: Color,
    val ink: Color,
    val inkMuted: Color,
    val inkSoft: Color,
    val brand: Color,
    val accent: Color,
    val accentSoft: Color,
    val now: Color,
    // The person's own in the calendar, unlike anything in the hall.
    val mine: Color,
    val gradient: List<Color>,
    val training: KindStyle,
    val event: KindStyle,
    val busy: KindStyle,
    val cleanup: KindStyle,
    val free: KindStyle,
    val closed: KindStyle,
) {
    fun style(booking: Booking) = when {
        booking.isTraining -> training
        booking.isClosed -> closed
        booking.isBusy -> busy
        else -> event
    }
}

private fun c(hex: Long) = Color(0xFF000000 or hex)

private val Light = Palette(
    page = c(0xF3F7FA), surface = c(0xFFFFFF), subtle = c(0xEEF4F8), line = c(0xDBE6EE),
    ink = c(0x003758), inkMuted = c(0x4F6B7E), inkSoft = c(0x8198A8), brand = c(0x003758),
    accent = c(0x008FCC), accentSoft = c(0xAFDFF9), now = c(0xD64534), mine = c(0xC7357F),
    gradient = listOf(c(0x003758), c(0x014D76), c(0x008FCC)),
    training = KindStyle(c(0xE2F3FD), c(0x003758), c(0x8FCDEF)),
    event = KindStyle(c(0xEEECFB), c(0x3C3489), c(0xB8B2EC)),
    busy = KindStyle(c(0xFDEBE5), c(0x8C2F20), c(0xEFB3A3)),
    cleanup = KindStyle(c(0xFFF3D1), c(0x6A4B00), c(0xE1B554)),
    free = KindStyle(c(0xEAF6EE), c(0x1F6040), c(0xA9D8B9)),
    closed = KindStyle(c(0xE7EDF2), c(0x4F6B7E), c(0xD2DDE6)),
)

private val Dark = Palette(
    page = c(0x071621), surface = c(0x0E2230), subtle = c(0x142B3B), line = c(0x1E3A4E),
    ink = c(0xEAF4FA), inkMuted = c(0xA8C1D1), inkSoft = c(0x7893A6), brand = c(0x2A9FD8),
    accent = c(0x1C9AD6), accentSoft = c(0xAFDFF9), now = c(0xFF7A66), mine = c(0xD9529A),
    gradient = listOf(c(0x021520), c(0x06314D), c(0x0A5A85)),
    training = KindStyle(c(0x113A55), c(0xD5EEFC), c(0x2F6F98)),
    event = KindStyle(c(0x2A2650), c(0xDCD8FF), c(0x4F47A0)),
    busy = KindStyle(c(0x3D2420), c(0xFFCFC2), c(0x8A4535)),
    cleanup = KindStyle(c(0x3A2F12), c(0xF7DC97), c(0x8A6A1F)),
    free = KindStyle(c(0x1A2E22), c(0x9FDCB6), c(0x2F6B47)),
    closed = KindStyle(c(0x0A1A25), c(0xA8C1D1), c(0x1B3448)),
)

val LocalPalette = staticCompositionLocalOf { Light }

// Light or dark, as chosen in Účet → Nastavení aplikace ("system": as the phone is).
object Appearance {
    val options = listOf("system" to "Podle telefonu", "light" to "Světlý", "dark" to "Tmavý")
    private var prefs: android.content.SharedPreferences? = null
    var mode by mutableStateOf("system")
        private set

    fun init(context: android.content.Context) {
        prefs = context.getSharedPreferences("app", android.content.Context.MODE_PRIVATE)
        mode = prefs?.getString("appearance", "system") ?: "system"
    }

    fun set(value: String) {
        mode = value
        prefs?.edit()?.putString("appearance", value)?.apply()
    }
}

val P: Palette
    @Composable get() = LocalPalette.current

@Composable
fun KoskoviTheme(content: @Composable () -> Unit) {
    val system = isSystemInDarkTheme()
    val dark = when (Appearance.mode) {
        "light" -> false
        "dark" -> true
        else -> system
    }
    val palette = if (dark) Dark else Light
    // Menus, calendars and dialogs in the club's colours (not Material's own).
    val scheme = (if (dark) darkColorScheme() else lightColorScheme()).copy(
        primary = palette.accent,
        onPrimary = Color.White,
        primaryContainer = palette.training.background,
        onPrimaryContainer = palette.training.ink,
        secondary = palette.accent,
        onSecondary = Color.White,
        secondaryContainer = palette.training.background,
        onSecondaryContainer = palette.training.ink,
        tertiary = palette.accent,
        background = palette.page,
        onBackground = palette.ink,
        surface = palette.surface,
        onSurface = palette.ink,
        surfaceVariant = palette.subtle,
        onSurfaceVariant = palette.inkMuted,
        surfaceTint = palette.surface,
        surfaceBright = palette.surface,
        surfaceDim = palette.subtle,
        surfaceContainerLowest = palette.surface,
        surfaceContainerLow = palette.surface,
        surfaceContainer = palette.surface,
        surfaceContainerHigh = palette.surface,
        surfaceContainerHighest = palette.subtle,
        outline = palette.line,
        outlineVariant = palette.line,
        error = palette.busy.ink,
    )
    CompositionLocalProvider(LocalPalette provides palette) {
        // Material's own text style spreads the letters and lines; every text
        // here says its size itself.
        val plain = TextStyle(fontSize = 16.sp)
        MaterialTheme(colorScheme = scheme, typography = MaterialTheme.typography.copy(bodyLarge = plain)) {
            content()
        }
    }
}

// --- Shared pieces (the counterparts of the iPhone app's Theme.swift and SheetKit.swift) ---

val CapsuleShape = RoundedCornerShape(50)
private val CardShape = RoundedCornerShape(18.dp)

val brandBrush: Brush
    @Composable get() = Brush.linearGradient(P.gradient)

// The club's header: gradient, logo, title; reaches under the status bar.
@Composable
fun BrandHeader(title: String, subtitle: String? = null, trailing: @Composable RowScope.() -> Unit = {}) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(brandBrush)
            .statusBarsPadding()
            .padding(start = 18.dp, end = 18.dp, top = 10.dp, bottom = 18.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            painter = painterResource(R.drawable.logo_mark),
            contentDescription = null,
            tint = Color.Unspecified,
            modifier = Modifier.size(width = 34.dp, height = 30.dp),
        )
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(title, color = Color.White, fontSize = 22.sp, lineHeight = 27.sp, fontWeight = FontWeight.ExtraBold)
            if (!subtitle.isNullOrBlank()) {
                Text(subtitle, color = P.accentSoft, fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium)
            }
        }
        trailing()
    }
}

@Composable
fun HeaderButton(icon: ImageVector, label: String, onClick: () -> Unit) {
    Box(
        Modifier
            .size(38.dp)
            .clip(CircleShape)
            .background(Color.White.copy(alpha = 0.16f))
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, contentDescription = label, tint = Color.White, modifier = Modifier.size(21.dp))
    }
}

@Composable
fun Card(modifier: Modifier = Modifier, padding: Int = 16, content: @Composable ColumnScope.() -> Unit) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(CardShape)
            .background(P.surface)
            .border(1.dp, P.line, CardShape)
            .padding(padding.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        content = content,
    )
}

// The small heading above a group of cards.
@Composable
fun SectionTitle(text: String, icon: ImageVector? = null) {
    Row(
        Modifier.fillMaxWidth().padding(start = 4.dp, end = 4.dp, top = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            Icon(icon, contentDescription = null, tint = P.inkMuted, modifier = Modifier.size(17.dp))
            Spacer(Modifier.width(6.dp))
        }
        Text(text.uppercase(Dates.czech), color = P.inkMuted, fontSize = 13.sp, fontWeight = FontWeight.Bold)
    }
}

// The heading inside a card.
@Composable
fun CardTitle(text: String, icon: ImageVector? = null) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        if (icon != null) {
            Icon(icon, contentDescription = null, tint = P.ink, modifier = Modifier.size(21.dp))
            Spacer(Modifier.width(8.dp))
        }
        Text(text, color = P.ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
fun Muted(text: String, size: Int = 14) {
    Text(text, color = P.inkMuted, fontSize = size.sp, lineHeight = (size * 1.35f).sp)
}

// A capsule that gives way a little when pressed.
@Composable
private fun CapsuleButton(
    modifier: Modifier,
    enabled: Boolean,
    height: Dp,
    background: Color,
    onClick: () -> Unit,
    border: BorderStroke? = null,
    content: @Composable RowScope.() -> Unit,
) {
    val source = remember { MutableInteractionSource() }
    val pressed by source.collectIsPressedAsState()
    val scale by animateFloatAsState(if (pressed) 0.98f else 1f, label = "press")
    Row(
        modifier
            .fillMaxWidth()
            .heightIn(min = height)
            .scale(scale)
            .clip(CapsuleShape)
            .background(background)
            .then(if (border != null) Modifier.border(border, CapsuleShape) else Modifier)
            .clickable(interactionSource = source, indication = ripple(), enabled = enabled, onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
        content = content,
    )
}

@Composable
private fun ButtonLabel(text: String, icon: ImageVector?, color: Color, size: Int, weight: FontWeight) {
    if (icon != null) {
        Icon(icon, contentDescription = null, tint = color, modifier = Modifier.size((size + 4).dp))
        Spacer(Modifier.width(7.dp))
    }
    Text(text, color = color, fontSize = size.sp, fontWeight = weight, textAlign = TextAlign.Center)
}

@Composable
fun PrimaryButton(
    text: String,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    working: Boolean = false,
    icon: ImageVector? = null,
    onClick: () -> Unit,
) {
    CapsuleButton(modifier, enabled && !working, 50.dp, P.accent.copy(alpha = if (enabled) 1f else 0.45f), onClick) {
        if (working) {
            CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
        } else {
            ButtonLabel(text, icon, Color.White, 17, FontWeight.SemiBold)
        }
    }
}

@Composable
fun SecondaryButton(
    text: String,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    icon: ImageVector? = null,
    onClick: () -> Unit,
) {
    val color = P.accent.copy(alpha = if (enabled) 1f else 0.45f)
    CapsuleButton(modifier, enabled, 44.dp, Color.Transparent, onClick, BorderStroke(1.5.dp, color)) {
        ButtonLabel(text, icon, color, 15, FontWeight.SemiBold)
    }
}

@Composable
fun DangerButton(
    text: String,
    modifier: Modifier = Modifier,
    working: Boolean = false,
    icon: ImageVector? = null,
    onClick: () -> Unit,
) {
    CapsuleButton(modifier, !working, 46.dp, P.busy.background, onClick) {
        ButtonLabel(text, icon, P.busy.ink, 15, FontWeight.SemiBold)
    }
}

// A small coloured label ("Čeká", "Potvrzená"…).
@Composable
fun Badge(text: String, style: KindStyle) {
    Text(
        text,
        color = style.ink,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        fontWeight = FontWeight.Bold,
        maxLines = 1,
        modifier = Modifier
            .clip(CapsuleShape)
            .background(style.background)
            .border(1.dp, style.line, CapsuleShape)
            .padding(horizontal = 9.dp, vertical = 3.dp),
    )
}

@Composable
private fun Banner(text: String, style: KindStyle, icon: ImageVector) {
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(style.background)
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, contentDescription = null, tint = style.ink, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(8.dp))
        Text(text, color = style.ink, fontSize = 13.sp, lineHeight = 18.sp, fontWeight = FontWeight.Medium)
    }
}

@Composable
fun ErrorBanner(text: String) = Banner(text, P.busy, Icons.Rounded.Warning)

@Composable
fun NoticeBanner(text: String) = Banner(text, P.free, Icons.Rounded.CheckCircle)

// A warning inside a form.
@Composable
fun WarningBanner(text: String) = Banner(text, P.cleanup, Icons.Rounded.Warning)

// A labelled box the fields share.
@Composable
fun FieldBox(
    label: String,
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    content: @Composable RowScope.() -> Unit,
) {
    val shape = RoundedCornerShape(12.dp)
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(label, color = P.inkMuted, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp)
                .clip(shape)
                .background(P.subtle)
                .border(1.dp, P.line, shape)
                .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
                .padding(horizontal = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            content = content,
        )
    }
}

// What a saved password fills into a field.
enum class SavedPassword { Username, Password }

// Lets saved passwords fill the field: every such field on the screen is offered
// together, so tapping the name fills the password too.
@OptIn(ExperimentalComposeUiApi::class)
@Composable
private fun Modifier.savedPassword(part: SavedPassword, onFill: (String) -> Unit): Modifier {
    val fill by rememberUpdatedState(onFill)
    val tree = LocalAutofillTree.current
    val autofill = LocalAutofill.current
    val node = remember(part) {
        val type = if (part == SavedPassword.Username) AutofillType.Username else AutofillType.Password
        AutofillNode(autofillTypes = listOf(type), onFill = { fill(it) })
    }

    DisposableEffect(node) {
        tree += node
        onDispose { tree.children.remove(node.id) }
    }

    return this
        .onGloballyPositioned { node.boundingBox = it.boundsInWindow() }
        .onFocusChanged {
            if (node.boundingBox != null) {
                if (it.isFocused) autofill?.requestAutofillForNode(node) else autofill?.cancelAutofillForNode(node)
            }
        }
}

@Composable
fun Field(
    label: String,
    value: String,
    onChange: (String) -> Unit,
    placeholder: String = "",
    keyboard: KeyboardType = KeyboardType.Text,
    password: Boolean = false,
    singleLine: Boolean = true,
    minLines: Int = 1,
    icon: ImageVector? = null,
    autofill: SavedPassword? = null,
) {
    var shown by remember { mutableStateOf(false) }
    val hint = placeholder.ifEmpty { if (password) "heslo" else "" }
    FieldBox(label) {
        if (icon != null) {
            Icon(icon, contentDescription = null, tint = P.inkSoft, modifier = Modifier.size(20.dp))
            Spacer(Modifier.width(10.dp))
        }
        BasicTextField(
            value = value,
            onValueChange = onChange,
            singleLine = singleLine,
            minLines = minLines,
            textStyle = TextStyle(color = P.ink, fontSize = 17.sp, lineHeight = 23.sp),
            cursorBrush = SolidColor(P.accent),
            keyboardOptions = KeyboardOptions(keyboardType = if (password) KeyboardType.Password else keyboard),
            visualTransformation = if (password && !shown) PasswordVisualTransformation() else VisualTransformation.None,
            modifier = Modifier
                .weight(1f)
                .then(if (autofill != null) Modifier.savedPassword(autofill, onChange) else Modifier)
                .padding(vertical = 12.dp)
                .semantics { contentDescription = label },
            decorationBox = { inner ->
                Box {
                    if (value.isEmpty() && hint.isNotEmpty()) {
                        Text(hint, color = P.inkSoft, fontSize = 17.sp, lineHeight = 23.sp)
                    }
                    inner()
                }
            },
        )
        if (password) {
            Icon(
                if (shown) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                contentDescription = if (shown) "Skrýt heslo" else "Zobrazit heslo",
                tint = P.inkSoft,
                modifier = Modifier.clip(CircleShape).clickable { shown = !shown }.padding(6.dp).size(21.dp),
            )
        }
    }
}

@Composable
fun FieldNote(text: String) {
    Text(
        text,
        color = P.inkMuted,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp),
    )
}

// A choice from a few options as pills ("Seminář | Soustředění | Obsazeno"):
// side by side in equal parts, more of them in several rows.
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ChoicePills(options: List<Pair<String, String>>, selected: String, modifier: Modifier = Modifier, onSelect: (String) -> Unit) {
    val isRow = options.size <= 3 || options.all { it.second.length <= 3 }
    // Three long names side by side.
    val isTight = options.size == 3 && options.any { it.second.length > 12 }
    if (isRow) {
        Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(if (options.size > 4) 5.dp else 8.dp)) {
            options.forEach { (value, label) ->
                Pill(label, value == selected, Modifier.weight(1f), isTight) { onSelect(value) }
            }
        }
    } else {
        FlowRow(
            modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            options.forEach { (value, label) ->
                Pill(label, value == selected, Modifier, false) { onSelect(value) }
            }
        }
    }
}

@Composable
private fun Pill(label: String, on: Boolean, modifier: Modifier, isTight: Boolean, onClick: () -> Unit) {
    Box(
        modifier
            .heightIn(min = 40.dp)
            .clip(CapsuleShape)
            .then(
                if (on) {
                    Modifier.background(brandBrush)
                } else {
                    Modifier.background(P.subtle).border(1.dp, P.line, CapsuleShape)
                },
            )
            .clickable(onClick = onClick)
            .padding(horizontal = if (isTight) 4.dp else 12.dp, vertical = 8.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            label,
            color = if (on) Color.White else P.ink,
            fontSize = if (isTight) 13.5.sp else 15.sp,
            lineHeight = 19.sp,
            fontWeight = FontWeight.SemiBold,
            textAlign = TextAlign.Center,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

// A drop-down in the field style: the name above, the chosen option in the box.
@Composable
fun MenuField(
    label: String,
    options: List<Pair<String, String>>,
    selected: String,
    modifier: Modifier = Modifier,
    onSelect: (String) -> Unit,
) {
    var open by remember { mutableStateOf(false) }
    // A long list (times) opens at the chosen one.
    val itemHeight = with(LocalDensity.current) { 48.dp.roundToPx() }
    val scroll = remember(open) { ScrollState(((options.indexOfFirst { it.first == selected } - 2) * itemHeight).coerceAtLeast(0)) }
    Box(modifier) {
        FieldBox(label, onClick = { open = true }) {
            Text(
                options.firstOrNull { it.first == selected }?.second ?: selected,
                color = P.ink,
                fontSize = 17.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                modifier = Modifier.weight(1f),
            )
            Icon(Icons.Rounded.UnfoldMore, contentDescription = null, tint = P.inkSoft, modifier = Modifier.size(19.dp))
        }
        DropdownMenu(
            expanded = open,
            onDismissRequest = { open = false },
            modifier = Modifier.heightIn(max = 330.dp),
            scrollState = scroll,
            shape = RoundedCornerShape(14.dp),
            containerColor = P.surface,
        ) {
            options.forEach { (value, text) ->
                DropdownMenuItem(
                    text = {
                        Text(
                            text,
                            color = if (value == selected) P.accent else P.ink,
                            fontSize = 16.sp,
                            fontWeight = if (value == selected) FontWeight.SemiBold else FontWeight.Normal,
                        )
                    },
                    onClick = {
                        open = false
                        onSelect(value)
                    },
                )
            }
        }
    }
}

// A time from a list (quarter hours) in the field style.
@Composable
fun TimePicker(label: String, value: String, modifier: Modifier = Modifier, onChange: (String) -> Unit) {
    val times = if (value in Dates.quarterHours) Dates.quarterHours else (Dates.quarterHours + value).sorted()
    MenuField(label, times.map { it to it }, value, modifier, onChange)
}

// The app's pop-up window: a bottom sheet with the brand header, a close
// button, and the main action that stays at the bottom.
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BrandSheet(
    title: String,
    subtitle: String? = null,
    onDismiss: () -> Unit,
    primaryTitle: String? = null,
    primaryEnabled: Boolean = true,
    working: Boolean = false,
    // As high as it gets from the start: its content loads later.
    tall: Boolean = false,
    onPrimary: () -> Unit = {},
    content: @Composable ColumnScope.() -> Unit,
) {
    val state = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val keyboard = LocalSoftwareKeyboardController.current
    val maxHeight = (LocalConfiguration.current.screenHeightDp * 0.92f).dp
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = state,
        shape = RoundedCornerShape(topStart = 26.dp, topEnd = 26.dp),
        containerColor = P.page,
        dragHandle = null,
        contentWindowInsets = { WindowInsets(0, 0, 0, 0) },
    ) {
        Column(Modifier.heightIn(min = if (tall) maxHeight else 0.dp, max = maxHeight).imePadding()) {
            Box(
                Modifier
                    .fillMaxWidth()
                    .background(brandBrush),
            ) {
                Box(
                    Modifier
                        .align(Alignment.TopCenter)
                        .padding(top = 7.dp)
                        .size(width = 36.dp, height = 5.dp)
                        .clip(CapsuleShape)
                        .background(Color.White.copy(alpha = 0.4f)),
                )
                Row(
                    Modifier.fillMaxWidth().padding(start = 18.dp, end = 18.dp, top = 22.dp, bottom = 16.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(title, color = Color.White, fontSize = 20.sp, lineHeight = 25.sp, fontWeight = FontWeight.ExtraBold)
                        if (!subtitle.isNullOrBlank()) {
                            Text(subtitle, color = P.accentSoft, fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium)
                        }
                    }
                    Spacer(Modifier.width(8.dp))
                    Box(
                        Modifier
                            .size(34.dp)
                            .clip(CircleShape)
                            .background(Color.White.copy(alpha = 0.18f))
                            .clickable(onClick = onDismiss),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(Icons.Rounded.Close, contentDescription = "Zavřít", tint = Color.White, modifier = Modifier.size(19.dp))
                    }
                }
            }
            Column(
                Modifier
                    .fillMaxWidth()
                    .weight(1f, fill = false)
                    .verticalScroll(rememberScrollState())
                    .padding(16.dp)
                    .then(if (primaryTitle == null) Modifier.navigationBarsPadding() else Modifier),
                verticalArrangement = Arrangement.spacedBy(14.dp),
                content = content,
            )
            if (primaryTitle != null) {
                Box(
                    Modifier
                        .fillMaxWidth()
                        .background(P.page)
                        .padding(start = 16.dp, end = 16.dp, top = 10.dp, bottom = 10.dp)
                        .navigationBarsPadding(),
                ) {
                    PrimaryButton(primaryTitle, enabled = primaryEnabled, working = working) {
                        keyboard?.hide()
                        onPrimary()
                    }
                }
            }
        }
    }
}

// The big coloured card at the top of a detail: label, time and day.
@Composable
fun HeroCard(style: KindStyle, label: String, time: String, day: String, struck: Boolean = false) {
    Column(
        Modifier
            .fillMaxWidth()
            .clip(CardShape)
            .background(style.background)
            .border(1.dp, style.line, CardShape)
            .padding(18.dp),
        verticalArrangement = Arrangement.spacedBy(7.dp),
    ) {
        Badge(label, style)
        Text(
            time,
            color = style.ink,
            fontSize = 34.sp,
            lineHeight = 40.sp,
            fontWeight = FontWeight.ExtraBold,
            textDecoration = if (struck) TextDecoration.LineThrough else null,
        )
        Text(day, color = style.ink.copy(alpha = 0.85f), fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
    }
}

// One line of a detail card.
@Composable
fun DetailRow(icon: ImageVector, label: String, value: String) {
    Row(Modifier.fillMaxWidth()) {
        Icon(icon, contentDescription = null, tint = P.accent, modifier = Modifier.padding(top = 2.dp).size(21.dp))
        Spacer(Modifier.width(12.dp))
        Column {
            Text(label, color = P.inkMuted, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            Text(value, color = P.ink, fontSize = 16.sp, lineHeight = 22.sp)
        }
    }
}

// Label and value in a sheet ("Kdy" – "čtvrtek 5. 11., 17:00–18:30").
@Composable
fun InfoLine(label: String, value: String) {
    Row(Modifier.fillMaxWidth()) {
        Text(label, color = P.inkMuted, fontSize = 15.sp)
        Spacer(Modifier.width(12.dp))
        Text(
            value,
            color = P.ink,
            fontSize = 15.sp,
            fontWeight = FontWeight.SemiBold,
            textAlign = TextAlign.End,
            modifier = Modifier.weight(1f),
        )
    }
}

// The square with the weekday and the day of a lesson or an event.
@Composable
fun DayBox(date: String) {
    Column(
        Modifier
            .size(width = 48.dp, height = 54.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(P.subtle),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Text(Dates.shortWeekday(date), color = P.accent, fontSize = 12.sp, lineHeight = 15.sp, fontWeight = FontWeight.Bold)
        Text(Dates.dayNumber(date), color = P.accent, fontSize = 20.sp, lineHeight = 24.sp, fontWeight = FontWeight.ExtraBold)
    }
}

// Shown instead of content that needs an account.
@Composable
fun SignInPrompt(icon: ImageVector, title: String, text: String, onSignIn: () -> Unit) {
    Card(padding = 22) {
        Column(
            Modifier.fillMaxWidth().padding(vertical = 10.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Box(
                Modifier.size(84.dp).clip(CircleShape).background(P.subtle),
                contentAlignment = Alignment.Center,
            ) {
                Icon(icon, contentDescription = null, tint = P.accent, modifier = Modifier.size(42.dp))
            }
            Text(title, color = P.ink, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold, textAlign = TextAlign.Center)
            Text(text, color = P.inkMuted, fontSize = 16.sp, lineHeight = 22.sp, textAlign = TextAlign.Center)
            PrimaryButton("Přihlásit se", onClick = onSignIn)
            Text("Nemáš účet? Založíš si ho v přihlášení.", color = P.inkSoft, fontSize = 13.sp, textAlign = TextAlign.Center)
        }
    }
}

@Composable
fun EmptyCard(text: String) {
    Card { Muted(text) }
}

@Composable
fun EmptyCard(icon: ImageVector, title: String, text: String) {
    Card {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(icon, contentDescription = null, tint = P.inkSoft, modifier = Modifier.size(26.dp))
            Spacer(Modifier.width(14.dp))
            Column(Modifier.weight(1f)) {
                Text(title, color = P.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                Muted(text, 13)
            }
        }
    }
}

// A dashed outline (free time, cancelled trainings).
fun Modifier.dashedBorder(color: Color, radius: Dp, width: Dp = 1.dp): Modifier = drawWithContent {
    drawContent()
    val stroke = width.toPx()
    drawRoundRect(
        color = color,
        topLeft = Offset(stroke / 2, stroke / 2),
        size = Size(size.width - stroke, size.height - stroke),
        cornerRadius = CornerRadius(radius.toPx()),
        style = Stroke(stroke, pathEffect = PathEffect.dashPathEffect(floatArrayOf(6.dp.toPx(), 4.dp.toPx()))),
    )
}

// "čtvrtek 5. 11." with a capital letter.
fun dayTitleCapital(date: String) = Dates.dayTitle(date).replaceFirstChar { it.titlecase(Dates.czech) }
