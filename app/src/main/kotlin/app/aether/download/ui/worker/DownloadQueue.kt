package app.aether.download.ui.worker

import android.content.Context
import androidx.core.content.edit
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequest
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.WorkManager
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.guava.await
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.onStart
import java.util.UUID
import java.time.Instant
import androidx.work.await
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONArray
import org.json.JSONObject
import app.aether.core.parser.MangaDataRepository
import app.aether.core.prefs.DownloadFormat
import app.aether.core.prefs.SourceSettings
import app.aether.core.util.ext.getWorkInputData
import app.aether.parsers.model.Manga
import app.aether.parsers.util.find
import java.io.File
import java.util.concurrent.TimeUnit
import javax.inject.Inject
import javax.inject.Singleton

internal const val DOWNLOAD_WORK_TAG = "download"
internal const val SEQUENCE_GROUP_TAG = "sequence-group:"
internal const val SEQUENCE_SOURCE_TAG = "sequence-source:"
internal const val DEFAULT_RETRY_MINUTES = SourceSettings.DEFAULT_RETRY_INTERVAL_MINUTES.toLong()

data class PendingDownload(val id: UUID, val source: String, val task: DownloadTask, val timestamp: Instant)

/**
 * Per-source sequential download queues.
 *
 * Instead of handing every task to WorkManager at once (which makes it run them
 * concurrently and hammer the source), the pending tasks of every source are kept in
 * their own queue and only the head of each queue is ever enqueued. When a worker
 * finishes, it pops the next task of its own source.
 *
 * Each source has an independent queue, so a slow or stuck source never delays the
 * downloads of another source.
 */
@Singleton
class DownloadQueue @Inject constructor(
	@ApplicationContext private val context: Context,
	private val workManager: WorkManager,
	private val mangaDataRepository: MangaDataRepository,
) {

	private val prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE)
	private val mutex = Mutex()

	init {
		// Upgrade pending tasks from the previous build once. IDs stay stable across process death.
		for ((key, _) in prefs.all) {
			if (!key.startsWith("queue:")) continue
			val source = key.removePrefix("queue:")
			val legacyGroup = UUID.nameUUIDFromBytes(key.toByteArray()).toString()
			val records = readQueue(source).mapIndexed { index, raw ->
				JSONObject(raw).apply {
					if (!has("order")) put("order", index)
					if (!has("work_id")) put("work_id", UUID.randomUUID().toString())
					if (!has("group") || isNull("group")) put("group", legacyGroup)
					if (!has("created")) put("created", System.currentTimeMillis())
				}.toString()
			}
			writeQueue(source, records)
		}
	}

	fun observePending() = callbackFlow {
		fun publish() {
			val result = ArrayList<PendingDownload>()
			for (key in prefs.all.keys) {
				if (!key.startsWith("queue:")) continue
				val source = key.removePrefix("queue:")
				for (raw in readQueue(source)) {
					val json = JSONObject(raw)
					result += PendingDownload(UUID.fromString(json.getString("work_id")), source,
						raw.toTask(), Instant.ofEpochMilli(json.getLong("created")))
				}
			}
			trySend(result.toList())
		}
		val listener = android.content.SharedPreferences.OnSharedPreferenceChangeListener { _, _ -> publish() }
		prefs.registerOnSharedPreferenceChangeListener(listener)
		publish()
		awaitClose { prefs.unregisterOnSharedPreferenceChangeListener(listener) }
	}.onStart { recover() }

	suspend fun enqueue(tasks: List<Pair<Manga, DownloadTask>>) = mutex.withLock {
		val bySource = LinkedHashMap<String, MutableList<Pair<Manga, DownloadTask>>>()
		for (entry in tasks) {
			bySource.getOrPut(entry.first.source.name) { ArrayList() }.add(entry)
		}
		for ((source, group) in bySource) {
			val groupId = UUID.randomUUID().toString()
			val pending = readQueue(source).toMutableList()
			val createdAt = System.currentTimeMillis()
			group.forEachIndexed { index, (_, task) ->
				// Only the first task of a paused batch stays paused; subsequent tasks are started
				// by this queue when the preceding book has finished.
				val orderedTask = DownloadTask(
					mangaId = task.mangaId,
					isPaused = index == 0 && task.isPaused,
					isSilent = task.isSilent,
					chaptersIds = task.chaptersIds,
					destination = task.destination,
					format = task.format,
					allowMeteredNetwork = task.allowMeteredNetwork,
					sequenceGroup = groupId,
					sequenceOrder = index,
				)
				pending += JSONObject(orderedTask.toJson()).apply {
					put("work_id", UUID.randomUUID().toString())
					put("created", createdAt)
				}.toString()
			}
			writeQueue(source, pending)
			startNext(source)
		}
	}

	/** A completed worker can advance only when no other task of this source is active. */
	suspend fun advance(source: String, completedId: UUID) = mutex.withLock {
		startNext(source, completedId)
	}

	suspend fun recover() = mutex.withLock {
		for (key in prefs.all.keys) {
			if (key.startsWith("queue:")) startNext(key.removePrefix("queue:"))
		}
	}

	suspend fun cancelPending(ids: Collection<UUID>) = mutex.withLock {
		for (key in prefs.all.keys) {
			if (!key.startsWith("queue:")) continue
			val source = key.removePrefix("queue:")
			writeQueue(source, readQueue(source).filterNot {
				UUID.fromString(JSONObject(it).getString("work_id")) in ids
			})
		}
	}

	suspend fun clear() = mutex.withLock {
		prefs.edit(commit = true) { clear() }
	}

	private suspend fun startNext(source: String, completedId: UUID? = null) {
		val pending = readQueue(source).toMutableList()
		val works = workManager.getWorkInfosByTag(SEQUENCE_SOURCE_TAG + source).await()
		// If a process died between enqueue and removing the persisted record, do not enqueue twice.
		val knownIds = works.mapTo(HashSet()) { it.id }
		pending.removeAll { UUID.fromString(JSONObject(it).getString("work_id")) in knownIds }
		writeQueue(source, pending)
		if (works.any { !it.state.isFinished && it.id != completedId }) return
		// Upgrade safety: older queued workers have no per-source tags. Do not overlap them.
		val legacyActive = workManager.getWorkInfosByTag(DOWNLOAD_WORK_TAG).await().filter {
			!it.state.isFinished && it.id != completedId && it.tags.none { tag -> tag.startsWith(SEQUENCE_SOURCE_TAG) }
		}
		for (work in legacyActive) {
			val input = workManager.getWorkInputData(work.id) ?: continue
			val manga = mangaDataRepository.findMangaById(DownloadTask(input).mangaId, withChapters = false)
			if (manga?.source?.name == source) return
		}
		while (pending.isNotEmpty()) {
			val raw = pending.first()
			val json = JSONObject(raw)
			val task = raw.toTask()
			val manga = mangaDataRepository.findMangaById(task.mangaId, withChapters = false)
			if (manga != null) {
				// Persisted stable UUID makes replay idempotent. Keep record until enqueue succeeds.
				val backoff = SourceSettings(context, manga.source).autoRetryIntervalMinutes.toLong()
				val request = createDownloadRequest(task, UUID.fromString(json.getString("work_id")), source, backoff)
				workManager.enqueue(request).await()
				// Keep this record until a later reconciliation sees the WorkInfo. This prevents
				// a transient disappearing row / changing denominator in the grouped progress.
				return
			}
			pending.removeAt(0)
			writeQueue(source, pending)
		}
	}

	private fun readQueue(source: String): List<String> {
		val raw = prefs.getString(keyOf(source), null) ?: return emptyList()
		return runCatching {
			val array = JSONArray(raw)
			List(array.length()) { i -> array.getString(i) }
		}.getOrDefault(emptyList())
	}

	private fun writeQueue(source: String, tasks: List<String>) {
		prefs.edit(commit = true) {
			putString(keyOf(source), JSONArray(tasks).toString())
		}
	}

	private fun keyOf(source: String) = "queue:$source"

	private companion object {

		const val PREF_NAME = "_download_queue"

		const val KEY_ID = "id"
		const val KEY_PAUSED = "paused"
		const val KEY_SILENT = "silent"
		const val KEY_CHAPTERS = "chapters"
		const val KEY_DEST = "dest"
		const val KEY_FORMAT = "format"
		const val KEY_METERED = "metered"

		fun DownloadTask.toJson(): String = JSONObject().apply {
			put(KEY_ID, mangaId)
			put(KEY_PAUSED, isPaused)
			put(KEY_SILENT, isSilent)
			put(KEY_CHAPTERS, JSONArray(chaptersIds?.toList().orEmpty()))
			put(KEY_DEST, destination?.path ?: JSONObject.NULL)
			put(KEY_FORMAT, format?.name ?: JSONObject.NULL)
			put(KEY_METERED, allowMeteredNetwork)
			put("group", sequenceGroup ?: JSONObject.NULL)
			put("order", sequenceOrder)
		}.toString()

		fun String.toTask(): DownloadTask = JSONObject(this).let { o ->
			DownloadTask(
				mangaId = o.optLong(KEY_ID, 0L),
				isPaused = o.optBoolean(KEY_PAUSED, false),
				isSilent = o.optBoolean(KEY_SILENT, false),
				chaptersIds = o.optJSONArray(KEY_CHAPTERS)?.let { array ->
					LongArray(array.length()) { array.getLong(it) }.takeUnless(LongArray::isEmpty)
				},
				destination = o.optString(KEY_DEST, "").takeIf { it.isNotEmpty() && it != "null" }?.let(::File),
				format = o.optString(KEY_FORMAT, "").takeIf { it.isNotEmpty() && it != "null" }
					?.let { DownloadFormat.entries.find(it) },
				allowMeteredNetwork = o.optBoolean(KEY_METERED, true),
				sequenceGroup = o.optString("group", "").takeIf { it.isNotEmpty() && it != "null" },
				sequenceOrder = o.optInt("order", 0),
			)
		}
	}
}

internal fun createDownloadRequest(
	task: DownloadTask,
	id: UUID = UUID.randomUUID(),
	source: String? = null,
	backoffMinutes: Long = DEFAULT_RETRY_MINUTES,
): OneTimeWorkRequest =
	OneTimeWorkRequestBuilder<DownloadWorker>()
		.setConstraints(
			Constraints.Builder()
				.setRequiredNetworkType(
					if (task.allowMeteredNetwork) NetworkType.CONNECTED else NetworkType.UNMETERED,
				)
				.build(),
		)
		.setId(id)
		.apply {
			task.sequenceGroup?.let {
				addTag(SEQUENCE_GROUP_TAG + it)
				addTag("sequence-order:" + task.sequenceOrder)
			}
			source?.let { addTag(SEQUENCE_SOURCE_TAG + it) }
		}
		.addTag(DOWNLOAD_WORK_TAG)
		.keepResultsForAtLeast(30, TimeUnit.DAYS)
		.setBackoffCriteria(BackoffPolicy.LINEAR, backoffMinutes, TimeUnit.MINUTES)
		.setInputData(task.toData())
		.setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
		.build()
