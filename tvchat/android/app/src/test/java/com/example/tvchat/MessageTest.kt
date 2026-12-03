package com.example.tvchat

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Test
import com.example.tvchat.protocol.Message
import com.example.tvchat.net.ChatReaction

/** Проверки модели данных, которые не требуют Android. */
class MessageTest {

    @Test
    fun messageFlagsTvSender() {
        val fromTv = Message(
            id = "1",
            senderId = "tv",
            senderName = "Гостиная",
            role = "tv",
            text = "привет",
            createdAt = 0L,
        )
        assertEquals(true, fromTv.isFromTv)
    }

    @Test
    fun messageFlagsPhoneSender() {
        val fromPhone = Message(
            id = "2",
            senderId = "phone",
            senderName = "Друг",
            role = "phone",
            text = "привет",
            createdAt = 0L,
        )
        assertEquals(false, fromPhone.isFromTv)
    }

    @Test
    fun reactionsAttachToMessage() {
        val reactions = listOf(
            ChatReaction(userId = "u1", reaction = "like"),
            ChatReaction(userId = "u2", reaction = "lol"),
        )
        val message = Message(
            id = "3",
            senderId = "u1",
            senderName = "Телек",
            role = "tv",
            text = "x",
            createdAt = 1L,
            reactions = reactions,
        )
        assertEquals(2, message.reactions.size)
        assertNotNull(message.reactions.firstOrNull())
    }
}
