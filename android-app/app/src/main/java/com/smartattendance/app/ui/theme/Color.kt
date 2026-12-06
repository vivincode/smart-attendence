package com.smartattendance.app.ui.theme

import androidx.compose.ui.graphics.Color

// ============================================================================
// SMART ATTENDANCE – NEO-BRUTALIST PALETTE
// Deep navy + cyan / yellow / green accents, ink-black borders, flat hard shadows
// ============================================================================

// Core brand tokens
val Ink = Color(0xFF0F1730)            // borders, hard shadows, primary text
val NavyDeep = Color(0xFF111A33)       // headers, login background
val NavyRaised = Color(0xFF1A2547)     // raised panels on navy
val BrutalCyan = Color(0xFF00C8F5)     // fills, highlights, outlined headings
val BrutalYellow = Color(0xFFFFD23F)   // tags, highlights
val BrutalGreen = Color(0xFF34D399)    // primary action
val BrutalRed = Color(0xFFD92D20)      // destructive text / borders
val BrutalSalmon = Color(0xFFF28B82)   // destructive on navy

// Primary (text-safe teal for use on white; use BrutalCyan for fills)
val PrimaryBlue = Color(0xFF0A6C8E)
val PrimaryBlueDark = Color(0xFF064E68)
val PrimaryBlueContainer = Color(0xFFD6F6FD)
val OnPrimaryBlueContainer = Ink

// Secondary
val SecondarySlate = Color(0xFF4A5578)
val SecondarySlateDark = Color(0xFF343E5E)
val SecondarySlateContainer = Color(0xFFE6E9F4)
val OnSecondarySlateContainer = Ink

// Surfaces & Backgrounds
val BackgroundLight = Color(0xFFF4F6FB)
val SurfaceCard = Color(0xFFFFFFFF)
val SurfaceSubtle = Color(0xFFF4F6FB)
val SurfaceVariant = Color(0xFFE6E9F4)

// Typography & Content
val TextPrimary = Ink
val TextSecondary = Color(0xFF4A5578)
val TextTertiary = Color(0xFF7A84A3)

// Borders & Dividers (ink borders give every existing outlined card the brutalist edge)
val BorderLight = Ink
val BorderSubtle = Color(0xFFD0D5E6)

// Status: Success
val StatusSuccess = Color(0xFF0B7A55)
val StatusSuccessBg = Color(0xFFD3F9E8)
val StatusSuccessBorder = Color(0xFF0B7A55)

// Status: Warning / Pending
val StatusWarning = Color(0xFF8A5A00)
val StatusWarningBg = Color(0xFFFFF0B8)
val StatusWarningBorder = Color(0xFF8A5A00)

// Status: Error / Absent
val StatusError = Color(0xFFB42318)
val StatusErrorBg = Color(0xFFFDE0DC)
val StatusErrorBorder = Color(0xFFB42318)

// Status: Neutral / Inactive
val StatusNeutral = Color(0xFF4A5578)
val StatusNeutralBg = Color(0xFFE6E9F4)
val StatusNeutralBorder = Color(0xFF4A5578)

// ============================================================================
// BACKWARD-COMPATIBLE ALIASES
// ============================================================================
val SkyPrimary = PrimaryBlue
val SkyPrimaryDark = PrimaryBlueDark
val SkyAccent = SecondarySlate
val EmeraldAccent = StatusSuccess
val EmeraldGlow = StatusSuccess
val AmberWarning = StatusWarning
val RoseError = StatusError

val NavyBackground = BackgroundLight
val NavyBackgroundDark = NavyDeep
val NavySurface = SurfaceCard
val NavySurfaceGlass = SurfaceSubtle
val NavyCardGlass = SurfaceSubtle
val GlassBorder = BorderLight
val GlassBorderSubtle = BorderSubtle
val GlassHighlight = Color(0x1A00C8F5)

val SlateBackground = BackgroundLight
val SlateSurface = SurfaceCard
val SlateTextPrimary = TextPrimary
val SlateTextSecondary = TextSecondary
