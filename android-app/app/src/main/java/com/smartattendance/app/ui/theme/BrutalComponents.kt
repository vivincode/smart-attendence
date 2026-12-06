package com.smartattendance.app.ui.theme

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

val Mono = FontFamily.Monospace

/** Flat fill + thick border + hard offset shadow (no blur). */
fun Modifier.brutal(
    fill: Color = Color.White,
    shadowColor: Color = Ink,
    borderColor: Color = Ink,
    shadow: Dp = 4.dp,
    border: Dp = 2.dp
): Modifier = this
    .padding(end = shadow, bottom = shadow)
    .drawBehind {
        val s = shadow.toPx()
        if (s > 0f) drawRect(shadowColor, topLeft = Offset(s, s), size = size)
    }
    .background(fill)
    .border(border, borderColor)

@Composable
fun BrutalCard(
    modifier: Modifier = Modifier,
    fill: Color = Color.White,
    shadowColor: Color = Ink,
    borderColor: Color = Ink,
    shadow: Dp = 5.dp,
    contentPadding: Dp = 16.dp,
    content: @Composable ColumnScope.() -> Unit
) {
    Column(
        modifier = modifier
            .brutal(fill, shadowColor, borderColor, shadow)
            .padding(contentPadding),
        content = content
    )
}

@Composable
fun MonoLabel(
    text: String,
    modifier: Modifier = Modifier,
    color: Color = TextSecondary,
    size: TextUnit = 12.sp
) {
    Text(
        text = text.uppercase(),
        modifier = modifier,
        color = color,
        fontFamily = Mono,
        fontSize = size,
        fontWeight = FontWeight.Bold,
        letterSpacing = 1.5.sp
    )
}

@Composable
fun BrutalTag(
    text: String,
    modifier: Modifier = Modifier,
    fill: Color = BrutalYellow,
    color: Color = Ink,
    borderColor: Color = Color.Transparent
) {
    Text(
        text = text.uppercase(),
        modifier = modifier
            .background(fill)
            .border(BorderStroke(2.dp, borderColor))
            .padding(horizontal = 10.dp, vertical = 5.dp),
        color = color,
        fontFamily = Mono,
        fontSize = 12.sp,
        fontWeight = FontWeight.Bold,
        letterSpacing = 1.5.sp
    )
}

/** Button that "presses into" its shadow. */
@Composable
fun BrutalButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    container: Color = BrutalGreen,
    contentColor: Color = Ink,
    borderColor: Color = Ink,
    loading: Boolean = false
) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val down = pressed && enabled
    Box(
        modifier = modifier
            .offset(x = if (down) 4.dp else 0.dp, y = if (down) 4.dp else 0.dp)
            .brutal(
                fill = if (enabled) container else SurfaceVariant,
                shadowColor = if (enabled) borderColor else Color.Transparent,
                borderColor = if (enabled) borderColor else BorderSubtle,
                shadow = if (down) 0.dp else 4.dp
            )
            .clickable(
                interactionSource = interaction,
                indication = null,
                enabled = enabled,
                onClick = onClick
            )
            .heightIn(min = 52.dp)
            .padding(horizontal = 16.dp),
        contentAlignment = Alignment.Center
    ) {
        val fg = if (enabled) contentColor else TextTertiary
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (loading) {
                CircularProgressIndicator(color = fg, modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                Spacer(Modifier.width(10.dp))
            }
            Text(
                text = text.uppercase(),
                color = fg,
                fontWeight = FontWeight.ExtraBold,
                fontSize = 15.sp,
                letterSpacing = 1.sp
            )
        }
    }
}

@Composable
fun BrutalTextField(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    modifier: Modifier = Modifier,
    leading: (@Composable () -> Unit)? = null,
    trailing: (@Composable () -> Unit)? = null,
    visualTransformation: VisualTransformation = VisualTransformation.None,
    keyboardOptions: KeyboardOptions = KeyboardOptions.Default,
    keyboardActions: KeyboardActions = KeyboardActions.Default
) {
    var focused by remember { mutableStateOf(false) }
    BasicTextField(
        value = value,
        onValueChange = onValueChange,
        singleLine = true,
        textStyle = TextStyle(color = Ink, fontSize = 16.sp, fontWeight = FontWeight.Medium),
        cursorBrush = SolidColor(Ink),
        visualTransformation = visualTransformation,
        keyboardOptions = keyboardOptions,
        keyboardActions = keyboardActions,
        modifier = modifier.onFocusChanged { focused = it.isFocused },
        decorationBox = { inner ->
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 54.dp)
                    .background(if (focused) PrimaryBlueContainer else Color.White)
                    .border(if (focused) 3.dp else 2.dp, Ink)
                    .padding(horizontal = 12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                if (leading != null) {
                    leading()
                    Spacer(Modifier.width(10.dp))
                }
                Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                    if (value.isEmpty()) {
                        Text(placeholder, color = TextTertiary, fontSize = 15.sp)
                    }
                    inner()
                }
                if (trailing != null) trailing()
            }
        }
    )
}
