package com.example.tvchat.protocol

import com.example.tvchat.net.ChatReaction

/**
 * Протокол чата. Должен совпадать с server/src/shared.mjs.
 *
 * Исходящие (клиент → сервер):
 *   {type:"chat", text}
 *   {type:"react", id, reaction}
 *   {type:"typing", active}
 *   {type:"ping"}
 *
 * Входящие (сервер → клиент):
 *   welcome, presence, message, reaction, typing, error, pong
 */

const val PROTOCOL_VERSION = 1
const val maxMessageLength = 500
const val maxNameLength = 24
const val maxHistory = 200

/** Стабильные id реакций и их эмодзи. */
val REACTIONS: Map<String, String> = linkedMapOf(
    "like" to "👍",
    "lol" to "😂",
    "heart" to "❤️",
    "fire" to "🔥",
    "wow" to "😮",
    "wtf" to "🤔",
)

val REACTION_IDS: List<String> = REACTIONS.keys.toList()

/** Заготовленные фразы для пульта: вводить текст на телеке — боль. */
val QUICK_PHRASES: List<String> = listOf(
    "Привет! 👋",
    "Я не смотрю, пиши позже",
    "Переключи канал 😄",
    "Дай посмотреть!",
    "Что смотришь?",
    "Хороший фильм",
    "Это фигня какая-то",
    "Перезвони",
    "Я на месте",
    "Захвати пива 🤣",
    "Жди, собираюсь",
    "Спокойной ночи 🌙",
)

/** Сообщение в чате. */
data class Message(
    val id: String,
    val senderId: String,
    val senderName: String,
    val role: String,
    val text: String,
    val createdAt: Long,
    val reactions: List<ChatReaction> = emptyList(),
) {
    val isFromTv: Boolean get() = role == "tv"
}
