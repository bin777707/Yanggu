@file:Suppress("unused", "UNUSED_PARAMETER")

package rx.schedulers

import rx.Scheduler

object Schedulers {
    @JvmStatic fun io(): Scheduler = throw UnsupportedOperationException()
    @JvmStatic fun computation(): Scheduler = throw UnsupportedOperationException()
    @JvmStatic fun newThread(): Scheduler = throw UnsupportedOperationException()
    @JvmStatic fun immediate(): Scheduler = throw UnsupportedOperationException()
}
