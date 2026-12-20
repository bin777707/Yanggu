@file:Suppress("unused", "UNUSED_PARAMETER")

package kotlinx.coroutines

import kotlin.coroutines.Continuation
import kotlin.coroutines.CoroutineContext
import kotlin.coroutines.EmptyCoroutineContext

@RequiresOptIn(level = RequiresOptIn.Level.ERROR)
annotation class InternalCoroutinesApi

interface DisposableHandle {
    fun dispose()
}

interface Job : kotlin.coroutines.CoroutineContext.Element {
    fun invokeOnCompletion(
        onCancelling: Boolean = false,
        handler: (cause: Throwable?) -> Unit,
    ): DisposableHandle

    companion object Key : kotlin.coroutines.CoroutineContext.Key<Job>
}

interface CoroutineScope {
    val coroutineContext: CoroutineContext
}

interface Deferred<out T> {
    suspend fun await(): T
}

interface CancellableContinuation<in T> : Continuation<T> {
    fun invokeOnCancellation(handler: (cause: Throwable?) -> Unit)
}

suspend fun currentCoroutineContext(): CoroutineContext = EmptyCoroutineContext

suspend fun <T> supervisorScope(block: suspend CoroutineScope.() -> T): T = throw UnsupportedOperationException()

fun <T> CoroutineScope.async(
    context: CoroutineContext = EmptyCoroutineContext,
    block: suspend CoroutineScope.() -> T,
): Deferred<T> = throw UnsupportedOperationException()

fun CoroutineScope.launch(
    context: CoroutineContext = EmptyCoroutineContext,
    block: suspend CoroutineScope.() -> Unit,
): Job = throw UnsupportedOperationException()

suspend fun <T> withContext(
    context: CoroutineContext,
    block: suspend CoroutineScope.() -> T,
): T = throw UnsupportedOperationException()

suspend fun <T> suspendCancellableCoroutine(block: (CancellableContinuation<T>) -> Unit): T =
    throw UnsupportedOperationException()

fun <T> runBlocking(
    context: CoroutineContext = EmptyCoroutineContext,
    block: suspend CoroutineScope.() -> T,
): T = throw UnsupportedOperationException()
