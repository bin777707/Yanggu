#!/usr/bin/env python3
"""
Lossless binary AndroidManifest.xml (AXML) patcher for the Office 10.3.3
modernization repack (cn.wps.moffice_eng, versionCode 198, built 2018-05-04).

Patches directly on the binary AXML (same proven technique as the v18 pipeline):
  - resources.arsc, every classes*.dex and every kept .so stay byte-for-byte
    identical; every @string/@style resource ID is preserved bit-for-bit.

What this changes:
  1. targetSdkVersion 23 -> 28 (installable on Android 14/15/16 while keeping
     today's runtime behavior: legacy storage stays automatic, no PendingIntent
     mutability / package-visibility / foreground-service-type minefields).
  2. Strips 13 network / ad / account / overlay / billing / shortcut permissions.
  3. Removes 99 explicitly-listed ad / push / tracking / cloud / pay / login
     components (activity / service / receiver).
  4. Removes the ksofatracking scheme intent-filter from the kept launcher
     activity (PreStartActivity) without touching its MAIN/LAUNCHER filter.
  5. Backfills android:exported="true" on every kept component that declares an
     intent-filter but no exported flag (matches the pre-existing default, and
     keeps the manifest legal for any future targetSdk >= 31 bump).
  6. Removes sharedUserId (required for a clean install under the new key).
  7. Forces android:usesCleartextTraffic="false".
  8. Swaps the Application class to com.yanggu.office.SafeApplication (crash
     shield that delegates to the original cn.wps.moffice.OfficeApp) and
     injects CrashInitProvider + an isolated :crash CrashReportActivity.
"""

from __future__ import annotations

import struct
from typing import Any

import patch_axml as PA

NEW_TARGET_SDK = 28

STRIP_PERMISSIONS: set[str] = {
    "android.permission.INTERNET",
    "android.permission.ACCESS_NETWORK_STATE",
    "android.permission.ACCESS_WIFI_STATE",
    "android.permission.CHANGE_NETWORK_STATE",
    "android.permission.CHANGE_WIFI_STATE",
    "android.permission.GET_ACCOUNTS",
    "android.permission.MANAGE_ACCOUNTS",
    "android.permission.SYSTEM_ALERT_WINDOW",
    "android.permission.ACCESS_FINE_LOCATION",
    "com.android.vending.BILLING",
    "com.huawei.hwid.permission.ACCESS",
    "com.android.launcher.permission.INSTALL_SHORTCUT",
    "com.android.launcher.permission.UNINSTALL_SHORTCUT",
}

# Explicit, hand-reviewed removal list (lower-case full class names).
# Every entry was checked against the decoded manifest: ads / push / tracking /
# cloud / login / pay / template-store / shareplay / expired-vendor SDKs only.
REMOVE_COMPONENTS: tuple[str, ...] = (
    # --- membership / pay / store shells -----------------------------------
    "cn.wps.moffice.main.membershipshell.taskshellactivity",
    "cn.wps.moffice.main.membershipshell.membertaskshellactivity",
    "cn.wps.moffice.main.membershipshell.membershipwebviewshellactivity",
    "cn.wps.moffice.main.membershipshell.mypursingshellactivity",
    "cn.wps.moffice.main.premium.premiumactivity",
    "cn.wps.moffice.common.google.pay.premiumnoinstallactivity",
    "cn.wps.moffice.common.google.pay.restore.restorepurchaseactivity",
    "cn.wps.moffice.common.google.pay.restore.restorepurchasefailactivity",
    "cn.wps.moffice.common.overseapay.payresultactivity",
    "cn.wps.moffice.main.thirdpayshell.thirdpayimmediateshellactivity",
    "cn.wps.moffice.main.paymenttransferactivity",
    "cn.wps.moffice_eng.wxapi.wxpayentryactivity",
    "cn.wps.moffice.wxapi.wxpayentryactivity",
    "com.alipay.sdk.app.h5payactivity",
    "com.alipay.sdk.auth.authactivity",
    # --- foreign / cn template & theme online stores ------------------------
    "cn.wps.moffice.foreigntemplate.ext.templateonlinehomeactivity",
    "cn.wps.moffice.foreigntemplate.ext.templatepreviewactivity",
    "cn.wps.moffice.foreigntemplate.ext.templatelistactivity",
    "cn.wps.moffice.foreigntemplate.ext.templatemineactivity",
    "cn.wps.moffice.foreigntemplate.ext.templateminecnactivity",
    "cn.wps.moffice.foreigntemplate.ext.templatemychargeactivity",
    "cn.wps.moffice.foreigntemplate.ext.chargesuccessactivity",
    # --- integral walls / rewards ------------------------------------------
    "cn.wps.moffice.main.integralwalls.earn.integralwallsactivity",
    "cn.wps.moffice.main.integralwalls.redeem.redeempointsactivity",
    "cn.wps.moffice.main.integralwalls.redeem.redeemresultactivity",
    "cn.wps.moffice.main.foreignmembership.wallet.mywalletactivity",
    "cn.wps.moffice.main.foreignmembership.orders.myordersactivity",
    # --- push / interstitial / promo ads ------------------------------------
    "cn.wps.moffice.main.push.explore.pushtipswebactivity",
    "cn.wps.moffice.main.push.explore.pushtipswebactivity02",
    "cn.wps.moffice.main.push.read.pushreadwebactivity",
    "cn.wps.moffice.main.push.backkeyad.backkeyadactivity",
    "cn.wps.moffice.main.push.interstitial.backkeyadactivity",
    "cn.wps.moffice.main.push.common.popuptranslucentaciivity",
    "cn.wps.moffice.main.push.service.jumpsdkactivity",
    "cn.wps.moffice.main.push.service.pusherservice",
    "cn.wps.moffice.main.push.util.pushpenetratemsgreceiver",
    "cn.wps.moffice.common.interstitial.interstitialadactivity",
    "cn.wps.moffice.common.interstitial.nativeadbackactivity",
    "cn.wps.moffice.common.adframework.sdk.mobvistatempactivity",
    "cn.wps.moffice.common.adframework.sdk.mobvistatempreceiver",
    "cn.wps.moffice.main.local.home.newui.unread.unreadactivity",
    "cn.wps.moffice.common.infoflow.internal.cards.wanderful.wonderfulcontentactivity",
    "cn.wps.moffice.common.infoflow.internal.cards.video.singleactivity",
    # --- download center (online-only) --------------------------------------
    "cn.wps.moffice.common.download.downloadcentershellactivity",
    "cn.wps.moffice.common.download.extlibs.task.netconfirmdialogactivity",
    "cn.wps.moffice.common.download.extlibs.service.downloadservice",
    # --- cloud / roaming / dropbox / drive ----------------------------------
    "cn.wps.moffice.main.wpsclouddocsopenactivity",
    "cn.wps.moffice.main.cloud.storage.cloudstorageactivity",
    "cn.wps.moffice.main.cloud.storage.warning.cswarningactivity",
    "cn.wps.moffice.main.cloud.storage.core.service.internal.dropbox.dropboxlogintransferactivity",
    "cn.wps.moffice.main.cloud.storage.core.service.csservice",
    "cn.wps.moffice.main.cloud.storage.cser.clouddocs.groupsettingactivity.clouddocsteamsettingactivity",
    "cn.wps.moffice.main.cloud.storage.cser.clouddocs.eventactivity.eventactivity",
    "cn.wps.moffice.main.cloud.storage.cser.clouddocs.padmenuactivity.groupsettingactivity",
    "cn.wps.moffice.main.cloud.drive.wpsdrivegroupeventsactivity",
    "cn.wps.moffice.main.cloud.drive.wpsdrivegroupsettingactivity",
    "cn.wps.moffice.main.cloud.roaming.warning.fileroamingwarningactivity",
    "cn.wps.moffice.main.cloud.roaming.account.setting.accountinfosettingshellactivity",
    "cn.wps.moffice.main.cloud.roaming.account.setting.addresssettingshellactivity",
    "cn.wps.moffice.main.cloud.roaming.account.setting.wpsclouddoc.clouddocsettingactivity",
    "cn.wps.moffice.main.cloud.roaming.account.setting.userinfo.address.addressprovincelistviewactivity",
    "cn.wps.moffice.main.cloud.roaming.account.setting.jobtitleshellactivity",
    "cn.wps.moffice.main.cloud.roaming.account.setting.jobshellactivity",
    "cn.wps.moffice.main.cloud.roaming.account.setting.hobbiesshellactivity",
    "cn.wps.moffice.main.cloud.roaming.login.qingloginactivity",
    "cn.wps.moffice.main.cloud.roaming.login.qinglogintransferactivity",
    "cn.wps.moffice.main.cloud.roaming.login.lenovologinactivity",
    "cn.wps.moffice.main.cloud.roaming.login.huawei.huaweiloginactivity",
    "cn.wps.moffice.main.cloud.roaming.historyversion.historyversionactivity",
    "cn.wps.moffice.main.cloud.roaming.service.wpsqingservice",
    "cn.wps.moffice.main.select.phone.cloudstorageselectactivity",
    # --- login / auth (offline: cloud login is dead) ------------------------
    "cn.wps.moffice.common.login.forceloginactivity",
    "cn.wps.moffice.common.google.signin.googlesigninactivity",
    "com.tencent.tauth.authactivity",
    "com.xiaomi.account.openauth.authorizeactivity",
    "com.huawei.hwid.openapi.auth.dump.opendumpactivity",
    "com.huawei.hwid.openapi.quicklogin.ui.quickloginactivity",
    "com.huawei.hwid.openapi.quicklogin.ui.setpasswordactivity",
    "com.huawei.hwid.openapi.auth.webauthorizationactivity",
    # --- expired social SDK entry points (weibo share dropped entirely) -----
    "com.sina.weibo.sdk.component.weibosdkbrowser",
    "cn.wps.moffice_eng.wxapi.wbentryactivity",
    # --- shareplay / remote control (online collaboration) -------------------
    "cn.wps.moffice.common.shareplaydisable.shareplaydisableactivity",
    "cn.wps.moffice.common.shareplay2.shareplayindexactivity",
    "cn.wps.moffice.common.shareplay2.backgroudactivity",
    "cn.wps.moffice.common.shareplay2.thirdshareplayactivity",
    "cn.wps.moffice.common.shareplay.startthirdshareplayactivity",
    "cn.wps.moffice.common.shareplay.startpccontroleractivity",
    # --- self-update / crash upload / feedback upload (all network) ---------
    "cn.wps.moffice.appupdate.appupdateservice",
    "cn.wps.moffice.common.qing.update.updateactivity",
    "cn.wps.moffice.service.crashlogsenderservice",
    "cn.wps.moffice.feedback.upload.feedbacksenderservice",
    # --- huawei push + quick action -----------------------------------------
    "cn.wps.moffice.main.huaweipush.huaweipusheventreceiver",
    "cn.wps.moffice.main.membershipshell.appregister",
    "com.huawei.android.pushagent.pusheventreceiver",
    "com.huawei.android.pushagent.pushbootreceiver",
    "com.huawei.android.pushagent.pushservice",
    "cn.wps.moffice.main.hwquickactionservice",
    # --- misc dead ends ------------------------------------------------------
    "cn.wps.moffice.main.local.home.forum.forumhomeactivity",
)

STRIP_SCHEMES: set[str] = {"ksofatracking"}


def patch_manifest(axml_bytes: bytes) -> tuple[bytes, dict[str, Any]]:
    strings, res_map_bytes, res_ids, top = PA._parse_axml(axml_bytes)
    str_map = {s: i for i, s in enumerate(strings)}

    def intern(s: str) -> int:
        return PA._ensure_string(strings, str_map, s)

    def sort_attrs(attrs: list[list[int]]) -> list[list[int]]:
        return sorted(attrs, key=lambda a: (0, res_ids[a[1]]) if a[1] < len(res_ids) else (1, a[1]))

    # android: namespace URI must already exist; attribute-name strings are
    # interned (appended to the pool when missing — e.g. this 2018 manifest has
    # no usesCleartextTraffic / initOrder yet). Appended names stay valid: the
    # manifest parser resolves attributes by string name, and sort_attrs()
    # falls back gracefully for indices beyond the resource map.
    android_ns_idx = str_map[PA.ANDROID_NS_URI]
    name_idx = intern("name")
    label_idx = intern("label")
    exported_idx = intern("exported")
    process_idx = intern("process")
    theme_idx = intern("theme")
    config_idx = intern("configChanges")
    auth_idx = intern("authorities")
    init_order_idx = intern("initOrder")
    cleartext_idx = intern("usesCleartextTraffic")
    target_sdk_idx = intern("targetSdkVersion")

    def s_attr(ai: int, v: str) -> list[int]:
        vi = intern(v)
        return [android_ns_idx, ai, vi, PA.TYPE_STRING, vi]

    def b_attr(ai: int, v: bool) -> list[int]:
        return [android_ns_idx, ai, PA.NO_INDEX, PA.TYPE_INT_BOOLEAN, 0xFFFFFFFF if v else 0]

    def i_attr(ai: int, v: int, vt: int = PA.TYPE_INT_DEC) -> list[int]:
        return [android_ns_idx, ai, PA.NO_INDEX, vt, v & 0xFFFFFFFF]

    def r_attr(ai: int, v: int) -> list[int]:
        return [android_ns_idx, ai, PA.NO_INDEX, PA.TYPE_REFERENCE, v]

    manifest = next(n for n in top if n.kind == "elem" and strings[n.tag_idx] == "manifest")
    pkg_name = PA._get_str_attr(manifest, strings, "package") or "cn.wps.moffice_eng"

    stats: dict[str, Any] = {
        "package": pkg_name,
        "perms_removed": 0,
        "components_removed": 0,
        "scheme_filters_removed": 0,
        "exported_backfilled": 0,
        "target_sdk": NEW_TARGET_SDK,
        "shared_user_removed": False,
        "safe_application_set": False,
    }

    # --- sharedUserId (manifest level) --------------------------------------
    b = len(manifest.attrs)
    manifest.attrs = [a for a in manifest.attrs if strings[a[1]] != "sharedUserId"]
    if len(manifest.attrs) < b:
        stats["shared_user_removed"] = True

    # --- permissions + locate <application> + bump <uses-sdk> ---------------
    new_m_ch: list[PA._Node] = []
    app_node: PA._Node | None = None
    uses_sdk_node: PA._Node | None = None
    remove_set = set(REMOVE_COMPONENTS)
    for ch in manifest.children:
        if ch.kind == "elem":
            tag = strings[ch.tag_idx]
            if tag == "uses-permission":
                pname = PA._get_str_attr(ch, strings, "name") or ""
                if pname in STRIP_PERMISSIONS:
                    stats["perms_removed"] += 1
                    continue
            elif tag == "application":
                app_node = ch
            elif tag == "uses-sdk":
                uses_sdk_node = ch
        new_m_ch.append(ch)
    manifest.children = new_m_ch
    assert app_node is not None, "Missing <application> element"

    # targetSdkVersion -> 28
    if uses_sdk_node is not None:
        tsa = PA._find_attr(uses_sdk_node, strings, "targetSdkVersion")
        if tsa is not None:
            tsa[3], tsa[4] = PA.TYPE_INT_DEC, NEW_TARGET_SDK & 0xFFFFFFFF
        else:
            uses_sdk_node.attrs.append([android_ns_idx, target_sdk_idx, PA.NO_INDEX, PA.TYPE_INT_DEC, NEW_TARGET_SDK & 0xFFFFFFFF])
            uses_sdk_node.attrs = sort_attrs(uses_sdk_node.attrs)

    # --- sharedUserId (application level) -----------------------------------
    b = len(app_node.attrs)
    app_node.attrs = [a for a in app_node.attrs if strings[a[1]] != "sharedUserId"]
    if len(app_node.attrs) < b:
        stats["shared_user_removed"] = True

    # --- Application -> SafeApplication shield ------------------------------
    sa_i = intern("com.yanggu.office.SafeApplication")
    a_name = PA._find_attr(app_node, strings, "name")
    if a_name is not None:
        a_name[2], a_name[3], a_name[4] = sa_i, PA.TYPE_STRING, sa_i
        stats["safe_application_set"] = True
    else:
        app_node.attrs.append([android_ns_idx, name_idx, sa_i, PA.TYPE_STRING, sa_i])
        stats["safe_application_set"] = True

    # --- usesCleartextTraffic = false ---------------------------------------
    a_ct = PA._find_attr(app_node, strings, "usesCleartextTraffic")
    if a_ct is not None:
        a_ct[2], a_ct[3], a_ct[4] = PA.NO_INDEX, PA.TYPE_INT_BOOLEAN, 0
    else:
        app_node.attrs.append([android_ns_idx, cleartext_idx, PA.NO_INDEX, PA.TYPE_INT_BOOLEAN, 0])
    app_node.attrs = sort_attrs(app_node.attrs)

    # --- component removal + scheme-filter strip + exported backfill -------
    kept_ch: list[PA._Node] = []
    for ch in app_node.children:
        if ch.kind == "elem":
            tag = strings[ch.tag_idx]
            if tag in ("activity", "activity-alias", "service", "receiver", "provider"):
                cname = (PA._get_str_attr(ch, strings, "name") or "").lower()
                if cname in remove_set:
                    stats["components_removed"] += 1
                    continue
                # strip tracking scheme intent-filters on kept components
                if STRIP_SCHEMES:
                    new_sub: list[PA._Node] = []
                    for sub in ch.children:
                        drop_filter = False
                        if sub.kind == "elem" and strings[sub.tag_idx] == "intent-filter":
                            for d in sub.children:
                                if d.kind == "elem" and strings[d.tag_idx] == "data":
                                    sch = PA._get_str_attr(d, strings, "scheme")
                                    if sch and sch in STRIP_SCHEMES:
                                        drop_filter = True
                                        break
                        if drop_filter:
                            stats["scheme_filters_removed"] += 1
                        else:
                            new_sub.append(sub)
                    ch.children = new_sub
                # backfill android:exported on intent-filter components
                has_filter = any(
                    s.kind == "elem" and strings[s.tag_idx] == "intent-filter" for s in ch.children
                )
                if has_filter and PA._find_attr(ch, strings, "exported") is None:
                    ch.attrs.append(b_attr(exported_idx, True))
                    stats["exported_backfilled"] += 1
        kept_ch.append(ch)
    app_node.children = kept_ch

    # --- inject CrashInitProvider + isolated :crash CrashReportActivity -----
    app_node.children.append(PA._make_elem(intern("provider"), sort_attrs([
        s_attr(name_idx, "com.yanggu.office.CrashInitProvider"),
        s_attr(auth_idx, f"{pkg_name}.yanggu.crashinit"),
        b_attr(exported_idx, False),
        i_attr(init_order_idx, 999999, PA.TYPE_INT_DEC),
    ])))
    app_node.children.append(PA._make_elem(intern("activity"), sort_attrs([
        s_attr(name_idx, "com.yanggu.office.CrashReportActivity"),
        s_attr(label_idx, "崩溃检查与诊断日志"),
        b_attr(exported_idx, True),
        s_attr(process_idx, ":crash"),
        r_attr(theme_idx, 0x01030129),  # @android:style/Theme.DeviceDefault.NoActionBar
        i_attr(config_idx, 0x06A0, PA.TYPE_INT_HEX),
    ])))

    # --- serialize ----------------------------------------------------------
    pool_bytes = PA._encode_string_pool_utf16(strings)
    body = bytearray()
    for n in top:
        PA._serialize_node(n, body)
    total = 8 + len(pool_bytes) + len(res_map_bytes) + len(body)
    header = struct.pack("<HHI", PA.CHUNK_AXML_FILE, 8, total)
    return header + pool_bytes + res_map_bytes + bytes(body), stats
