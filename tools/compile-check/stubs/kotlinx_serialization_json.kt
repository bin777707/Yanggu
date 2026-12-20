@file:Suppress("unused", "UNUSED_PARAMETER")

package kotlinx.serialization.json

open class JsonElement {
    override fun toString(): String = "{}"
}

class JsonPrimitive(val content: String = "") : JsonElement()

val JsonPrimitive.contentOrNull: String?
    get() = content

class JsonObject(private val map: Map<String, JsonElement> = emptyMap()) : JsonElement() {
    operator fun get(key: String): JsonElement? = map[key]
    operator fun contains(key: String): Boolean = map.containsKey(key)
    val keys: Set<String> get() = map.keys
    val size: Int get() = map.size
    val values: Collection<JsonElement> get() = map.values
    val entries: Set<Map.Entry<String, JsonElement>> get() = map.entries

    companion object
}

class JsonArray(private val items: List<JsonElement> = emptyList()) :
    JsonElement(),
    List<JsonElement> by items

open class Json {
    inline fun <reified T> decodeFromString(string: String): T = throw UnsupportedOperationException()

    open fun parseToJsonElement(string: String): JsonElement = JsonElement()

    companion object Default : Json()
}

class JsonBuilder {
    var ignoreUnknownKeys: Boolean = false
    var isLenient: Boolean = false
    var encodeDefaults: Boolean = false
    var coerceInputValues: Boolean = false
}

fun Json(from: JsonBuilder.() -> Unit): Json = Json()
