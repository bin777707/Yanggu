@file:Suppress("unused", "UNUSED_PARAMETER")

package okio

interface Source {
    fun read(sink: Buffer, byteCount: Long): Long
    fun close()
}

interface Sink {
    fun write(source: Buffer, byteCount: Long)
    fun close()
}

interface BufferedSource : Source {
    fun buffer(): Buffer
    fun request(byteCount: Long): Boolean
    fun exhausted(): Boolean
}

open class Buffer : BufferedSource {
    override fun read(sink: Buffer, byteCount: Long): Long = -1L
    override fun close() {}
    override fun buffer(): Buffer = this
    override fun request(byteCount: Long): Boolean = false
    override fun exhausted(): Boolean = true
    fun size(): Long = 0
}

open class ForwardingSource(delegate: Source) : Source {
    override fun read(sink: Buffer, byteCount: Long): Long = -1L
    override fun close() {}
}

fun Source.buffer(): BufferedSource = throw UnsupportedOperationException()
