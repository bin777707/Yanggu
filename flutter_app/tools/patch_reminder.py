# -*- coding: utf-8 -*-
"""给 AndroidManifest.xml 添加写日记提醒所需的权限与广播接收器：
- POST_NOTIFICATIONS（Android 13+ 发送通知）、RECEIVE_BOOT_COMPLETED（重启后重新登记提醒）；
- ReminderReceiver：到点发通知；BootReceiver：开机后重新登记。
用法：python3 tools/patch_reminder.py <AndroidManifest.xml>"""
import sys

manifest = sys.argv[1]
xml = open(manifest, encoding='utf-8').read()

perms = (
    '    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />\n'
    '    <uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />\n'
)
receivers = (
    '        <receiver android:name=".ReminderReceiver" android:exported="false" />\n'
    '        <receiver android:name=".BootReceiver" android:exported="true">\n'
    '            <intent-filter>\n'
    '                <action android:name="android.intent.action.BOOT_COMPLETED" />\n'
    '            </intent-filter>\n'
    '        </receiver>\n'
)
assert xml.count('<application') == 1, 'manifest 中 <application 数量异常'
assert xml.count('</application>') == 1, 'manifest 中 </application> 数量异常'
xml = xml.replace('<application', perms + '    <application', 1)
xml = xml.replace('</application>', receivers + '    </application>', 1)
open(manifest, 'w', encoding='utf-8').write(xml)
print('patched reminder permissions and receivers')
