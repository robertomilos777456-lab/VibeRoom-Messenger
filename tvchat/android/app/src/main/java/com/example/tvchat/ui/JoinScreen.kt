package com.example.tvchat.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.tv.material3.Button
import androidx.tv.material3.ButtonDefaults
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.OutlinedTextField
import androidx.tv.material3.Text

/**
 * Экран входа: код комнаты, имя, адрес сервера.
 * Код крупный и с большим межбуквенным интервалом — его будут диктовать.
 */
@Composable
fun JoinScreen(
    defaultServer: String,
    defaultRoom: String,
    defaultName: String,
    onJoin: (server: String, room: String, name: String) -> Unit,
) {
    var server by remember { mutableStateOf(defaultServer.ifBlank { "https://tvchat.example.workers.dev" }) }
    var room by remember { mutableStateOf(defaultRoom.uppercase()) }
    var name by remember { mutableStateOf(defaultName.ifBlank { "Мой телевизор" }) }

    val roomFocus = remember { FocusRequester() }
    val nameFocus = remember { FocusRequester() }
    val serverFocus = remember { FocusRequester() }
    val joinFocus = remember { FocusRequester() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(ChatColors.Background)
            .padding(horizontal = 64.dp, vertical = 32.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text("📺  TVChat", color = ChatColors.Text, fontSize = 46.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(6.dp))
        Text("Чат с другом прямо с телевизора", color = ChatColors.Muted, fontSize = 20.sp)
        Spacer(Modifier.height(30.dp))

        Text("КОД КОМНАТЫ", color = ChatColors.Muted, fontSize = 13.sp, modifier = Modifier.padding(bottom = 6.dp))
        OutlinedTextField(
            value = room,
            onValueChange = { value -> room = value.uppercase().filter { c -> c.isLetterOrDigit() }.take(10) },
            singleLine = true,
            textStyle = TextStyle(fontSize = 40.sp, fontWeight = FontWeight.Bold, letterSpacing = 10.sp, color = ChatColors.Text),
            modifier = Modifier
                .widthIn(min = 360.dp, max = 460.dp)
                .focusRequester(roomFocus),
            label = { Text("например, ABC123") },
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Next),
            keyboardActions = KeyboardActions(onNext = { nameFocus.requestFocus() }),
        )

        Spacer(Modifier.height(16.dp))
        Text("КАК ТЕБЯ ВИДИТ ДРУГ", color = ChatColors.Muted, fontSize = 13.sp, modifier = Modifier.padding(bottom = 6.dp))
        OutlinedTextField(
            value = name,
            onValueChange = { value -> name = value.take(24) },
            singleLine = true,
            textStyle = TextStyle(fontSize = 22.sp, color = ChatColors.Text),
            modifier = Modifier
                .widthIn(min = 360.dp, max = 460.dp)
                .focusRequester(nameFocus),
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Next),
            keyboardActions = KeyboardActions(onNext = { serverFocus.requestFocus() }),
        )

        Spacer(Modifier.height(16.dp))
        Text("СЕРВЕР", color = ChatColors.Muted, fontSize = 13.sp, modifier = Modifier.padding(bottom = 6.dp))
        OutlinedTextField(
            value = server,
            onValueChange = { value -> server = value },
            singleLine = true,
            textStyle = TextStyle(fontSize = 16.sp, color = ChatColors.Text),
            modifier = Modifier
                .widthIn(min = 360.dp, max = 560.dp)
                .focusRequester(serverFocus),
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
            keyboardActions = KeyboardActions(onDone = { onJoin(server, room, name) }),
        )

        Spacer(Modifier.height(28.dp))
        Button(
            onClick = { onJoin(server, room, name) },
            modifier = Modifier.focusRequester(joinFocus),
            shape = ButtonDefaults.shape(MaterialTheme.shapes.large),
            colors = ButtonDefaults.colors(
                containerColor = ChatColors.Accent,
                contentColor = Color.White,
                focusedContainerColor = ChatColors.Accent2,
                focusedContentColor = Color.White,
            ),
        ) {
            Row(
                modifier = Modifier.padding(horizontal = 26.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("ВОЙТИ В ЧАТ", fontSize = 20.sp, fontWeight = FontWeight.Bold)
                Spacer(Modifier.width(10.dp))
                Text("→", fontSize = 20.sp)
            }
        }

        Spacer(Modifier.height(14.dp))
        Text(
            "Код придумывается здесь или на телефоне: на сервере есть /api/room, " +
                "а друг открывает ссылку /?room=КОД",
            color = ChatColors.Muted,
            fontSize = 13.sp,
            modifier = Modifier.widthIn(max = 540.dp),
        )

        // Подсказка о том, как включить фокус в поле: D-pad + ОК = клавиатура.
        Spacer(Modifier.height(8.dp))
        Text(
            "Пультом: ↑ ↓ ← → — переход по полям, ОК — открыть клавиатуру",
            color = ChatColors.Muted,
            fontSize = 12.sp,
        )

        LaunchedEffect(Unit) { roomFocus.requestFocus() }
    }
}

/** Точка-индикатор связи. */
@Composable
fun ConnectionDot(connected: Boolean) {
    androidx.compose.foundation.layout.Box(
        modifier = Modifier
            .padding(end = 8.dp)
            .height(10.dp)
            .width(10.dp)
            .background(if (connected) ChatColors.Ok else ChatColors.Bad, androidx.compose.foundation.shape.CircleShape),
    )
}
