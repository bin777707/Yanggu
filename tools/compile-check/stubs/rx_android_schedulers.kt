@file:Suppress("unused", "UNUSED_PARAMETER")

package rx.android.schedulers

import rx.Scheduler

object AndroidSchedulers {
    @JvmStatic fun mainThread(): Scheduler = throw UnsupportedOperationException()
}
