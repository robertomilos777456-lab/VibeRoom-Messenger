package com.example.tvchat.net

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ServerUrlTest {

    @Test
    fun convertsHttpsToWss() {
        val url = ServerUrl.build("https://tvchat.example.workers.dev", "ABC123", "Телек", Role.TV, "u1")
        assertEquals(
            "wss://tvchat.example.workers.dev/ws?code=ABC123&name=%D0%A2%D0%B5%D0%BB%D0%B5%D0%BA&role=tv&uid=u1",
            url,
        )
    }

    @Test
    fun convertsHttpToWs() {
        val url = ServerUrl.build("http://192.168.1.10:8787", "ROOM", "x", Role.PHONE, "u2")
        assertEquals("ws://192.168.1.10:8787/ws?code=ROOM&name=x&role=phone&uid=u2", url)
    }

    @Test
    fun keepsExistingWsPath() {
        val url = ServerUrl.build("wss://example.com/ws", "R", "n", Role.TV, "u")
        assertEquals("wss://example.com/ws?code=R&name=n&role=tv&uid=u", url)
    }

    @Test
    fun addsSchemeWhenMissing() {
        val url = ServerUrl.build("example.com", "R", "n", Role.TV, "u")
        assertEquals("wss://example.com/ws?code=R&name=n&role=tv&uid=u", url)
    }

    @Test
    fun emptyServerGivesNull() {
        assertNull(ServerUrl.build("   ", "R", "n", Role.TV, "u"))
    }

    @Test
    fun specialCharsEncoded() {
        val url = ServerUrl.build("https://e.com", "R", "a b&c", Role.TV, "u")
        assertEquals("wss://e.com/ws?code=R&name=a%20b%26c&role=tv&uid=u", url)
    }
}
