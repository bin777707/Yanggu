"""Structural regression checks; not an Android UI/runtime test."""
from pathlib import Path
import unittest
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
            'res/values-zh-rCN/strings.xml',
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
        self.assertIn('val orderedTasks = tasks.toList()', scheduler)
        self.assertIn('val bySource = LinkedHashMap', queue)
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
        self.assertIn('getDailyDurations(fromDate, accountId)', repo)
        self.assertIn('dailyReading.value = repository.getHeatmap(a)', vm)
        self.assertIn('ReadingHeatmapView', (ROOT / 'res/layout/activity_stats.xml').read_text())

    def test_stats_backup_exports_only_active_account_stats(self):
        backup = (Path(__file__).resolve().parents[1] / 'app/src/main/kotlin/app/aether/backups/data/BackupRepository.kt').read_text()
        dao = (K / 'stats/data/StatsDao.kt').read_text()
        self.assertIn('dumpForAccount(accountSession.activeId)', backup)
        self.assertIn('WHERE account_id = :accountId', dao)

    def test_preference_strings_are_chinese_localized(self):
        import re
        default_strings = {e.get('name') for e in ET.parse(ROOT / 'res/values/strings.xml').getroot() if e.tag == 'string'}
        chinese_strings = {e.get('name') for e in ET.parse(ROOT / 'res/values-zh-rCN/strings.xml').getroot() if e.tag == 'string'}
        referenced = set()
        for path in ROOT.rglob('pref*.xml'):
            text = path.read_text()
            referenced.update(re.findall(r'@string/([A-Za-z0-9_]+)', text))
        missing = (referenced & default_strings) - chinese_strings
        self.assertEqual(set(), missing, f'missing zh translations: {sorted(missing)}')


if __name__ == '__main__':
    unittest.main(verbosity=2)
