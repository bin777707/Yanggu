@file:Suppress("unused", "UNUSED_PARAMETER")

package uy.kohesive.injekt.api

import uy.kohesive.injekt.InjektScope

inline fun <reified T : Any> InjektScope.get(): T = throw UnsupportedOperationException()

inline fun <reified T : Any> uy.kohesive.injekt.InjektScope.addSingletonFactory(noinline factory: () -> T) {}
