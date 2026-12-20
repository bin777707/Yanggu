@file:Suppress("unused", "UNUSED_PARAMETER")

package kotlinx.coroutines.sync

class Mutex(locked: Boolean = false) {
    suspend fun lock(owner: Any? = null) {}
    fun unlock(owner: Any? = null) {}
    fun tryLock(owner: Any? = null): Boolean = true
    val isLocked: Boolean get() = false
}

suspend inline fun <T> Mutex.withLock(owner: Any? = null, action: () -> T): T {
    lock(owner)
    try {
        return action()
    } finally {
        unlock(owner)
    }
}
