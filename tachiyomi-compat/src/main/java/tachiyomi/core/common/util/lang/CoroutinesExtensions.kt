package tachiyomi.core.common.util.lang

/*
 * Local shim for the small slice of tachiyomi-core used by the Tachiyomi extension ABI
 * (eu.kanade.tachiyomi.source.*). Behavior mirrors tachiyomi-core's awaitSingle helpers.
 */

import kotlinx.coroutines.suspendCancellableCoroutine
import rx.Observable
import rx.Single
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** Await the single emission of this [Observable]. */
suspend fun <T> Observable<T>.awaitSingle(): T = suspendCancellableCoroutine { cont ->
    val done = AtomicBoolean(false)
    val subscription = first().subscribe(
        { value ->
            if (done.compareAndSet(false, true)) {
                cont.resume(value)
            }
        },
        { error ->
            if (done.compareAndSet(false, true)) {
                cont.resumeWithException(error)
            }
        },
    )
    cont.invokeOnCancellation {
        subscription.unsubscribe()
    }
}

/** Await the single emission of this [Single]. */
suspend fun <T> Single<T>.awaitSingle(): T = suspendCancellableCoroutine { cont ->
    val done = AtomicBoolean(false)
    val subscription = subscribe(
        { value ->
            if (done.compareAndSet(false, true)) {
                cont.resume(value)
            }
        },
        { error ->
            if (done.compareAndSet(false, true)) {
                cont.resumeWithException(error)
            }
        },
    )
    cont.invokeOnCancellation {
        subscription.unsubscribe()
    }
}
