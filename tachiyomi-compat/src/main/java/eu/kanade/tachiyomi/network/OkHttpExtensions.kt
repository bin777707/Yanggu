package eu.kanade.tachiyomi.network

/*
 * Adapted from Mihon `core/common/src/main/kotlin/eu/kanade/tachiyomi/network/OkHttpExtensions.kt`.
 * Mihon's `Response.parseAs()` Json helpers are omitted (they need experimental
 * context receivers and are not required by the extensions-lib surface).
 *
 * Adaptations: `kotlin.concurrent.atomics.AtomicLong` (experimental) is replaced
 * with `java.util.concurrent.atomic.AtomicLong`.
 */

import kotlinx.coroutines.suspendCancellableCoroutine
import okhttp3.Call
import okhttp3.Callback
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import rx.Observable
import rx.Subscription
import rx.android.schedulers.AndroidSchedulers
import rx.schedulers.Schedulers
import java.io.IOException
import java.util.concurrent.atomic.AtomicLong
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

fun Call.asObservable(): Observable<Response> {
    return Observable.unsafeCreate { subscriber ->
        val call = clone()

        subscriber.add(object : Subscription {
            val terminated = AtomicLong(0L)

            override fun isUnsubscribed(): Boolean = terminated.get() != 0L

            override fun unsubscribe() {
                if (terminated.compareAndSet(0L, 1L)) {
                    call.cancel()
                }
            }
        })

        call.enqueue(
            object : Callback {
                override fun onResponse(call: Call, response: Response) {
                    if (subscriber.isUnsubscribed.not()) {
                        subscriber.onNext(response)
                    }
                    subscriber.onCompleted()
                }

                override fun onFailure(call: Call, e: IOException) {
                    if (subscriber.isUnsubscribed.not()) {
                        subscriber.onError(e)
                    }
                }
            },
        )
    }
}

fun Call.asObservableSuccess(): Observable<Response> {
    return asObservable().doOnNext { response ->
        if (!response.isSuccessful) {
            throw HttpException(response.code)
        }
    }
}

suspend fun Call.await(): Response {
    return suspendCancellableCoroutine { continuation ->
        enqueue(
            object : Callback {
                override fun onResponse(call: Call, response: Response) {
                    continuation.resume(response)
                }

                override fun onFailure(call: Call, e: IOException) {
                    continuation.resumeWithException(e)
                }
            },
        )

        continuation.invokeOnCancellation {
            try {
                cancel()
            } catch (_: Exception) {
            }
        }
    }
}

suspend fun Call.awaitSuccess(): Response {
    val response = await()
    if (!response.isSuccessful) {
        throw HttpException(response.code)
    }
    return response
}

/**
 * Executes this request lazily with a listener of the download progress, while
 * avoiding to consume the response body cache.
 *
 * Ported from Mihon `core/common/.../network/OkHttpExtensions.kt`.
 */
fun OkHttpClient.newCachelessCallWithProgress(
    request: Request,
    listener: ProgressListener,
    existingSize: Long = 0L,
): Call {
    val progressClient = newBuilder()
        .cache(null)
        .addNetworkInterceptor { chain ->
            val req = chain.request()
                .newBuilder()
                .apply {
                    if (existingSize > 0 && request.header("Range") == null) {
                        header("Range", "bytes=$existingSize-")
                    }
                }
                .build()

            val originalResponse = chain.proceed(req)
            val actualExistingSize = if (originalResponse.code == 206) existingSize else 0L
            originalResponse.newBuilder()
                .body(ProgressResponseBody(originalResponse.body, listener, actualExistingSize))
                .build()
        }
        .build()

    return progressClient.newCall(request)
}
