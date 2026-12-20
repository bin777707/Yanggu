package app.aether.core.util

interface CloseableSequence<T> : Sequence<T>, AutoCloseable
