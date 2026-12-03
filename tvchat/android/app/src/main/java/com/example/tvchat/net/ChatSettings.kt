package com.example.tvchat.net

import android.content.Context
import android.content.SharedPreferences
import java.util.UUID

/** Параметры подключения. */
enum class Role(val wire: String) { TV("tv"), PHONE("phone") }

data class Participant(
    val id: String,
    val name: String,
    val role: String,
) {
    val isTv: Boolean get() = role == "tv"
}

/** Реакция пользователя на сообщение. */
data class ChatReaction(val userId: String, val reaction: String)

/** Состояние соединения для показа индикатора. */
enum class ConnectionState { CONNECTING, CONNECTED, RECONNECTING, CLOSED }

/** Настройки, которые переживают перезапуск приложения на телевизоре. */
class ChatSettings(context: Context) {
    private val prefs: SharedPreferences =
        context.getSharedPreferences("tvchat", Context.MODE_PRIVATE)

    var uid: String?
        get() = prefs.getString(KEY_UID, null)
        set(value) = prefs.edit().putString(KEY_UID, value ?: UUID.randomUUID().toString()).apply()

    var serverUrl: String
        get() = prefs.getString(KEY_SERVER, "") ?: ""
        set(value) = prefs.edit().putString(KEY_SERVER, value).apply()

    var roomCode: String
        get() = prefs.getString(KEY_ROOM, "") ?: ""
        set(value) = prefs.edit().putString(KEY_ROOM, value).apply()

    var name: String
        get() = prefs.getString(KEY_NAME, "") ?: ""
        set(value) = prefs.edit().putString(KEY_NAME, value).apply()

    companion object {
        private const val KEY_UID = "uid"
        private const val KEY_SERVER = "serverUrl"
        private const val KEY_ROOM = "roomCode"
        private const val KEY_NAME = "name"
    }
}
