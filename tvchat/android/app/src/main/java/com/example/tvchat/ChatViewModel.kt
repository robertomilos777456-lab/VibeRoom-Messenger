package com.example.tvchat

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.example.tvchat.net.ChatConnection
import com.example.tvchat.net.ChatEvent
import com.example.tvchat.net.ChatReaction
import com.example.tvchat.net.ChatSettings
import com.example.tvchat.net.ConnectionState
import com.example.tvchat.net.Participant
import com.example.tvchat.net.Role
import com.example.tvchat.protocol.Message
import com.example.tvchat.protocol.REACTIONS
import com.example.tvchat.protocol.REACTION_IDS
import com.example.tvchat.protocol.QUICK_PHRASES
import com.example.tvchat.protocol.maxMessageLength
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.UUID

/** Локальный UI-стейт экрана чата. */
data class ChatUiState(
    val connected: Boolean = false,
    val connectionLabel: String = "подключение…",
    val me: Participant? = null,
    val participants: List<Participant> = emptyList(),
    val messages: List<Message> = emptyList(),
    val typingName: String? = null,
    val error: String? = null,
    val historyLoaded: Boolean = false,
)

class ChatViewModel(app: Application) : AndroidViewModel(app) {

    private val settings = ChatSettings(app)

    private val _state = MutableStateFlow(ChatUiState())
    val state: StateFlow<ChatUiState> = _state.asStateFlow()

    private var connection: ChatConnection? = null
    private val myUid: String = settings.uid ?: UUID.randomUUID().toString().also { settings.uid = it }

    /** Имя телевизора из настроек. */
    val tvName: String
        get() = settings.name.ifBlank { "Мой телевизор" }

    fun updateTvName(name: String) {
        settings.name = name
    }

    /** Подключиться к комнате по коду. Возвращает null, если всё ок, иначе текст ошибки. */
    fun connect(serverUrl: String, roomCode: String, displayName: String): String? {
        val url = serverUrl.trim()
        val code = roomCode.trim().uppercase()
        if (url.isEmpty()) return "Укажи адрес сервера"
        if (!code.matches(Regex("[A-Z0-9]{4,10}"))) return "Код комнаты: 4–10 букв/цифр"
        val name = displayName.trim()
        if (name.isEmpty()) return "Введи имя для телевизора"
        if (name.length > 24) return "Имя слишком длинное"

        settings.serverUrl = url
        settings.roomCode = code
        settings.name = name

        connection?.close()
        val conn = ChatConnection(
            serverUrl = url,
            room = code,
            name = name,
            uid = myUid,
            role = Role.TV,
        )
        connection = conn
        _state.value = ChatUiState()

        viewModelScope.launch {
            conn.events.collect { event -> onEvent(event) }
        }
        conn.start()
        return null
    }

    fun disconnect() {
        connection?.close()
        connection = null
        _state.value = ChatUiState()
    }

    fun sendText(text: String) {
        val trimmed = text.trim()
        if (trimmed.isEmpty()) return
        if (trimmed.length > maxMessageLength) {
            _state.update { it.copy(error = "Слишком длинное сообщение") }
            return
        }
        connection?.sendChat(trimmed)
    }

    fun react(messageId: String, reaction: String) {
        connection?.sendReaction(messageId, reaction)
    }

    fun sendTyping(active: Boolean) {
        connection?.sendTyping(active)
    }

    fun dismissError() {
        _state.update { it.copy(error = null) }
    }

    // ---------------------------------------------------------------- события

    private fun onEvent(event: ChatEvent) {
        when (event) {
            is ChatEvent.State -> {
                val label = when (event.value) {
                    ConnectionState.CONNECTING -> "подключение…"
                    ConnectionState.CONNECTED -> "на связи"
                    ConnectionState.RECONNECTING -> "переподключение…"
                    ConnectionState.CLOSED -> "отключено"
                }
                _state.update {
                    it.copy(
                        connected = event.value == ConnectionState.CONNECTED,
                        connectionLabel = label,
                    )
                }
            }

            is ChatEvent.Welcome -> {
                _state.update {
                    it.copy(
                        me = event.you,
                        participants = event.participants,
                        messages = event.history,
                        historyLoaded = true,
                    )
                }
            }

            is ChatEvent.Presence -> {
                _state.update { it.copy(participants = event.participants) }
            }

            is ChatEvent.NewMessage -> {
                _state.update { st ->
                    if (st.messages.any { it.id == event.message.id }) {
                        st
                    } else {
                        st.copy(messages = st.messages + event.message)
                    }
                }
            }

            is ChatEvent.Reaction -> {
                _state.update { st ->
                    st.copy(
                        messages = st.messages.map { msg ->
                            if (msg.id != event.messageId) {
                                msg
                            } else {
                                val others = msg.reactions.filter { it.userId != event.userId }
                                if (event.reaction == null) msg.copy(reactions = others)
                                else msg.copy(reactions = others + ChatReaction(event.userId, event.reaction))
                            }
                        },
                    )
                }
            }

            is ChatEvent.Typing -> {
                _state.update { st ->
                    if (event.userId == myUid) st
                    else if (event.active) st.copy(typingName = event.name)
                    else st.copy(typingName = null)
                }
            }

            is ChatEvent.Error -> {
                _state.update { it.copy(error = errorText(event.code)) }
            }
        }
    }

    private fun errorText(code: String): String = when (code) {
        "text-empty" -> "Пустое сообщение"
        "text-too-long" -> "Слишком длинное сообщение"
        "message-not-found" -> "Сообщение уже удалено"
        "bad-reaction" -> "Непонятная реакция"
        else -> "Ошибка сервера: $code"
    }

    override fun onCleared() {
        connection?.close()
        super.onCleared()
    }

    companion object {
        val quickPhrases: List<String> get() = QUICK_PHRASES
        val reactionIds: List<String> get() = REACTION_IDS
        val reactions: Map<String, String> get() = REACTIONS
    }
}
