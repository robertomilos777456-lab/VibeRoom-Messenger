package com.example.tvchat.net

/**
 * Чистая логика преобразования адреса сервера в URL WebSocket-эндпоинта.
 * Вынесена отдельно, чтобы покрыть тестами без Android.
 */
object ServerUrl {

    /**
     * @param serverUrl https://host, http://host, wss://host/ws, host
     * @return полный ws(s)://.../ws?... адрес или null, если пусто
     */
    fun build(
        serverUrl: String,
        room: String,
        name: String,
        role: Role,
        uid: String,
    ): String? {
        val base = serverUrl.trim()
        if (base.isEmpty()) return null

        val withScheme = when {
            base.startsWith("https://", ignoreCase = true) -> "wss://" + base.substring(8)
            base.startsWith("http://", ignoreCase = true) -> "ws://" + base.substring(7)
            base.startsWith("wss://", ignoreCase = true) || base.startsWith("ws://", ignoreCase = true) -> base
            else -> "wss://$base"
        }

        val path = if (Regex("/ws(\\?|$)").containsMatchIn(withScheme)) {
            withScheme
        } else {
            withScheme.trimEnd('/') + "/ws"
        }

        val params = "code=$room&name=${enc(name)}&role=${role.wire}&uid=${enc(uid)}"
        return if (path.contains('?')) "$path&$params" else "$path?$params"
    }

    private fun enc(s: String): String =
        java.net.URLEncoder.encode(s, "UTF-8").replace("+", "%20")
}
