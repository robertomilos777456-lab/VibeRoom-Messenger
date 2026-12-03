package com.example.tvchat

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Test
import com.example.tvchat.protocol.maxMessageLength
import com.example.tvchat.protocol.REACTION_IDS
import com.example.tvchat.protocol.REACTIONS
import com.example.tvchat.protocol.QUICK_PHRASES

/** Проверки протокола: значения должны совпадать с server/src/shared.mjs. */
class ProtocolTest {

    @Test
    fun reactionsMatchServer() {
        assertEquals(listOf("like", "lol", "heart", "fire", "wow", "wtf"), REACTION_IDS)
        assertEquals("👍", REACTIONS["like"])
        assertEquals("😂", REACTIONS["lol"])
    }

    @Test
    fun quickPhrasesPresent() {
        assertEquals(12, QUICK_PHRASES.size)
        assertEquals("Привет! 👋", QUICK_PHRASES.first())
    }

    @Test
    fun messageLimit() {
        assertEquals(500, maxMessageLength)
    }

    @Test
    fun everyReactionHasEmoji() {
        for (id in REACTION_IDS) {
            val emoji = REACTIONS[id]
            assertNotNull("reaction $id has no emoji", emoji)
        }
    }
}
