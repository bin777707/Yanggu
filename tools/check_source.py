"""Structural regression checks; not an Android UI/runtime test."""
from pathlib import Path
import unittest
import re
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1] / 'app/src/main'
K = ROOT / 'kotlin/app/aether'
A = '{http://schemas.android.com/apk/res/android}'


class Checks(unittest.TestCase):
    def test_changed_xml_parses(self):
        for path in [
            'res/layout/item_download.xml',
            'res/layout/item_download_group.xml',
            'res/layout/activity_avatar_crop.xml',
            'res/layout/sheet_account_sidebar.xml',
            'res/layout/sheet_welcome.xml',
            'res/layout/activity_stats.xml',
            'res/layout-w600dp-land/activity_stats.xml',
            'res/layout/dialog_download.xml',
            'res/xml/pref_downloads.xml',
            'res/xml/pref_appearance.xml',
            'res/values/arrays.xml',
            'res/values/dimens.xml',
            'res/values/styles_account.xml',
            'res/values/ids.xml',
            'res/values/strings.xml',
            'res/values-b+zh+Hans+CN/strings.xml',
            'res/values-b+zh+Hant+TW/strings.xml',
            'res/xml/locales_config.xml',
        ]:
            ET.parse(ROOT / path)

    def test_single_sequential_control(self):
        settings = ET.parse(ROOT / 'res/xml/pref_downloads.xml')
        self.assertFalse(any(x.get(A + 'key') == 'downloads_sequential' for x in settings.iter()))
        dialog = ET.parse(ROOT / 'res/layout/dialog_download.xml')
        self.assertEqual(1, sum(x.get(A + 'id') == '@+id/switch_sequential' for x in dialog.iter()))

    def test_sequential_dialog_insets_match_start_switch(self):
        dialog = (ROOT / 'res/layout/dialog_download.xml').read_text()
        self.assertIn('android:paddingStart="?android:listPreferredItemPaddingStart"', dialog)
        self.assertIn('android:paddingEnd="?android:listPreferredItemPaddingEnd"', dialog)

    def test_no_duplicate_group_view_ids(self):
        tree = ET.parse(ROOT / 'res/layout/item_download_group.xml')
        ids = [x.get(A + 'id') for x in tree.iter() if x.get(A + 'id')]
        self.assertEqual(len(ids), len(set(ids)))

    def test_sequential_group_swipe_reveals_group_actions_without_delete(self):
        activity = (K / 'download/ui/list/DownloadsActivity.kt').read_text()
        adapter = (K / 'download/ui/list/DownloadsAdapter.kt').read_text()
        group = (K / 'download/ui/list/DownloadGroupAD.kt').read_text()
        item = (K / 'download/ui/list/DownloadItemAD.kt').read_text()
        self.assertNotIn('DownloadSwipe', activity + adapter + group + item)
        self.assertIn('downloadItemAD(lifecycleOwner, listener)', adapter)
        self.assertIn('downloadItemAD(lifecycleOwner, listener)', group)
        self.assertFalse((K / 'download/ui/list/DownloadSwipeReveal.kt').exists())
        layout = ET.parse(ROOT / 'res/layout/item_download.xml')
        ids = {x.get(A + 'id') for x in layout.iter() if x.get(A + 'id')}
        self.assertIn('@+id/button_cancel', ids)
        self.assertNotIn('@+id/button_delete', ids)
        self.assertNotIn('onDeleteClick', activity)
        self.assertIn('appcompatR.attr.colorPrimary', group + item)
        group_adapter = (K / 'download/ui/list/DownloadGroupAD.kt').read_text()
        activity = (K / 'download/ui/list/DownloadsActivity.kt').read_text()
        group_layout = ET.parse(ROOT / 'res/layout/item_download_group.xml')
        group_ids = {x.get(A + 'id') for x in group_layout.iter() if x.get(A + 'id')}
        self.assertIn('@+id/button_pause_group', group_ids)
        self.assertIn('@+id/button_cancel_group', group_ids)
        self.assertIn('listener.onGroupPauseClick(item)', group_adapter)
        self.assertIn('scheduler.cancel(group.children.filter { !it.workState.isFinished }.map { it.id })', activity)
        self.assertIn('ItemTouchHelper.LEFT', activity)

    def test_avatar_crop_scrim_keeps_selection_bright_and_hint_is_placed_below_toolbar(self):
        crop = (K / 'account/ui/AvatarCropView.kt').read_text()
        layout = ET.parse(ROOT / 'res/layout/activity_avatar_crop.xml')
        hint = next(x for x in layout.iter() if x.get(A + 'id') == '@+id/textView_hint')
        self.assertIn('four bands rather than an even-odd path', crop)
        self.assertNotIn('overlayPath', crop)
        self.assertEqual('8dp', hint.get(A + 'layout_marginTop'))

    def test_download_completion_badge_and_swipe_group_identity(self):
        item = (K / 'download/ui/list/DownloadItemAD.kt').read_text()
        group = (K / 'download/ui/list/DownloadGroupAD.kt').read_text()
        activity = (K / 'download/ui/list/DownloadsActivity.kt').read_text()
        self.assertIn('R.string.download_complete_badge', item)
        self.assertIn('R.string.download_complete_badge', group)
        self.assertIn('Completed ✦', (ROOT / 'res/values/strings.xml').read_text())
        self.assertIn('vh.itemView.tag as? String', activity)
        self.assertIn('binding.root.tag = item.id', group)
        self.assertIn('bindingAdapterPosition)', activity)
        self.assertNotIn('WeakHashMap<RecyclerView.ViewHolder, String>()', activity)

    def test_reader_stats_are_separated_by_account_and_heatmap_is_labeled(self):
        collector = (K / 'stats/domain/StatsCollector.kt').read_text()
        heatmap = (K / 'stats/ui/views/ReadingHeatmapView.kt').read_text()
        self.assertIn('ReadingKey(accountId, mangaId)', collector)
        self.assertIn('accountId = accountId', collector)
        self.assertIn('reading_heatmap_subtitle', heatmap)
        self.assertIn('monthFormatter', heatmap)

    def test_optional_stats_chip_and_welcome_binding_are_safe(self):
        stats = (K / 'stats/ui/StatsActivity.kt').read_text()
        welcome = (K / 'main/ui/welcome/WelcomeSheet.kt').read_text()
        self.assertIn('viewBinding.chipAccount?.setOnClickListener', stats)
        self.assertIn('val chip = viewBinding.chipAccount ?: return', stats)
        self.assertNotIn('chipSync', welcome)

    def test_multi_select_sequence_order_is_stable(self):
        list_fragment = (K / 'list/ui/MangaListFragment.kt').read_text()
        search_vm = (K / 'search/ui/multi/SearchViewModel.kt').read_text()
        scheduler = (K / 'download/ui/worker/DownloadWorker.kt').read_text()
        queue = (K / 'download/ui/worker/DownloadQueue.kt').read_text()
        self.assertIn('protected val selectedItems: List<Manga>', list_fragment)
        self.assertIn('fun getItems(ids: LongSet): List<Manga>', search_vm)
        self.assertIn('val orderedTasks = tasks.map { (manga, task) -> manga to task.withAccount(activeAccountId) }', scheduler)
        self.assertIn('val byAccountAndSource = LinkedHashMap', queue)
        self.assertIn('val orderedTask = DownloadTask(', queue)
        self.assertNotIn('task.copy(', queue)
        self.assertIn('sequenceOrder = index', queue)

    def test_bitmap_snapshot_uses_nonnull_config_fallback(self):
        source = (Path(__file__).resolve().parents[1] / 'ssiv/src/main/java/com/davemorrissey/labs/subscaleview/SubsamplingScaleImageView.kt').read_text()
        self.assertIn('config ?: it.config ?: Bitmap.Config.ARGB_8888', source)

    def test_account_styles_do_not_infer_missing_parents(self):
        styles = ET.parse(ROOT / 'res/values/styles_account.xml')
        names = {
            'ShapeAppearanceOverlay.Aether.Avatar',
            'Widget.Aether.AccountPanelRow',
            'Widget.Aether.AccountPanelRowIcon',
            'Widget.Aether.AccountPanelRowTitle',
            'Animation.Aether.AccountSidebar.Fast',
            'Animation.Aether.AccountSidebar.Normal',
            'Animation.Aether.AccountSidebar.Slow',
            'Widget.Aether.AccountSidebarOption',
        }
        declarations = {x.get('name'): x for x in styles.iter('style')}
        for name in names:
            self.assertEqual('', declarations[name].get('parent'), name)

    def test_avatar_uri_permissions_provider_result_and_inflatable_crop_view(self):
        activity = (K / 'account/ui/AccountActivity.kt').read_text()
        crop = (K / 'account/ui/AvatarCropActivity.kt').read_text()
        crop_view = (K / 'account/ui/AvatarCropView.kt').read_text()
        crop_layout = ET.parse(ROOT / 'res/layout/activity_avatar_crop.xml')
        self.assertIn('FLAG_GRANT_READ_URI_PERMISSION', activity)
        self.assertIn('it.clipData = ClipData.newRawUri("avatar-source", uri)', activity)
        self.assertIn('intent.clipData?.getItemAt(0)?.uri', crop)
        self.assertIn('FileProvider.getUriForFile', crop)
        self.assertIn('it.clipData = ClipData.newRawUri("avatar-crop", outputUri)', crop)
        self.assertIn('EXTRA_TEMPORARY_FILE', crop)
        self.assertNotIn('Uri.fromFile(output)', crop)
        self.assertIn('@JvmOverloads constructor', crop_view)
        self.assertIn('attrs: AttributeSet?', crop_view)
        self.assertIn('createCropSelection', crop_view)
        self.assertIn('setZoomFactor', crop_view)
        self.assertTrue(any(x.get(A + 'id') == '@+id/slider_zoom' for x in crop_layout.iter()))
        self.assertTrue(any(x.get(A + 'id') == '@+id/button_apply' for x in crop_layout.iter()))

    def test_overlay_bar_is_removed(self):
        self.assertFalse((K / 'core/ui/overlay/OverlayBarView.kt').exists())
        appearance = ET.parse(ROOT / 'res/xml/pref_appearance.xml')
        keys = [x.get(A + 'key') for x in appearance.iter()]
        self.assertNotIn('overlay_bar_enabled', keys)
        self.assertNotIn('overlay_bar_position', keys)
        base_activity = (K / 'core/ui/BaseActivity.kt').read_text()
        self.assertNotIn('OverlayBarView', base_activity)

    def test_local_entry_has_no_remote_calls(self):
        s = (K / 'details/domain/DetailsLoadUseCase.kt').read_text()
        block = s.split('private suspend fun FlowCollector<MangaDetails>.loadLocal(')[1].split('\n\t/**')[0]
        self.assertNotIn('getRemoteManga', block)
        self.assertNotIn('mangaRepositoryFactory', block)
        self.assertNotIn('withImages = true', block)
        self.assertNotIn('networkState', block)

    def test_reader_uses_saved_mode(self):
        self.assertIn('preferLocal = true', (K / 'reader/ui/ReaderViewModel.kt').read_text())

    def test_work_input_serializes_metered_and_group(self):
        s = (K / 'download/ui/worker/DownloadTask.kt').read_text()
        self.assertIn('.putBoolean(ALLOW_METERED, allowMeteredNetwork)', s)
        self.assertIn('.putString(SEQUENCE_GROUP, sequenceGroup)', s)
        self.assertIn('.putLong(ACCOUNT_ID, accountId)', s)

    def test_local_download_storage_and_work_rows_are_account_scoped(self):
        session = (K / 'account/data/AccountSession.kt').read_text()
        local = (K / 'local/data/LocalMangaRepository.kt').read_text()
        downloads = (K / 'download/ui/list/DownloadsViewModel.kt').read_text()
        worker = (K / 'download/ui/worker/DownloadWorker.kt').read_text()
        self.assertIn('const val ACCOUNT_DIR_NAME = "account"', session)
        self.assertIn('File(File(storageRoot, ACCOUNT_DIR_NAME), name)', session)
        self.assertIn('fun accountRoots(', session)
        self.assertIn('migrateDirectoryContents(storageRoot, target)', local)
        self.assertIn('File(storageRoot, ".nomedia")', local)
        self.assertIn('allWorks.filter { it.downloadAccountId() == accountId }', downloads)
        self.assertIn('allPending.filter { it.task.accountId == accountId }', downloads)
        self.assertIn('getOutputDir(manga, task.destination, task.accountId)', worker)
        self.assertIn('downloadQueue.clear(accountId)', worker)

    def test_webtoon_updates_do_not_reanimate_identical_page_snapshots(self):
        adapter = (K / 'reader/ui/pager/BaseReaderAdapter.kt').read_text()
        recycler = (K / 'reader/ui/pager/webtoon/WebtoonReaderFragment.kt').read_text()
        image = (K / 'reader/ui/pager/webtoon/WebtoonImageView.kt').read_text()
        holder = (K / 'reader/ui/pager/BasePageHolder.kt').read_text()
        self.assertIn('if (items == differ.currentList) return', adapter)
        self.assertIn('itemAnimator = null', recycler)
        self.assertIn('ssiv.recycle()', holder)
        self.assertNotIn('onImageEventListener.onReady()', image)

    def test_active_source_guard(self):
        s = (K / 'download/ui/worker/DownloadQueue.kt').read_text()
        self.assertIn('!it.state.isFinished && it.id != completedId', s)
        self.assertIn('knownIds', s)

    def test_pending_de_duplicates_by_work_uuid(self):
        s = (K / 'download/ui/list/DownloadsViewModel.kt').read_text()
        self.assertIn('pending.filterNot { it.id in activeIds }', s)
        self.assertIn('children.sortedBy { it.sequenceOrder }', s)


    def test_account_sidebar_uses_profile_for_management_and_has_swipe_close(self):
        sidebar = (K / 'main/ui/AccountSidebar.kt').read_text()
        layout = ET.parse(ROOT / 'res/layout/sheet_account_sidebar.xml')
        ids = {x.get(A + 'id') for x in layout.iter() if x.get(A + 'id')}
        self.assertIn('@+id/card_profile', ids)
        self.assertNotIn('@+id/row_manage', ids)
        self.assertNotIn('@+id/button_switch', ids)
        self.assertIn('onManage()', sidebar)
        self.assertIn('dx > 72f * density', sidebar)
        self.assertIn('account_reading_status', (ROOT / 'res/layout/sheet_account_sidebar.xml').read_text())

    def test_stats_heatmap_is_filtered_by_selected_account(self):
        dao = (K / 'stats/data/StatsDao.kt').read_text()
        repo = (K / 'stats/data/StatsRepository.kt').read_text()
        vm = (K / 'stats/ui/StatsViewModel.kt').read_text()
        self.assertIn('account_id = :accountId', dao)
        self.assertIn('getDailyDurations(0L, accountId)', repo)
        self.assertIn('dailyReading.value = repository.getHeatmap(a)', vm)
        heatmap = (K / 'stats/ui/views/ReadingHeatmapView.kt').read_text()
        self.assertIn('DatePickerDialog', heatmap)
        self.assertIn('selectedMonth = YearMonth.of(year, month + 1)', heatmap)
        self.assertIn('ReadingHeatmapView', (ROOT / 'res/layout/activity_stats.xml').read_text())

    def test_replaced_avatar_rebinds_without_a_path_change(self):
        main_vm = (K / 'main/ui/MainViewModel.kt').read_text()
        account_vm = (K / 'account/ui/AccountViewModel.kt').read_text()
        self.assertIn('avatarFingerprint', main_vm)
        self.assertIn('if (account.value == latest && avatar != avatarFingerprint) account.value = null', main_vm)
        self.assertIn('accountState.value = null', account_vm)

    def test_restored_navigation_and_manual_source_order_refresh_live(self):
        nav = (K / 'main/ui/MainNavigationDelegate.kt').read_text()
        sources = (K / 'explore/data/MangaSourcesRepository.kt').read_text()
        self.assertIn('AppSettings.KEY_NAV_MAIN', nav)
        self.assertIn('rebuildMenu()', nav)
        self.assertIn('val rows = dao.findAll().toMutableList()', sources)
        self.assertIn('for ((index, row) in rows.withIndex())', sources)

    def test_local_reader_errors_do_not_wait_for_network_and_voice_search_is_removed(self):
        page_vm = (K / 'reader/ui/pager/vm/PageViewModel.kt').read_text()
        self.assertIn('data.source != LocalMangaSource', page_vm)
        menu = (ROOT / 'res/menu/opt_search_suggestion.xml').read_text()
        provider = (K / 'search/ui/suggestion/SearchSuggestionMenuProvider.kt').read_text()
        self.assertNotIn('action_voice_search', menu)
        self.assertNotIn('voiceInputLauncher', provider)

    def test_stats_backup_exports_only_active_account_stats(self):
        backup = (Path(__file__).resolve().parents[1] / 'app/src/main/kotlin/app/aether/backups/data/BackupRepository.kt').read_text()
        dao = (K / 'stats/data/StatsDao.kt').read_text()
        self.assertIn('dumpForAccount(accountSession.activeId)', backup)
        self.assertIn('WHERE account_id = :accountId', dao)

    def test_preference_strings_are_chinese_localized(self):
        import re
        default_strings = {e.get('name') for e in ET.parse(ROOT / 'res/values/strings.xml').getroot() if e.tag == 'string'}
        chinese_strings = {e.get('name') for e in ET.parse(ROOT / 'res/values-b+zh+Hans+CN/strings.xml').getroot() if e.tag == 'string'}
        referenced = set()
        for path in ROOT.rglob('pref*.xml'):
            text = path.read_text()
            referenced.update(re.findall(r'@string/([A-Za-z0-9_]+)', text))
        missing = (referenced & default_strings) - chinese_strings
        self.assertEqual(set(), missing, f'missing zh translations: {sorted(missing)}')

    def test_webtoon_preloads_more_pages_in_scroll_direction(self):
        manager = (K / 'reader/ui/pager/webtoon/WebtoonLayoutManager.kt').read_text()
        self.assertIn('EXTRA_LAYOUT_PAGES_AHEAD = 2', manager)
        self.assertIn('EXTRA_LAYOUT_PAGES_BEHIND = 1', manager)
        self.assertIn('extraLayoutSpace[0] = ahead', manager)
        self.assertIn('extraLayoutSpace[1] = ahead', manager)

    def test_default_account_privileges_follow_stable_id_not_nickname(self):
        vm = (K / 'stats/ui/StatsViewModel.kt').read_text()
        activity = (K / 'stats/ui/StatsActivity.kt').read_text()
        entity = (K / 'account/data/AccountEntity.kt').read_text()
        self.assertIn('activeId == AccountEntity.LOCAL_ACCOUNT_ID', vm)
        self.assertIn('isPrimaryAccount() || defaultAccountAccessGranted || id == accountSession.activeId', vm)
        self.assertIn('getAccountById(AccountEntity.LOCAL_ACCOUNT_ID)', vm)
        self.assertIn('unlockDefaultAccountAccess(password)', activity)
        self.assertIn('OVERVIEW_ITEM_ID -> requestAccountAccess(null)', activity)
        self.assertIn('const val LOCAL_ACCOUNT_ID = 1L', entity)
        self.assertIn('nicknames never change that identity', entity)

    def test_empty_account_folders_are_removed_without_deleting_manga(self):
        local = (K / 'local/data/LocalMangaRepository.kt').read_text()
        account = (K / 'account/data/AccountRepository.kt').read_text()
        self.assertIn('removeEmptyAccountDirectories(storageRoot, target, legacyRoots)', local)
        self.assertIn('children.all { it.name == ".nomedia" }', local)
        self.assertIn('removeEmptyAccountStorageFolders(id)', account)
        self.assertIn('isEmptyAccountDirectory(dir)', account)
        self.assertIn('migrateDirectoryContents(storageRoot, target)', local)
        self.assertIn('if (accountSession.isDefaultAccount(accountId)', local)

    def test_backup_settings_root_summary_has_simplified_chinese_translation(self):
        default_strings = {e.get('name'): e.text for e in ET.parse(ROOT / 'res/values/strings.xml').getroot() if e.tag == 'string'}
        chinese_strings = {e.get('name'): e.text for e in ET.parse(ROOT / 'res/values-b+zh+Hans+CN/strings.xml').getroot() if e.tag == 'string'}
        self.assertIn('create_or_restore_backup', default_strings)
        self.assertEqual('创建或恢复备份', chinese_strings.get('create_or_restore_backup'))
        self.assertIn('restore_summary', chinese_strings)
        self.assertEqual('已保存的筛选条件', chinese_strings.get('saved_filters'))

    def test_saved_filters_is_translated_in_every_configured_app_locale(self):
        config = ET.parse(ROOT / 'res/xml/locales_config.xml').getroot()
        android_name = '{http://schemas.android.com/apk/res/android}name'
        tags = [locale.get(android_name) for locale in config]
        self.assertEqual(len(tags), len(set(tags)))
        self.assertEqual(49, len(tags))
        for tag in tags:
            parts = tag.split('-')
            if len(parts) > 1 and len(parts[1]) == 4:
                folder = 'values-b+' + '+'.join(parts)
            elif len(parts) > 1:
                folder = f'values-{parts[0]}-r{parts[1]}'
            else:
                folder = f'values-{parts[0]}'
            path = ROOT / 'res' / folder / 'strings.xml'
            entries = {x.get('name'): x.text for x in ET.parse(path).getroot() if x.tag == 'string'}
            self.assertTrue(entries.get('saved_filters'), f'missing saved_filters for {tag}')

    def test_chinese_locales_use_unique_script_tags(self):
        config = ET.parse(ROOT / 'res/xml/locales_config.xml').getroot()
        android_name = '{http://schemas.android.com/apk/res/android}name'
        tags = [locale.get(android_name) for locale in config]
        self.assertIn('zh-Hans-CN', tags)
        self.assertIn('zh-Hant-TW', tags)
        self.assertNotIn('zh-CN', tags)
        self.assertNotIn('zh-TW', tags)
        self.assertTrue((ROOT / 'res/values-b+zh+Hans+CN/strings.xml').is_file())
        self.assertTrue((ROOT / 'res/values-b+zh+Hant+TW/strings.xml').is_file())

    def test_favorite_list_rebuilds_progress_when_reading_history_changes(self):
        repository = (K / 'core/parser/MangaDataRepository.kt').read_text()
        base = (K / 'list/ui/MangaListViewModel.kt').read_text()
        mapper = (K / 'list/domain/MangaListMapper.kt').read_text()
        self.assertIn('tables = arrayOf(TABLE_HISTORY)', repository)
        self.assertIn('mangaDataRepository.observeHistoryTrigger(emitInitialState = true)', base)
        self.assertIn('historyRepository.getProgress(mangaId, settings.progressIndicatorMode)', mapper)

    def test_local_reading_is_fully_separated_from_online_reading(self):
        fetcher = (K / 'details/ui/pager/pages/MangaPageFetcher.kt').read_text()
        loader = (K / 'reader/domain/PageLoader.kt').read_text()
        details = (K / 'details/domain/DetailsLoadUseCase.kt').read_text()
        preview = (K / 'list/ui/preview/PreviewViewModel.kt').read_text()
        details_vm = (K / 'details/ui/DetailsViewModel.kt').read_text()
        # A LOCAL page never resolves a remote preview/URL.
        self.assertIn('page.source != LocalMangaSource || preview.toUri().isLocalUri()', fetcher)
        self.assertIn('check(page.source != LocalMangaSource) { "Local page is missing a local file URL: $pageUrl" }', fetcher)
        # Local pages load straight from disk — no preview at all (stronger than the old
        # remote-preview-only guard; a preview only caused a swap flash for cbz pages).
        self.assertIn('if (page.source == LocalMangaSource) {\n\t\t\treturn null', loader)
        self.assertIn('if (uri.isLocalUri()) return page.url', loader)
        # Detail/preview entry points are local-first by default.
        self.assertIn('preferLocal: Boolean = true', details)
        self.assertIn('detailsLoadUseCase.invoke(intent, force, preferLocal = intent.preferLocal)', details_vm)
        self.assertIn('localMangaRepository.findSavedManga(current, withDetails = true)?.manga', preview)

    def test_downloaded_books_map_to_local_instances_without_hiding_others(self):
        mapper = (K / 'local/domain/LocalObserveMapper.kt').read_text()
        favourites = (K / 'favourites/domain/FavouritesRepository.kt').read_text()
        history = (K / 'history/data/HistoryRepository.kt').read_text()
        self.assertIn('protected fun Flow<Collection<E>>.mapPreferLocal()', mapper)
        self.assertIn('localMangaIndex.get(m.id, withDetails = false)?.manga ?: m', mapper)
        self.assertIn('localObserver.observeAllPreferLocal(', favourites)
        self.assertIn('localObserver.observeAllPreferLocal(', history)
        self.assertNotIn('.filterNotNull()\n\t}\n\n\tprotected abstract', mapper)

    def test_local_bookmarks_and_local_images_never_wait_for_network(self):
        bookmarks = (K / 'details/ui/pager/bookmarks/BookmarksViewModel.kt').read_text()
        all_bookmarks = (K / 'bookmarks/ui/AllBookmarksViewModel.kt').read_text()
        mapping = (K / 'bookmarks/domain/LocalBookmarkPages.kt').read_text()
        image_view = (K / 'core/image/CoilImageView.kt').read_text()
        url_ext = (K / 'core/util/ext/Uri.kt').read_text()
        self.assertIn('bookmarksWithLocalPages(manga, this, localMangaRepository)', bookmarks)
        self.assertIn('bookmarksWithLocalPages(manga, this, localMangaRepository)', all_bookmarks)
        self.assertIn('repository.getPages(chapter).map { it.url }', mapping)
        self.assertIn('bookmark.copy(imageUrl = urls.getOrNull(bookmark.page)', mapping)
        self.assertIn('request.data.isRemoteRequestData()', image_view)
        self.assertIn('fun Uri.isLocalUri()', url_ext)

    def test_local_pages_resolve_by_chapter_ordinal_when_branch_changed(self):
        parser = (K / 'local/data/input/LocalMangaParser.kt').read_text()
        self.assertIn(r'private val PAGE_ENTRY_REGEX = Regex("^(-?\\d+)_(\\d{4})(\\d{4})$")', parser)
        self.assertIn('suspend fun getPages(chapter: MangaChapter): List<MangaPage> {', parser)
        self.assertIn('val ordinal = chapterOrdinal(chapter)', parser)
        self.assertIn('entriesForChapter(allEntries, chapter, exact, ordinal)', parser)
        self.assertIn('pages.filter { pageEntryOrdinal(it.name) == ordinal }', parser)
        self.assertIn('private suspend fun chapterOrdinal(chapter: MangaChapter): Int?', parser)
        self.assertIn('all.take(targetIndex + 1).count { it.branch == target.branch }.takeIf { it > 0 }', parser)
        self.assertIn('?.groupValues?.getOrNull(2)?.toIntOrNull()', parser)
        self.assertIn('val indexedChapters = index.getMangaInfo()?.chapters.orEmpty()', parser)
        self.assertNotIn('getOrNull(1)?.toIntOrNull()', parser)
        local_repo = (K / 'local/data/LocalMangaRepository.kt').read_text()
        # The local branch parses the recorded file directly (stale-path rescue may re-anchor
        # the URI first, but it must never route through a remote parser).
        self.assertIn('manga.isLocal -> LocalMangaParser(manga.url.toUri().let { uri ->', local_repo)
        self.assertIn('}).getManga(withDetails = true).manga', local_repo)
        # Behavior of the filename contract: <branch hash>_<4-digit chapter ordinal><4-digit page>.
        entry = re.fullmatch(r'(-?\d+)_(\d{4})(\d{4})', '-1234567_00030001')
        self.assertIsNotNone(entry)
        self.assertEqual(entry.group(2), '0003')
        self.assertEqual(int(entry.group(2)), 3)
        self.assertEqual(int(entry.group(3)), 1)
        cover = re.fullmatch(r'(-?\d+)_(\d{4})(\d{4})', '00000000_00000000')
        self.assertIsNotNone(cover)
        self.assertEqual(int(cover.group(2)), 0)  # excluded because chapter ordinals are 1-based
        self.assertIsNone(re.fullmatch(r'(-?\d+)_(\d{4})(\d{4})', '00000000_00000000_0001'))

    def test_history_observers_prefer_local_instances(self):
        observer = (K / 'history/data/HistoryLocalObserver.kt').read_text()
        repository = (K / 'history/data/HistoryRepository.kt').read_text()
        self.assertIn('fun observeLast(): Flow<List<MangaWithHistory>>', observer)
        self.assertIn('fun observeAll(): Flow<List<MangaWithHistory>>', observer)
        self.assertIn('fun observeAll(limit: Int): Flow<List<MangaWithHistory>>', observer)
        self.assertIn('db.getHistoryDao().observeAll(accountId, 1).mapPreferLocal()', observer)
        self.assertIn('db.getHistoryDao().observeAll(accountId).mapPreferLocal()', observer)
        self.assertIn('db.getHistoryDao().observeAll(accountId, limit).mapPreferLocal()', observer)
        self.assertIn('localObserver.observeLast().map { it.firstOrNull()?.manga }', repository)
        self.assertIn('localObserver.observeAll().map { list -> list.map { it.manga } }', repository)
        self.assertIn('localObserver.observeAll(limit).map { list -> list.map { it.manga } }', repository)
        self.assertNotIn('db.getHistoryDao().observeAll(accountId)', repository)
        self.assertIn('async(io) { manga.preferLocalVariant() }', repository)

    def test_favourites_localize_covers_outside_transaction(self):
        favourites = (K / 'favourites/domain/FavouritesRepository.kt').read_text()
        start = favourites.index('fun observeCategoriesWithCovers()')
        end = favourites.index('private suspend fun List<Cover>.preferLocalCovers()')
        section = favourites[start:end]
        tx = section.index('val raw = db.withTransaction {')
        after_tx = section.index('LinkedHashMap<FavouriteCategory, List<Cover>>(raw.size)')
        self.assertNotIn('preferLocalCovers()', section[tx:after_tx])
        self.assertIn('covers.preferLocalCovers()', section[after_tx:])
        self.assertIn('Dispatchers.IO.limitedParallelism(6)', section)
        tail = favourites[end:]
        self.assertIn('val io = Dispatchers.IO.limitedParallelism(6)', tail)
        self.assertEqual(tail.count('async(io)'), 1)
        self.assertEqual(favourites.count('async(io)'), 2)
        self.assertNotIn('async(Dispatchers.IO)', favourites)

    def test_removed_dead_local_path_lookup(self):
        dao = (K / 'local/data/index/LocalMangaIndexDao.kt').read_text()
        self.assertNotIn('findLocalPath', dao)
        self.assertIn('suspend fun findPath(mangaId: Long, accountId: Long): String?', dao)

    def test_explore_grid_respects_grid_size_setting(self):
        resolver = (K / 'core/ui/util/SpanSizeResolver.kt').read_text()
        self.assertIn('fun setScaleFactor', resolver)
        fragment = (K / 'explore/ui/ExploreFragment.kt').read_text()
        self.assertIn('viewModel.gridScale.observe(viewLifecycleOwner)', fragment)
        viewmodel = (K / 'explore/ui/ExploreViewModel.kt').read_text()
        self.assertIn('key = AppSettings.KEY_GRID_SIZE', viewmodel)
        pref_sources = (ROOT / 'res/xml/pref_sources.xml').read_text()
        self.assertIn('android:key="sources_grid"', pref_sources)
        dimens = (ROOT / 'res/values/dimens.xml').read_text()
        self.assertIn('explore_grid_width', dimens)
        import re
        m = re.search(r'<dimen name="explore_grid_width">(\d+)dp</dimen>', dimens)
        self.assertIsNotNone(m)
        self.assertGreater(int(m.group(1)), 0)


if __name__ == '__main__':
    unittest.main(verbosity=2)
