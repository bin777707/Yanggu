@file:Suppress("unused", "UNUSED_PARAMETER")

package okhttp3

import okio.BufferedSource
import java.io.IOException
import java.util.concurrent.TimeUnit

open class OkHttpClient {
    open fun newCall(request: Request): Call = throw UnsupportedOperationException()
    open fun newBuilder(): Builder = Builder()

    open class Builder {
        open fun cache(cache: Cache?): Builder = this
        open fun addInterceptor(interceptor: Interceptor): Builder = this
        open fun addNetworkInterceptor(interceptor: Interceptor): Builder = this
        open fun cookieJar(cookieJar: CookieJar): Builder = this
        open fun connectTimeout(timeout: Long, unit: TimeUnit): Builder = this
        open fun readTimeout(timeout: Long, unit: TimeUnit): Builder = this
        open fun writeTimeout(timeout: Long, unit: TimeUnit): Builder = this
        open fun callTimeout(timeout: Long, unit: TimeUnit): Builder = this
        open fun followRedirects(follow: Boolean): Builder = this
        open fun followSslRedirects(follow: Boolean): Builder = this
        open fun build(): OkHttpClient = OkHttpClient()
    }
}

open class Cache
interface CookieJar

interface Call {
    fun request(): Request
    fun execute(): Response
    fun enqueue(responseCallback: Callback)
    fun cancel()
    fun clone(): Call
    fun isExecuted(): Boolean
    fun isCanceled(): Boolean
}

interface Callback {
    fun onResponse(call: Call, response: Response)
    fun onFailure(call: Call, e: IOException)
}

fun interface Interceptor {
    fun intercept(chain: Chain): Response

    interface Chain {
        fun request(): Request
        fun call(): Call
        fun proceed(request: Request): Response
    }
}

open class Request {
    open val url: HttpUrl = HttpUrl()
    open val method: String = "GET"
    open val body: RequestBody? = null
    open val headers: Headers = Headers()

    open fun header(name: String): String? = null
    open fun headers(name: String): List<String> = emptyList()
    open fun newBuilder(): Builder = Builder()

    open class Builder {
        open fun url(url: String): Builder = this
        open fun url(url: HttpUrl): Builder = this
        open fun header(name: String, value: String): Builder = this
        open fun addHeader(name: String, value: String): Builder = this
        open fun removeHeader(name: String): Builder = this
        open fun headers(headers: Headers): Builder = this
        open fun cacheControl(cacheControl: CacheControl): Builder = this
        open fun method(method: String, body: RequestBody?): Builder = this
        open fun get(): Builder = this
        open fun head(): Builder = this
        open fun post(body: RequestBody): Builder = this
        open fun put(body: RequestBody): Builder = this
        open fun patch(body: RequestBody): Builder = this
        open fun delete(body: RequestBody? = null): Builder = this
        open fun build(): Request = Request()
    }
}

open class Response : java.io.Closeable {
    open val code: Int = 200
    open val message: String = ""
    open val body: ResponseBody = ResponseBody()
    open val request: Request = Request()
    open val headers: Headers = Headers()
    open val priorResponse: Response? = null
    open val networkResponse: Response? = null
    open val cacheResponse: Response? = null
    open val isSuccessful: Boolean get() = code in 200..299

    open fun header(name: String): String? = null
    open fun newBuilder(): Builder = Builder()
    override fun close() {}

    open class Builder {
        open fun body(body: ResponseBody): Builder = this
        open fun code(code: Int): Builder = this
        open fun message(message: String): Builder = this
        open fun request(request: Request): Builder = this
        open fun header(name: String, value: String): Builder = this
        open fun addHeader(name: String, value: String): Builder = this
        open fun build(): Response = Response()
    }
}

open class ResponseBody {
    open fun contentType(): MediaType? = null
    open fun contentLength(): Long = -1L
    open fun source(): BufferedSource = throw UnsupportedOperationException()
    open fun string(): String = throw UnsupportedOperationException()
    open fun bytes(): ByteArray = throw UnsupportedOperationException()
    open fun close() {}
}

open class MediaType {
    open fun type(): String = "*/*"
    open fun subtype(): String = "*"

    companion object {
        @JvmStatic
        fun parse(string: String): MediaType? = null
    }
}

open class RequestBody {
    open fun contentType(): MediaType? = null
    open fun contentLength(): Long = -1L

    companion object {
        @JvmStatic
        fun create(contentType: MediaType?, content: String): RequestBody = RequestBody()
    }
}

open class FormBody : RequestBody() {
    open class Builder {
        open fun add(name: String, value: String): Builder = this
        open fun addEncoded(name: String, value: String): Builder = this
        open fun build(): FormBody = FormBody()
    }
}

open class Headers {
    open fun get(name: String): String? = null
    open fun values(name: String): List<String> = emptyList()
    open fun size(): Int = 0
    open fun name(index: Int): String = ""
    open fun value(index: Int): String = ""
    open fun newBuilder(): Builder = Builder()

    open class Builder {
        open fun add(name: String, value: String): Builder = this
        open fun addAll(headers: Headers): Builder = this
        open fun set(name: String, value: String): Builder = this
        open fun removeAll(name: String): Builder = this
        open fun build(): Headers = Headers()
    }

    companion object {
        @JvmStatic
        fun of(vararg namesAndValues: String): Headers = Headers()
    }
}

open class CacheControl {
    open class Builder {
        open fun maxAge(maxAge: Long, timeUnit: TimeUnit): Builder = this
        open fun maxAge(maxAge: kotlin.time.Duration): Builder = this
        open fun noCache(): Builder = this
        open fun noStore(): Builder = this
        open fun build(): CacheControl = CacheControl()
    }

    companion object {
        @JvmField val FORCE_NETWORK: CacheControl = CacheControl()
        @JvmField val FORCE_CACHE: CacheControl = CacheControl()
    }
}

open class HttpUrl {
    open val host: String = ""
    open val encodedPath: String = "/"
    open val pathSegments: List<String> = emptyList()
    open val query: String? = null
    open val queryParameterNames: Set<String> = emptySet()

    open fun queryParameter(name: String): String? = null
    open fun newBuilder(): Builder? = null
    open fun resolve(link: String): HttpUrl? = null

    open class Builder

    companion object {
        fun String.toHttpUrl(): HttpUrl = HttpUrl()
        fun String.toHttpUrlOrNull(): HttpUrl? = null

        @JvmStatic
        fun parse(url: String): HttpUrl? = null

        @JvmStatic
        fun get(url: String): HttpUrl = HttpUrl()
    }
}
