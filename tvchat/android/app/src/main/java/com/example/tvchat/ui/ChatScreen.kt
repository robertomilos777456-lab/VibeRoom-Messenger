package com.example.tvchat.ui

import androidx.compose.foundation.background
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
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
import androidx.tv.material3.Button
import androidx.tv.material3.ButtonDefaults
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.OutlinedTextField
import androidx.tv.material3.Text
import com.example.tvchat.ChatUiState
import com.example.tvchat.protocol.QUICK_PHRASES
import com.example.tvchat.protocol.REACTIONS

/**
 * Экран чата телевизора.
 *
 * Навигация пультом:
 *  - D-pad влево/вправо/вверх/вниз — заготовки фраз и сообщения;
 *  - ОК на сообщении — реакции;
 *  - быстрые фразы — одна кнопка ОК и сообщение отправлено;
 *  - кнопка «Написать» открывает поле ввода (IME).
 */
@Composable
fun ChatScreen(
    state: ChatUiState,
    roomCode: String,
    onBack: () -> Unit,
    onSend: (String) -> Unit,
    onReact: (messageId: String, reaction: String) -> Unit,
    onTyping: (Boolean) -> Unit,
) {
    val listState = rememberLazyListState()
    var draft by remember { mutableStateOf("") }
    var inputOpen by remember { mutableStateOf(false) }

    val listFocus = remember { FocusRequester() }
    val inputFocus = remember { FocusRequester() }
    val quickPhraseFocus = remember { FocusRequester() }

    val myUid = state.me?.id ?: ""
    val peer = state.participants.firstOrNull { it.id != myUid }

    // Автоскролл вниз при новых сообщениях.
    LaunchedEffect(state.messages.size) {
        if (state.messages.isNotEmpty()) {
            listState.animateScrollToItem(state.messages.lastIndex)
        }
    }

    LaunchedEffect(Unit) { quickPhraseFocus.requestFocus() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(ChatColors.Background),
    ) {
        // ------------------------------------------------------------ заголовок
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(ChatColors.Surface)
                .padding(horizontal = 28.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            HeaderButton("← Выйти", onClick = onBack)
            Spacer(Modifier.width(18.dp))
            ConnectionDot(state.connected)
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    "Комната $roomCode",
                    color = ChatColors.Text,
                    fontSize = 20.sp,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    if (peer != null) "На связи: ${peer.name}" else "Ждём друга — покажи ему код $roomCode",
                    color = ChatColors.Muted,
                    fontSize = 14.sp,
                )
            }
            Text(
                state.connectionLabel,
                color = if (state.connected) ChatColors.Ok else ChatColors.Bad,
                fontSize = 14.sp,
            )
        }

        // ------------------------------------------------------------ лента
        Box(modifier = Modifier.weight(1f)) {
            if (state.messages.isEmpty()) {
                EmptyHint("Тишина. Скажи другу код $roomCode и начни первым!")
            } else {
                LazyColumn(
                    state = listState,
                    modifier = Modifier
                        .fillMaxSize()
                        .focusRequester(listFocus),
                    contentPadding = PaddingValues(vertical = 16.dp),
                ) {
                    items(state.messages, key = { it.id }) { message ->
                        MessageRow(
                            message = message,
                            mine = message.senderId == myUid,
                            myUid = myUid,
                            reactionEmoji = REACTIONS,
                            onReact = { onReact(message.id, it) },
                        )
                    }
                }
            }
        }

        // ------------------------------------------------------------ «печатает»
        if (state.typingName != null) {
            Text(
                text = "${state.typingName} печатает…",
                color = ChatColors.Muted,
                fontSize = 13.sp,
                modifier = Modifier.padding(start = 40.dp, bottom = 4.dp),
            )
        }

        // ------------------------------------------------------------ заготовки
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(ChatColors.Surface)
                .padding(horizontal = 24.dp, vertical = 12.dp),
        ) {
            Text(
                "Быстрые фразы",
                color = ChatColors.Muted,
                fontSize = 12.sp,
                modifier = Modifier.padding(bottom = 8.dp),
            )

            // Три строки по четыре заготовки — удобно обходить пультом.
            QUICK_PHRASES.chunked(4).forEachIndexed { rowIndex, chunk ->
                Row(
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.padding(bottom = 8.dp),
                ) {
                    chunk.forEachIndexed { i, phrase ->
                        val thisRequester = if (rowIndex == 0 && i == 0) quickPhraseFocus else null
                        Button(
                            onClick = { onSend(phrase) },
                            modifier = if (thisRequester != null) {
                                Modifier.focusRequester(thisRequester)
                            } else {
                                Modifier
                            },
                            shape = ButtonDefaults.shape(MaterialTheme.shapes.medium),
                            colors = ButtonDefaults.colors(
                                containerColor = ChatColors.SurfaceHigh,
                                contentColor = ChatColors.Text,
                                focusedContainerColor = ChatColors.Accent,
                                focusedContentColor = Color.White,
                            ),
                            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
                        ) {
                            Text(phrase, fontSize = 15.sp, maxLines = 1)
                        }
                    }
                }
            }

            // -------------------------------------------------- поле ввода
            if (inputOpen) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    OutlinedTextField(
                        value = draft,
                        onValueChange = { value ->
                            draft = value.take(500)
                            onTyping(true)
                        },
                        singleLine = true,
                        textStyle = TextStyle(fontSize = 20.sp, color = ChatColors.Text),
                        placeholder = { Text("Текст сообщения…", fontSize = 18.sp) },
                        modifier = Modifier
                            .weight(1f)
                            .focusRequester(inputFocus),
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                        keyboardActions = KeyboardActions(
                            onSend = {
                                if (draft.isNotBlank()) {
                                    onSend(draft)
                                    draft = ""
                                    onTyping(false)
                                }
                            },
                        ),
                    )
                    Spacer(Modifier.width(12.dp))
                    Button(
                        onClick = {
                            if (draft.isNotBlank()) {
                                onSend(draft)
                                draft = ""
                                onTyping(false)
                                listFocus.requestFocus()
                            }
                        },
                        shape = ButtonDefaults.shape(MaterialTheme.shapes.medium),
                        colors = ButtonDefaults.colors(
                            containerColor = ChatColors.Accent,
                            contentColor = Color.White,
                            focusedContainerColor = ChatColors.Accent2,
                            focusedContentColor = Color.White,
                        ),
                        contentPadding = PaddingValues(horizontal = 22.dp, vertical = 14.dp),
                    ) {
                        Text("Отправить ➤", fontSize = 16.sp)
                    }
                    Spacer(Modifier.width(12.dp))
                    Button(
                        onClick = {
                            inputOpen = false
                            onTyping(false)
                        },
                        shape = ButtonDefaults.shape(MaterialTheme.shapes.medium),
                        colors = ButtonDefaults.colors(
                            containerColor = ChatColors.SurfaceHigh,
                            contentColor = ChatColors.Text,
                            focusedContainerColor = ChatColors.Panel,
                            focusedContentColor = ChatColors.Text,
                        ),
                        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
                    ) {
                        Text("Скрыть", fontSize = 15.sp)
                    }
                }
                LaunchedEffect(Unit) { inputFocus.requestFocus() }
            } else {
                Button(
                    onClick = { inputOpen = true },
                    shape = ButtonDefaults.shape(MaterialTheme.shapes.medium),
                    colors = ButtonDefaults.colors(
                        containerColor = ChatColors.Panel,
                        contentColor = ChatColors.Text,
                        focusedContainerColor = ChatColors.Accent2,
                        focusedContentColor = Color.White,
                    ),
                    contentPadding = PaddingValues(horizontal = 18.dp, vertical = 12.dp),
                ) {
                    Text("✏️  Написать своё", fontSize = 16.sp)
                }
            }
        }
    }
}
