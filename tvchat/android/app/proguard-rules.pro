# Всё, что связано с Compose/org.json/OkHttp — оставляем.
-keep class com.example.tvchat.** { *; }

# Kotlin-сериализация нам не нужна, org.json работает через рефлексию — это ок.

# OkHttp: не предупреждать про optional-зависимости.
-dontwarn okhttp3.internal.platform.**
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**
