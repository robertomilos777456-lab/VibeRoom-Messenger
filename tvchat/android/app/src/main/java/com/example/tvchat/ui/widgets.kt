package com.example.tvchat.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.tv.material3.Button
import androidx.tv.material3.ButtonDefaults
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import com.example.tvchat.protocol.Message

/** Цвета приложения. */
object ChatColors {
    val Background = Color(0xFF0B0E14)
    val Surface = Color(0xFF141926)
    val SurfaceHigh = Color(0xFF1D2436)
    val Accent = Color(0xFF4F8CFF)
    val Accent2 = Color(0xFF7C5CFF)
    val Panel = Color(0xFF2A3350)
    val Mine = Color(0xFF2B5DFF)
    val Peer = Color(0xFF232B3F)
    val Text = Color(0xFFE8ECF5)
    val Muted = Color(0xFF8A93A8)
    val Ok = Color(0xFF35D07F)
    val Bad = Color(0xFFFF5C5C)
}

/** Пузырь сообщения с реакциями и меню реакций по нажатию ОК на пульте. */
@Composable
fun MessageRow(
    message: Message,
    mine: Boolean,
    myUid: String,
    reactionEmoji: Map<String, String>,
    onReact: (String) -> Unit,
) {
    var pickerOpen by remember(message.id) { mutableStateOf(false) }
    val focusRequester = remember { FocusRequester() }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 36.dp, vertical = 5.dp),
        horizontalAlignment = if (mine) Alignment.End else Alignment.Start,
    ) {
        if (!mine) {
            Text(
                text = message.senderName + if (message.isFromTv) "  📺" else "",
                color = ChatColors.Muted,
                fontSize = 13.sp,
                modifier = Modifier.padding(start = 18.dp, bottom = 4.dp),
            )
        }

        // Пузырь фокусируемый: ОК на пульте открывает меню реакций.
        Button(
            onClick = { pickerOpen = !pickerOpen },
            modifier = Modifier
                .widthIn(max = 760.dp)
                .focusRequester(focusRequester),
            shape = ButtonDefaults.shape(MaterialTheme.shapes.large),
            colors = ButtonDefaults.colors(
                containerColor = if (mine) ChatColors.Mine else ChatColors.Peer,
                contentColor = ChatColors.Text,
                focusedContainerColor = if (mine) ChatColors.Mine else ChatColors.SurfaceHigh,
                focusedContentColor = ChatColors.Text,
                pressedContainerColor = if (mine) ChatColors.Mine else ChatColors.SurfaceHigh,
            ),
            contentPadding = PaddingValues(horizontal = 20.dp, vertical = 14.dp),
        ) {
            // Text внутри кнопки обязан явно забирать ширину, а не сжиматься до
            // min-размера: иначе длинный текст обрежется.
            Text(
                text = message.text,
                fontSize = 19.sp,
                lineHeight = 26.sp,
                modifier = Modifier.widthIn(max = 720.dp),
            )
        }

        if (pickerOpen) {
            ReactionBar(
                onPick = { picked ->
                    pickerOpen = false
                    onReact(picked)
                },
            )
        }

        val grouped = message.reactions
            .groupingBy { it.reaction }
            .eachCount()
            .toList()
            .sortedByDescending { it.second }
        if (grouped.isNotEmpty()) {
            Row(
                modifier = Modifier.padding(top = 6.dp, start = if (mine) 0.dp else 10.dp, end = if (mine) 10.dp else 0.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                grouped.forEach { (key, count) ->
                    val mineReacted = message.reactions.any { it.userId == myUid && it.reaction == key }
                    Text(
                        text = "${reactionEmoji[key] ?: key} $count",
                        fontSize = 14.sp,
                        color = if (mineReacted) ChatColors.Accent else ChatColors.Muted,
                        modifier = Modifier
                            .clip(MaterialTheme.shapes.small)
                            .padding(horizontal = 8.dp, vertical = 2.dp),
                    )
                }
            }
        }
    }
}

/** Горизонтальная панель эмодзи-реакций. */
@Composable
fun ReactionBar(onPick: (String) -> Unit) {
    Row(
        modifier = Modifier.padding(top = 8.dp, start = 8.dp, end = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        com.example.tvchat.protocol.REACTION_IDS.forEach { id ->
            val emoji = com.example.tvchat.protocol.REACTIONS[id] ?: id
            Button(
                onClick = { onPick(id) },
                shape = ButtonDefaults.shape(CircleShape),
                colors = ButtonDefaults.colors(
                    containerColor = ChatColors.SurfaceHigh,
                    contentColor = ChatColors.Text,
                    focusedContainerColor = ChatColors.Accent,
                    focusedContentColor = Color.White,
                ),
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
            ) {
                Text(text = emoji, fontSize = 22.sp)
            }
        }
    }
}

/** Пустой экран-заглушка. */
@Composable
fun EmptyHint(text: String, modifier: Modifier = Modifier) {
    Box(modifier = modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text("📺", fontSize = 56.sp)
            Spacer(Modifier.height(12.dp))
            Text(
                text = text,
                color = ChatColors.Muted,
                fontSize = 20.sp,
                fontWeight = FontWeight.Medium,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

/** Кнопка в шапке чата. */
@Composable
fun HeaderButton(text: String, onClick: () -> Unit) {
    Button(
        onClick = onClick,
        shape = ButtonDefaults.shape(MaterialTheme.shapes.medium),
        colors = ButtonDefaults.colors(
            containerColor = ChatColors.SurfaceHigh,
            contentColor = ChatColors.Text,
            focusedContainerColor = ChatColors.Accent,
            focusedContentColor = Color.White,
        ),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 10.dp),
    ) {
        Text(text = text, fontSize = 16.sp)
    }
}

/** Небольшой горизонтальный отступ. */
@Composable
fun Gap(width: Int) {
    Spacer(Modifier.width(width.dp))
}
