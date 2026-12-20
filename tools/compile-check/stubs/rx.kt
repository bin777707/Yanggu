@file:Suppress("unused", "UNUSED_PARAMETER")

package rx

fun interface OnSubscribe<T> {
    fun call(subscriber: Subscriber<in T>)
}

open class Observable<T> {
    fun subscribe(onNext: (T) -> Unit): Subscription = throw UnsupportedOperationException()
    fun subscribe(onNext: (T) -> Unit, onError: (Throwable) -> Unit): Subscription =
        throw UnsupportedOperationException()
    fun subscribe(subscriber: Subscriber<in T>): Subscription = throw UnsupportedOperationException()
    fun first(): Observable<T> = throw UnsupportedOperationException()
    fun <R> map(transform: (T) -> R): Observable<R> = throw UnsupportedOperationException()
    fun <R> flatMap(transform: (T) -> Observable<R>): Observable<R> = throw UnsupportedOperationException()
    fun doOnNext(action: (T) -> Unit): Observable<T> = throw UnsupportedOperationException()
    fun doOnError(action: (Throwable) -> Unit): Observable<T> = throw UnsupportedOperationException()
    fun subscribeOn(scheduler: Scheduler): Observable<T> = throw UnsupportedOperationException()
    fun observeOn(scheduler: Scheduler): Observable<T> = throw UnsupportedOperationException()
    fun toSingle(): Single<T> = throw UnsupportedOperationException()

    companion object {
        @JvmStatic
        fun <T> unsafeCreate(f: OnSubscribe<T>): Observable<T> = throw UnsupportedOperationException()

        @JvmStatic
        fun <T> just(value: T): Observable<T> = throw UnsupportedOperationException()

        @JvmStatic
        fun <T> empty(): Observable<T> = throw UnsupportedOperationException()

        @JvmStatic
        fun <T> error(error: Throwable): Observable<T> = throw UnsupportedOperationException()
    }
}

open class Single<T> {
    fun subscribe(onNext: (T) -> Unit): Subscription = throw UnsupportedOperationException()
    fun subscribe(onNext: (T) -> Unit, onError: (Throwable) -> Unit): Subscription =
        throw UnsupportedOperationException()
    fun <R> map(transform: (T) -> R): Single<R> = throw UnsupportedOperationException()
    fun toObservable(): Observable<T> = throw UnsupportedOperationException()

    companion object {
        @JvmStatic
        fun <T> just(value: T): Single<T> = throw UnsupportedOperationException()
    }
}

abstract class Scheduler
