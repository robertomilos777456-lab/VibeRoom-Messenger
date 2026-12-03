package com.example.tvchat.net

import android.util.Log
import com.example.tvchat.protocol.Message
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit
import kotlin.math.min

/** Всё, что соединение сообщает наружу. */
sealed interface ChatEvent {
    data class State(val value: ConnectionState) : ChatEvent
    data class Welcome(
        val you: Participant,
        val participants: List<Participant>,
        val history: List<Message>,
    ) : ChatEvent
    data class Presence(val participants: List<Participant>) : ChatEvent
    data class NewMessage(val message: Message) : ChatEvent
    data class Reaction(
        val messageId: String,
        val userId: String,
        val reaction: String?,
        val action: String,
    ) : ChatEvent
    data class Typing(val userId: String, val name: String, val active: Boolean) : ChatEvent
    data class Error(val code: String) : ChatEvent
}

/**
 * WebSocket-соединение с сервером.
 *
 * Живёт в ViewModel и переподключается сам с нарастающей паузой.
 * OkHttp и его потоки — единственный примитив, который нормально работает
 * и на ТВ, и на старых Android.
 */
class ChatConnection(
    private val serverUrl: String,
    private val room: String,
    private val name: String,
    private val uid: String,
    private val role: Role,
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private val _events = Channel<ChatEvent>(capacity = Channel.BUFFERED)
    val events: Flow<ChatEvent> = _events.receiveAsFlow()

    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .writeTimeout(15, TimeUnit.SECONDS)
        .pingInterval(30, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build()

    private var webSocket: WebSocket? = null
    private var closed = false
    private var attempt = 0
    private var currentName = name

    private val wsUrl: String?
        get() = ServerUrl.build(serverUrl, room, currentName, role, uid)

    fun start() {
        scope.launch { connectLoop() }
    }

    private suspend fun connectLoop() {
        while (!closed && scope.isActive) {
            _events.send(
                ChatEvent.State(
                    if (attempt == 0) ConnectionState.CONNECTING else ConnectionState.RECONNECTING,
                ),
            )
            attempt += 1
            tryConnect()
            if (!closed) {
                val backoff = min(1000L shl min(attempt, 4), 15000L)
                delay(backoff)
            }
        }
    }

    /**
     * Открывает одно соединение и блокируется до его закрытия.
     * Переподключением занимается connectLoop().
     */
    private suspend fun tryConnect() {
        val url = wsUrl ?: run {
            _events.send(ChatEvent.Error("bad-server-url"))
            return
        }

        val closedSignal = Channel<Unit>(capacity = 1)

        val request = try {
            Request.Builder().url(url).build()
        } catch (e: Exception) {
            Log.e(TAG, "bad url: $url", e)
            _events.send(ChatEvent.Error("bad-server-url"))
            return
        }

        val listener = object : WebSocketListener() {
            override fun onOpen(ws: WebSocket, response: Response) {
                Log.i(TAG, "connected to $url")
                attempt = 0
                _events.trySend(ChatEvent.State(ConnectionState.CONNECTED))
            }

            override fun onMessage(ws: WebSocket, text: String) {
                parseAndEmit(text)
            }

            override fun onFailure(ws: WebSocket, t: Throwable, response: Response?) {
                Log.w(TAG, "ws failure: ${t.message}")
                _events.trySend(ChatEvent.State(ConnectionState.RECONNECTING))
                closedSignal.trySend(Unit)
            }

            override fun onClosed(ws: WebSocket, code: Int, reason: String) {
                Log.i(TAG, "ws closed: $code $reason")
                _events.trySend(
                    ChatEvent.State(if (closed) ConnectionState.CLOSED else ConnectionState.RECONNECTING),
                )
                closedSignal.trySend(Unit)
            }
        }

        webSocket = client.newWebSocket(request, listener)

        // Ждём закрытия (или остановки), попутно шлём heartbeat.
        while (!closed) {
            val result = kotlinx.coroutines.withTimeoutOrNull(25_000L) { closedSignal.receive() }
            if (result != null) break
            webSocket?.send("""{"type":"ping"}""")
        }
        webSocket = null
    }

    private fun parseAndEmit(text: String) {
        val json = try {
            JSONObject(text)
        } catch (e: Exception) {
            return
        }
        when (json.optString("type")) {
            "welcome" -> {
                val you = json.optJSONObject("you")?.let { p(it) } ?: return
                val participants = parseParticipants(json.optJSONArray("participants"))
                val history = parseHistory(json.optJSONArray("history"))
                _events.trySend(ChatEvent.Welcome(you, participants, history))
            }

            "presence" -> {
                _events.trySend(ChatEvent.Presence(parseParticipants(json.optJSONArray("participants"))))
            }

            "message" -> {
                val m = json.optJSONObject("message") ?: return
                _events.trySend(ChatEvent.NewMessage(parseMessage(m)))
            }

            "reaction" -> {
                _events.trySend(
                    ChatEvent.Reaction(
                        messageId = json.optString("id"),
                        userId = json.optString("userId"),
                        reaction = if (json.isNull("reaction")) null else json.optString("reaction"),
                        action = json.optString("action"),
                    ),
                )
            }

            "typing" -> {
                _events.trySend(
                    ChatEvent.Typing(
                        userId = json.optString("userId"),
                        name = json.optString("name"),
                        active = json.optBoolean("active"),
                    ),
                )
            }

            "error" -> {
                _events.trySend(ChatEvent.Error(json.optString("error")))
            }

            "pong" -> Unit
        }
    }

    private fun p(o: JSONObject) = Participant(
        id = o.optString("id"),
        name = o.optString("name"),
        role = o.optString("role"),
    )

    private fun parseParticipants(arr: JSONArray?): List<Participant> {
        if (arr == null) return emptyList()
        val out = ArrayList<Participant>(arr.length())
        for (i in 0 until arr.length()) {
            arr.optJSONObject(i)?.let { out.add(p(it)) }
        }
        return out
    }

    private fun parseReactions(arr: JSONArray?): List<ChatReaction> {
        if (arr == null) return emptyList()
        val out = ArrayList<ChatReaction>(arr.length())
        for (i in 0 until arr.length()) {
            arr.optJSONObject(i)?.let {
                out.add(ChatReaction(it.optString("userId"), it.optString("reaction")))
            }
        }
        return out
    }

    private fun parseMessage(o: JSONObject) = Message(
        id = o.optString("id"),
        senderId = o.optString("senderId"),
        senderName = o.optString("senderName"),
        role = o.optString("role"),
        text = o.optString("text"),
        createdAt = o.optLong("createdAt"),
        reactions = parseReactions(o.optJSONArray("reactions")),
    )

    private fun parseHistory(arr: JSONArray?): List<Message> {
        if (arr == null) return emptyList()
        val out = ArrayList<Message>(arr.length())
        for (i in 0 until arr.length()) {
            arr.optJSONObject(i)?.let { out.add(parseMessage(it)) }
        }
        return out
    }

    // ------------------------------------------------------------- отправка

    fun sendRaw(payload: String): Boolean {
        val ws = webSocket ?: return false
        return ws.send(payload)
    }

    fun sendChat(text: String): Boolean =
        sendRaw(JSONObject().put("type", "chat").put("text", text).toString())

    fun sendReaction(messageId: String, reaction: String): Boolean =
        sendRaw(JSONObject().put("type", "react").put("id", messageId).put("reaction", reaction).toString())

    fun sendTyping(active: Boolean): Boolean =
        sendRaw(JSONObject().put("type", "typing").put("active", active).toString())

    fun rename(newName: String) {
        currentName = newName
        sendRaw(JSONObject().put("type", "hello").put("name", newName).toString())
    }

    fun close() {
        closed = true
        try {
            webSocket?.close(1000, "bye")
        } catch (_: Exception) {
        }
        webSocket = null
        scope.cancel()
        _events.trySend(ChatEvent.State(ConnectionState.CLOSED))
    }

    companion object {
        private const val TAG = "ChatConnection"
    }
}
