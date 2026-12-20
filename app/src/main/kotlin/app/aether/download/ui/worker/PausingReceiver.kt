package app.aether.download.ui.worker

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import androidx.core.content.ContextCompat
import android.os.PatternMatcher
import androidx.core.app.PendingIntentCompat
import androidx.core.net.toUri
import app.aether.core.util.ext.toUUIDOrNull
import java.util.UUID

class PausingReceiver(
	private val id: UUID,
	private val pausingHandle: PausingHandle,
) : BroadcastReceiver() {

	override fun onReceive(context: Context, intent: Intent?) {
		val receivedIntent = intent ?: return
		val uuid = receivedIntent.getStringExtra(EXTRA_UUID)?.toUUIDOrNull()
		if (uuid != id) return
		applyAction(receivedIntent.action)
	}

	private fun applyAction(action: String?) {
		when (action) {
			ACTION_RESUME -> pausingHandle.resume()
			ACTION_SKIP -> pausingHandle.skip()
			ACTION_SKIP_ALL -> pausingHandle.skipAll()
			ACTION_PAUSE -> pausingHandle.pause()
		}
	}

	companion object {

		private val actionLock = Any()
		private val activeHandles = HashMap<UUID, PausingHandle>()
		private val pendingActions = HashMap<UUID, String>()

		private const val ACTION_PAUSE = "app.aether.download.PAUSE"
		private const val ACTION_RESUME = "app.aether.download.RESUME"
		private const val ACTION_SKIP = "app.aether.download.SKIP"
		private const val ACTION_SKIP_ALL = "app.aether.download.SKIP_ALL"
		private const val EXTRA_UUID = "uuid"
		private const val SCHEME = "workuid"

		fun register(context: Context, id: UUID, handle: PausingHandle): PausingReceiver {
			val receiver = PausingReceiver(id, handle)
			synchronized(actionLock) { activeHandles[id] = handle }
			try {
				ContextCompat.registerReceiver(
					context,
					receiver,
					createIntentFilter(id),
					ContextCompat.RECEIVER_NOT_EXPORTED,
				)
			} catch (error: Throwable) {
				synchronized(actionLock) { if (activeHandles[id] === handle) activeHandles.remove(id) }
				throw error
			}
			synchronized(actionLock) { pendingActions.remove(id) }?.let(receiver::applyAction)
			return receiver
		}

		fun unregister(context: Context, receiver: PausingReceiver) {
			synchronized(actionLock) {
				activeHandles.remove(receiver.id, receiver.pausingHandle)
				pendingActions.remove(receiver.id)
			}
			context.unregisterReceiver(receiver)
		}

		fun clearPending(ids: Collection<UUID>) {
			synchronized(actionLock) { ids.forEach(pendingActions::remove) }
		}

		private fun request(id: UUID, action: String) {
			val handle = synchronized(actionLock) {
				activeHandles[id].also { if (it == null) pendingActions[id] = action }
			}
			handle?.let { PausingReceiver(id, it).applyAction(action) }
		}

		// In-process controls update the coroutine handle directly; the notification intents still
		// use the registered BroadcastReceiver. Avoid double-applying actions via a second broadcast.
		fun requestPause(@Suppress("UNUSED_PARAMETER") context: Context, id: UUID) = request(id, ACTION_PAUSE)
		fun requestResume(@Suppress("UNUSED_PARAMETER") context: Context, id: UUID) = request(id, ACTION_RESUME)
		fun requestSkip(@Suppress("UNUSED_PARAMETER") context: Context, id: UUID) = request(id, ACTION_SKIP)
		fun requestSkipAll(@Suppress("UNUSED_PARAMETER") context: Context, id: UUID) = request(id, ACTION_SKIP_ALL)

		fun createIntentFilter(id: UUID) = IntentFilter().apply {
			addAction(ACTION_PAUSE)
			addAction(ACTION_RESUME)
			addAction(ACTION_SKIP)
			addAction(ACTION_SKIP_ALL)
			addDataScheme(SCHEME)
			addDataPath(id.toString(), PatternMatcher.PATTERN_LITERAL)
		}

		fun getPauseIntent(context: Context, id: UUID) = createIntent(context, id, ACTION_PAUSE)

		fun getResumeIntent(context: Context, id: UUID) = createIntent(context, id, ACTION_RESUME)

		fun getSkipIntent(context: Context, id: UUID) = createIntent(context, id, ACTION_SKIP)

		fun getSkipAllIntent(context: Context, id: UUID) = createIntent(context, id, ACTION_SKIP_ALL)

		fun createPausePendingIntent(context: Context, id: UUID) = PendingIntentCompat.getBroadcast(
			context,
			0,
			getPauseIntent(context, id),
			0,
			false,
		)

		fun createResumePendingIntent(context: Context, id: UUID) =
			PendingIntentCompat.getBroadcast(
				context,
				0,
				getResumeIntent(context, id),
				0,
				false,
			)

		fun createSkipPendingIntent(context: Context, id: UUID) =
			PendingIntentCompat.getBroadcast(
				context,
				0,
				getSkipIntent(context, id),
				0,
				false,
			)

		private fun createIntent(context: Context, id: UUID, action: String) = Intent(action)
			.setData("$SCHEME://$id".toUri())
			.setPackage(context.packageName)
			.putExtra(EXTRA_UUID, id.toString())
	}
}
