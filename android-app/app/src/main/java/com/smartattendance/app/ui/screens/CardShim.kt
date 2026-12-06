package com.smartattendance.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CardColors
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CardElevation
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.unit.dp
import com.smartattendance.app.ui.theme.Ink
import com.smartattendance.app.ui.theme.brutal

/**
 * Neo-brutalist replacement for Material3 `Card` across every screen in this package.
 * Same-package declarations win over the `material3.*` wildcard import, so existing
 * `Card(...) { }` calls pick up the flat fill, thick border and hard offset shadow
 * without touching each call site. Ignores elevation and shape on purpose.
 */
@Composable
fun Card(
    modifier: Modifier = Modifier,
    shape: Shape = RoundedCornerShape(0.dp),
    colors: CardColors = CardDefaults.cardColors(),
    elevation: CardElevation = CardDefaults.cardElevation(),
    border: BorderStroke? = null,
    content: @Composable ColumnScope.() -> Unit
) {
    val edge = (border?.brush as? SolidColor)?.value ?: Ink
    Column(
        modifier = modifier.brutal(
            fill = colors.containerColor.let { if (it == Color.Unspecified) Color.White else it.copy(alpha = 1f) },
            shadowColor = edge,
            borderColor = edge,
            shadow = 4.dp
        ),
        content = content
    )
}

@Composable
fun Card(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    shape: Shape = RoundedCornerShape(0.dp),
    colors: CardColors = CardDefaults.cardColors(),
    elevation: CardElevation = CardDefaults.cardElevation(),
    border: BorderStroke? = null,
    interactionSource: MutableInteractionSource? = null,
    content: @Composable ColumnScope.() -> Unit
) {
    val edge = (border?.brush as? SolidColor)?.value ?: Ink
    val source = interactionSource ?: remember { MutableInteractionSource() }
    Column(
        modifier = modifier
            .brutal(
                fill = colors.containerColor.let { if (it == Color.Unspecified) Color.White else it.copy(alpha = 1f) },
                shadowColor = edge,
                borderColor = edge,
                shadow = 4.dp
            )
            .clickable(interactionSource = source, indication = null, enabled = enabled, onClick = onClick),
        content = content
    )
}
