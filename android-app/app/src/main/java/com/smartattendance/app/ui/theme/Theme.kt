package com.smartattendance.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val GlassmorphismColorScheme = darkColorScheme(
    primary = SkyAccent,
    onPrimary = NavyBackgroundDark,
    primaryContainer = SkyPrimaryDark,
    onPrimaryContainer = TextPrimary,
    secondary = EmeraldAccent,
    onSecondary = NavyBackgroundDark,
    secondaryContainer = Color(0x3310B981),
    background = NavyBackground,
    surface = NavySurface,
    onBackground = TextPrimary,
    onSurface = TextPrimary,
    surfaceVariant = NavySurfaceGlass,
    onSurfaceVariant = TextSecondary,
    outline = GlassBorder,
    outlineVariant = GlassBorderSubtle,
    error = RoseError,
    onError = TextPrimary
)

@Composable
fun SmartAttendanceTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = GlassmorphismColorScheme,
        content = content
    )
}
