@file:Suppress("UnusedReceiverParameter")

package app.aether.core.util.ext

@Suppress("NOTHING_TO_INLINE")
inline fun Throwable.printStackTraceDebug() = Unit

fun assertNotInMainThread() = Unit
