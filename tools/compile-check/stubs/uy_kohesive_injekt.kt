@file:Suppress("unused", "UNUSED_PARAMETER")

package uy.kohesive.injekt

open class InjektScope

object Injekt : InjektScope()

fun <T : Any> injectLazy(): Lazy<T> = lazy { throw UnsupportedOperationException() }
