@file:Suppress("unused", "UNUSED_PARAMETER")

package kotlinx.coroutines.flow

interface StateFlow<out T> {
    val value: T
}

class MutableStateFlow<T>(initial: T) : StateFlow<T> {
    override var value: T = initial
}

fun <T> MutableStateFlow<T>.asStateFlow(): StateFlow<T> = this
