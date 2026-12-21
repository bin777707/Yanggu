package app.aether.settings.storage.directories

import android.net.Uri
import android.os.StatFs
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import app.aether.core.prefs.AppSettings
import app.aether.core.ui.BaseViewModel
import app.aether.core.util.ext.MutableEventFlow
import app.aether.core.util.ext.call
import app.aether.core.util.ext.computeSize
import app.aether.core.util.ext.isReadable
import app.aether.core.util.ext.isWriteable
import app.aether.local.data.LocalStorageChanges
import app.aether.local.data.LocalStorageManager
import app.aether.local.data.index.LocalMangaIndex
import app.aether.local.domain.MigrateLocalMangaUseCase
import app.aether.local.domain.model.LocalManga
import java.io.File
import javax.inject.Inject

@HiltViewModel
class MangaDirectoriesViewModel @Inject constructor(
    private val storageManager: LocalStorageManager,
    private val settings: AppSettings,
    private val localMangaIndex: LocalMangaIndex,
    private val migrateLocalMangaUseCase: MigrateLocalMangaUseCase,
    @LocalStorageChanges private val localStorageChanges: MutableSharedFlow<LocalManga?>,
) : BaseViewModel() {

    val items = MutableStateFlow(emptyList<DirectoryConfigModel>())
    val onScanCompleted = MutableEventFlow<Int>()
    val onMigrationCompleted = MutableEventFlow<MigrateLocalMangaUseCase.Result>()
    private var loadingJob: Job? = null
    private var migrationJob: Job? = null

    init {
        loadList()
    }

    fun updateList() {
        loadList()
    }

    fun hasStorageAccess(): Boolean = storageManager.hasExternalStoragePermission(isReadOnly = false)

    fun scanLocalManga() {
        launchLoadingJob(Dispatchers.Default) {
            val count = localMangaIndex.update()
            localStorageChanges.emit(null)
            onScanCompleted.call(count)
        }
    }

    fun migrateLocalManga(destination: File) {
        if (migrationJob?.isActive == true) {
            return
        }
        migrationJob = launchLoadingJob(Dispatchers.Default) {
            runMigration(destination)
        }
    }

    fun onMigrationTargetPicked(uri: Uri) {
        if (migrationJob?.isActive == true) {
            return
        }
        migrationJob = launchLoadingJob(Dispatchers.Default) {
            storageManager.takePermissions(uri)
            val dir = storageManager.resolveUri(uri)
            if (!dir.isWriteable()) {
                throw AccessDeniedException(dir)
            }
            runMigration(dir)
        }
    }

    fun onCustomDirectoryPicked(uri: Uri) {
        launchLoadingJob(Dispatchers.Default) {
            loadingJob?.cancelAndJoin()
            storageManager.takePermissions(uri)
            val dir = storageManager.resolveUri(uri)
            if (!dir.canRead()) {
                throw AccessDeniedException(dir)
            }
            if (dir !in storageManager.getApplicationStorageDirs()) {
                settings.userSpecifiedMangaDirectories += dir
                loadList()
            }
        }
    }

    fun onRemoveClick(directory: File) {
        settings.userSpecifiedMangaDirectories -= directory
        if (settings.mangaStorageDir == directory) {
            settings.mangaStorageDir = null
        }
        loadList()
    }

    private suspend fun runMigration(destination: File) {
        val result = migrateLocalMangaUseCase(destination)
        loadList()
        onMigrationCompleted.call(result)
    }

    private fun loadList() {
        val prevJob = loadingJob
        loadingJob = launchJob(Dispatchers.Default) {
            prevJob?.cancelAndJoin()
            val downloadDir = storageManager.getDefaultWriteableDir()
            val applicationDirs = storageManager.getApplicationStorageDirs()
            val customDirs = settings.userSpecifiedMangaDirectories - applicationDirs
            items.value = buildList(applicationDirs.size + customDirs.size) {
                applicationDirs.mapTo(this) { dir ->
                    dir.toDirectoryModel(
                        isDefault = dir == downloadDir,
                        isAppPrivate = true,
                    )
                }
                customDirs.mapTo(this) { dir ->
                    dir.toDirectoryModel(
                        isDefault = dir == downloadDir,
                        isAppPrivate = false,
                    )
                }
            }
        }
    }

    private suspend fun File.toDirectoryModel(
        isDefault: Boolean,
        isAppPrivate: Boolean,
    ) = DirectoryConfigModel(
        title = storageManager.getDirectoryDisplayName(this, isFullPath = false),
        path = this,
        isDefault = isDefault,
        isAccessible = isReadable() && isWriteable(),
        isAppPrivate = isAppPrivate,
        size = computeSize(),
        available = StatFs(this.absolutePath).availableBytes,
    )
}
