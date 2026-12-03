package com.example.tvchat.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Typography
import androidx.tv.material3.darkColorScheme

/** Тёмная тема под ТВ: высокий контраст, крупный шрифт, видимый фокус. */
private val TvChatColorScheme = darkColorScheme(
    primary = ChatColors.Accent,
    onPrimary = Color.White,
    secondary = ChatColors.Accent2,
    onSecondary = Color.White,
    background = ChatColors.Background,
    onBackground = ChatColors.Text,
    surface = ChatColors.Surface,
    onSurface = ChatColors.Text,
    surfaceVariant = ChatColors.SurfaceHigh,
    onSurfaceVariant = ChatColors.Muted,
)

private val TvChatTypography = Typography(
    displayLarge = TextStyle(fontSize = 48.sp, fontWeight = FontWeight.Bold),
    headlineMedium = TextStyle(fontSize = 28.sp, fontWeight = FontWeight.Bold),
    titleMedium = TextStyle(fontSize = 18.sp, fontWeight = FontWeight.Medium),
    bodyLarge = TextStyle(fontSize = 20.sp),
    bodyMedium = TextStyle(fontSize = 16.sp),
    labelMedium = TextStyle(fontSize = 14.sp),
)

@Composable
fun TvChatTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = TvChatColorScheme,
        typography = TvChatTypography,
    ) {
        Column(modifier = Modifier.fillMaxSize().padding(0.dp)) {
            content()
        }
    }
}
