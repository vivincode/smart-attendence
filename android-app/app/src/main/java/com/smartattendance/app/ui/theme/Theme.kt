package com.smartattendance.app.ui.theme

import android.app.Activity
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.dp
import androidx.core.view.WindowCompat

private val LightColorScheme = lightColorScheme(
    primary = PrimaryBlue,
    onPrimary = Color.White,
    primaryContainer = PrimaryBlueContainer,
    onPrimaryContainer = OnPrimaryBlueContainer,
    secondary = SecondarySlate,
    onSecondary = Color.White,
    secondaryContainer = SecondarySlateContainer,
    onSecondaryContainer = OnSecondarySlateContainer,
    background = BackgroundLight,
    onBackground = TextPrimary,
    surface = SurfaceCard,
    onSurface = TextPrimary,
    surfaceVariant = SurfaceVariant,
    onSurfaceVariant = TextSecondary,
    outline = Ink,
    outlineVariant = BorderSubtle,
    error = StatusError,
    onError = Color.White,
    errorContainer = StatusErrorBg,
    onErrorContainer = StatusError
)

private val DarkColorScheme = darkColorScheme(
    primary = Color(0xFF7CAEDB),
    onPrimary = Color(0xFF11293F),
    primaryContainer = Color(0xFF234460),
    onPrimaryContainer = Color(0xFFD6E7F7),
    secondary = Color(0xFF90A4B8),
    onSecondary = Color(0xFF1C2A38),
    secondaryContainer = Color(0xFF2D3E4F),
    onSecondaryContainer = Color(0xFFDCE6EE),
    background = Color(0xFF131A22),
    onBackground = Color(0xFFE8EEF5),
    surface = Color(0xFF1B2430),
    onSurface = Color(0xFFE8EEF5),
    surfaceVariant = Color(0xFF232F3E),
    onSurfaceVariant = Color(0xFFA0B1C2),
    outline = Color(0xFF334356),
    outlineVariant = Color(0xFF263342),
    error = Color(0xFFE57373),
    onError = Color(0xFF451717),
    errorContainer = Color(0xFF381B1B),
    onErrorContainer = Color(0xFFFFCDD2)
)

val AppShapes = Shapes(
    extraSmall = RoundedCornerShape(0.dp),
    small = RoundedCornerShape(0.dp),
    medium = RoundedCornerShape(2.dp),
    large = RoundedCornerShape(2.dp),
    extraLarge = RoundedCornerShape(4.dp)
)

@Composable
fun SmartAttendanceTheme(
    darkTheme: Boolean = false, // neo-brutalist look is a single light-body theme
    content: @Composable () -> Unit
) {
    val colorScheme = if (darkTheme) DarkColorScheme else LightColorScheme
    val view = LocalView.current

    if (!view.isInEditMode) {
        SideEffect {
            val window = (view.context as? Activity)?.window
            if (window != null) {
                window.statusBarColor = NavyDeep.toArgb()
                window.navigationBarColor = colorScheme.surface.toArgb()
                val controller = WindowCompat.getInsetsController(window, view)
                controller.isAppearanceLightStatusBars = false
                controller.isAppearanceLightNavigationBars = !darkTheme
            }
        }
    }

    MaterialTheme(
        colorScheme = colorScheme,
        shapes = AppShapes,
        content = content
    )
}
