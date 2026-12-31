package com.yanggu.link

import android.annotation.SuppressLint
import android.bluetooth.BluetoothManager
import android.bluetooth.le.AdvertiseCallback
import android.bluetooth.le.AdvertiseData
import android.bluetooth.le.AdvertiseSettings
import android.bluetooth.le.BluetoothLeAdvertiser
import android.bluetooth.le.BluetoothLeScanner
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.wifi.WifiManager
import android.net.wifi.WifiNetworkSpecifier
import android.os.Build
import android.os.Handler
import android.os.Looper
import io.flutter.plugin.common.BinaryMessenger
import io.flutter.plugin.common.EventChannel
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel

/**
 * 近场能力（仅 Android）：
 * - link/nearby：
 *   - startBle(ip, port) / stopBle：BLE 广播本机 IPv4 + 端口，同时扫描附近的广播。
 *   - startHotspot / stopHotspot：开启本地热点（LocalOnlyHotspot），返回 ssid 与密码。
 *   - joinHotspot(ssid, password) / leaveHotspot：加入对方的热点，并把进程网络绑定到该热点。
 * - link/nearby/events：扫描到的 BLE 广播 {ip, port}。
 *
 * BLE 只负责给出地址线索，设备身份仍然通过 HTTP 验证（与组播发现一致）。
 */
@SuppressLint("MissingPermission", "NewApi")
class LinkNearby(private val context: Context, messenger: BinaryMessenger) {
    private val main = Handler(Looper.getMainLooper())
    private var sink: EventChannel.EventSink? = null

    private var advertiser: BluetoothLeAdvertiser? = null
    private var advertiseCb: AdvertiseCallback? = null
    private var scanner: BluetoothLeScanner? = null
    private var scanCb: ScanCallback? = null
    private var reservation: WifiManager.LocalOnlyHotspotReservation? = null
    private var joinCb: ConnectivityManager.NetworkCallback? = null

    // 自用的厂商 ID（0x4C4E，ASCII "LN"）。仅供个人使用；公开发布前需向蓝牙 SIG 申请正式 ID。
    private val companyId = 0x4C4E
    private val magic: Byte = 0x4C // 'L'

    init {
        MethodChannel(messenger, "link/nearby").setMethodCallHandler { call, result ->
            handle(call, result)
        }
        EventChannel(messenger, "link/nearby/events").setStreamHandler(object : EventChannel.StreamHandler {
            override fun onListen(arguments: Any?, events: EventChannel.EventSink?) {
                sink = events
            }

            override fun onCancel(arguments: Any?) {
                sink = null
            }
        })
    }

    fun dispose() {
        stopBle()
        stopHotspot()
        leaveHotspot()
    }

    private fun handle(call: MethodCall, result: MethodChannel.Result) {
        when (call.method) {
            "startBle" -> result.success(startBle(call.argument<String>("ip"), call.argument<Int>("port")))
            "stopBle" -> {
                stopBle()
                result.success(null)
            }
            "startHotspot" -> startHotspot(result)
            "stopHotspot" -> {
                stopHotspot()
                result.success(null)
            }
            "joinHotspot" -> joinHotspot(call.argument<String>("ssid"), call.argument<String>("password"), result)
            "leaveHotspot" -> {
                leaveHotspot()
                result.success(null)
            }
            else -> result.notImplemented()
        }
    }

    // ------------------------------------------------------------ BLE

    private fun startBle(ip: String?, port: Int?): Boolean {
        stopBle()
        if (ip == null || port == null) return false
        val octets = ip.split(".").mapNotNull { it.toIntOrNull() }
        if (octets.size != 4) return false
        val manager = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager ?: return false
        val adapter = manager.adapter ?: return false
        if (!adapter.isEnabled) return false

        // 负载 7 字节：魔数 'L' + IPv4 四字节 + 端口两字节。
        val payload = byteArrayOf(
            magic,
            octets[0].toByte(),
            octets[1].toByte(),
            octets[2].toByte(),
            octets[3].toByte(),
            (port shr 8).toByte(),
            port.toByte(),
        )

        val adv = adapter.bluetoothLeAdvertiser
        if (adv != null) {
            val cb = object : AdvertiseCallback() {}
            advertiser = adv
            advertiseCb = cb
            adv.startAdvertising(
                AdvertiseSettings.Builder()
                    .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_POWER)
                    .setConnectable(false)
                    .build(),
                AdvertiseData.Builder()
                    .setIncludeDeviceName(false)
                    .addManufacturerData(companyId, payload)
                    .build(),
                cb,
            )
        }

        val sc = adapter.bluetoothLeScanner
        if (sc != null) {
            val cb = object : ScanCallback() {
                override fun onScanResult(callbackType: Int, result: ScanResult) {
                    handleScan(result)
                }

                override fun onBatchScanResults(results: MutableList<ScanResult>) {
                    for (r in results) handleScan(r)
                }
            }
            scanner = sc
            scanCb = cb
            sc.startScan(
                null,
                ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_POWER).build(),
                cb,
            )
        }
        return true
    }

    private fun handleScan(result: ScanResult) {
        val data = result.scanRecord?.getManufacturerSpecificData(companyId) ?: return
        if (data.size < 7 || data[0] != magic) return
        val ip = "${data[1].toInt() and 0xFF}.${data[2].toInt() and 0xFF}." +
            "${data[3].toInt() and 0xFF}.${data[4].toInt() and 0xFF}"
        val port = ((data[5].toInt() and 0xFF) shl 8) or (data[6].toInt() and 0xFF)
        main.post {
            sink?.success(mapOf("ip" to ip, "port" to port))
        }
    }

    private fun stopBle() {
        val cb = advertiseCb
        if (cb != null) advertiser?.stopAdvertising(cb)
        advertiseCb = null
        advertiser = null
        val sc = scanCb
        if (sc != null) scanner?.stopScan(sc)
        scanCb = null
        scanner = null
    }

    // ------------------------------------------------------------ 热点

    @Suppress("DEPRECATION")
    private fun startHotspot(result: MethodChannel.Result) {
        if (Build.VERSION.SDK_INT < 26) {
            result.error("unsupported", "热点直连需要 Android 8.0 及以上", null)
            return
        }
        stopHotspot()
        val wifi = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
        var replied = false
        wifi.startLocalOnlyHotspot(
            object : WifiManager.LocalOnlyHotspotCallback() {
                override fun onStarted(res: WifiManager.LocalOnlyHotspotReservation) {
                    reservation = res
                    val ssid: String?
                    val pass: String?
                    if (Build.VERSION.SDK_INT >= 30) {
                        ssid = res.softApConfiguration.ssid
                        pass = res.softApConfiguration.passphrase
                    } else {
                        ssid = res.wifiConfiguration?.SSID?.trim('"')
                        pass = res.wifiConfiguration?.preSharedKey?.trim('"')
                    }
                    if (!replied) {
                        replied = true
                        main.post {
                            result.success(mapOf("ssid" to ssid, "password" to pass))
                        }
                    }
                }

                override fun onStopped() {
                    reservation = null
                }

                override fun onFailed(reason: Int) {
                    if (!replied) {
                        replied = true
                        main.post {
                            result.error("hotspot", "热点启动失败（代码 $reason）", null)
                        }
                    }
                }
            },
            main,
        )
    }

    private fun stopHotspot() {
        reservation?.close()
        reservation = null
    }

    private fun joinHotspot(ssid: String?, password: String?, result: MethodChannel.Result) {
        if (Build.VERSION.SDK_INT < 29 || ssid == null || ssid.isEmpty() || password == null || password.isEmpty()) {
            result.success(false)
            return
        }
        leaveHotspot()
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val spec = WifiNetworkSpecifier.Builder()
            .setSsid(ssid)
            .setWpa2Passphrase(password)
            .build()
        val request = NetworkRequest.Builder()
            .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
            .removeCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            .setNetworkSpecifier(spec)
            .build()
        var replied = false
        val cb = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                // 把本进程的网络绑定到热点，之后的 UDP / HTTP 都走热点网络。
                cm.bindProcessToNetwork(network)
                if (!replied) {
                    replied = true
                    main.post { result.success(true) }
                }
            }

            override fun onUnavailable() {
                if (!replied) {
                    replied = true
                    main.post { result.success(false) }
                }
            }
        }
        joinCb = cb
        cm.requestNetwork(request, cb, 30000)
    }

    private fun leaveHotspot() {
        val cb = joinCb
        joinCb = null
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        if (cb != null) {
            try {
                cm.unregisterNetworkCallback(cb)
            } catch (e: Exception) {
                // 已经注销过则忽略。
            }
        }
        if (Build.VERSION.SDK_INT >= 23) {
            cm.bindProcessToNetwork(null)
        }
    }
}
