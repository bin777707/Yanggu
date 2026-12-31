package app.shuyi.journal

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.drawable.ColorDrawable
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import java.util.Calendar
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

/// 桌面图标切换：Dart 只记录“想要的图标”，真正切换在应用退出（进入后台）时进行，
/// 通过启用对应的 activity-alias（Icon_<配色>_<明暗>，都指向本 Activity）并停用旧的。启动页不随图标变化。
class MainActivity : FlutterActivity() {
    private val prefs by lazy { getSharedPreferences("launcher_icon", Context.MODE_PRIVATE) }
    private var reviewChannel: MethodChannel? = null
    private var pendingTap = false
    private var permResult: MethodChannel.Result? = null

    companion object {
        const val EXTRA_REVIEW = "open_review"
    }

    // 启动第一帧：用上次保存的主题背景色作为窗口底色（Flutter 绘制前即可见），避免先闪出默认颜色
    override fun onCreate(savedInstanceState: Bundle?) {
        if (prefs.contains("window_bg")) {
            window.setBackgroundDrawable(ColorDrawable(prefs.getInt("window_bg", 0)))
        }
        super.onCreate(savedInstanceState)
        // 从提醒通知冷启动：记下，等 Dart 启动后来取（取后清除，旋转屏幕等重建时不会重复打开）
        if (intent?.getBooleanExtra(EXTRA_REVIEW, false) == true) {
            pendingTap = true
            intent?.removeExtra(EXTRA_REVIEW)
        }
    }

    // 应用已在运行时点击提醒通知：直接通知 Dart 打开回顾
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (intent.getBooleanExtra(EXTRA_REVIEW, false)) {
            intent.removeExtra(EXTRA_REVIEW)
            reviewChannel?.invokeMethod("tap", null)
        }
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        // 系统信息：横屏侧栏显示的电量百分比（读取失败返回 -1）
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "shuyi/system")
            .setMethodCallHandler { call, result ->
                if (call.method == "batteryLevel") {
                    val bm = getSystemService(Context.BATTERY_SERVICE) as BatteryManager
                    val level = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
                    result.success(if (level in 0..100) level else -1)
                } else {
                    result.notImplemented()
                }
            }
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "shuyi/launcher_icon")
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "setVariant" -> {
                        val v = call.argument<String>("variant")
                        if (v.isNullOrEmpty()) {
                            result.error("arg", "variant is required", null)
                        } else {
                            prefs.edit().putString("pending", v).apply()
                            result.success(true)
                        }
                    }
                    "setWindowBackground" -> {
                        val c = call.argument<Number>("color")
                        if (c != null) prefs.edit().putInt("window_bg", c.toInt()).apply()
                        result.success(true)
                    }
                    else -> result.notImplemented()
                }
            }
        // 写日记提醒：定时、取消、通知权限、取得“点击通知”的启动标记
        val ch = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "shuyi/reminder")
        reviewChannel = ch
        ch.setMethodCallHandler { call, result ->
            when (call.method) {
                "schedule" -> {
                    val h = call.argument<Int>("hour") ?: 21
                    val m = call.argument<Int>("minute") ?: 0
                    Reminder.prefs(this).edit().putBoolean("on", true).putInt("hour", h).putInt("minute", m).apply()
                    Reminder.ensureChannel(this)
                    Reminder.schedule(this, Reminder.nextTrigger(h, m))
                    result.success(true)
                }
                "cancel" -> {
                    Reminder.prefs(this).edit().putBoolean("on", false).apply()
                    Reminder.cancel(this)
                    result.success(true)
                }
                "requestNotificationPermission" -> {
                    if (Build.VERSION.SDK_INT < 33 ||
                        checkSelfPermission("android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED
                    ) {
                        result.success(true)
                    } else {
                        permResult = result
                        requestPermissions(arrayOf("android.permission.POST_NOTIFICATIONS"), 4321)
                    }
                }
                "takeLaunchTap" -> {
                    val v = pendingTap
                    pendingTap = false
                    result.success(v)
                }
                else -> result.notImplemented()
            }
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 4321) {
            permResult?.success(grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED)
            permResult = null
        }
    }

    override fun onStop() {
        super.onStop()
        applyPendingIcon()
    }

    private fun applyPendingIcon() {
        val target = prefs.getString("pending", null) ?: return
        val current = prefs.getString("current", "shuyi_light") ?: "shuyi_light"
        if (target == current) return
        val pm = packageManager
        try {
            // 先启用新图标，再停用旧图标，避免桌面出现空缺；DONT_KILL_APP 保证不强制结束应用
            pm.setComponentEnabledSetting(
                ComponentName(packageName, "$packageName.Icon_$target"),
                PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                PackageManager.DONT_KILL_APP,
            )
            pm.setComponentEnabledSetting(
                ComponentName(packageName, "$packageName.Icon_$current"),
                PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                PackageManager.DONT_KILL_APP,
            )
            prefs.edit().putString("current", target).apply()
        } catch (e: IllegalArgumentException) {
            // 变体名不存在时忽略，保持当前图标
        }
    }
}

/// 写日记提醒的原生部分：AlarmManager 定时，到点发通知，每天重新登记下一次
object Reminder {
    const val PREFS = "reminder"
    const val CHANNEL_ID = "diary_reminder"
    const val NOTIF_ID = 7101
    const val ACTION = "app.shuyi.journal.REMIND"

    fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /// 下一次触发时间：今天的该时刻已过则为明天
    fun nextTrigger(hour: Int, minute: Int): Long {
        val c = Calendar.getInstance()
        c.set(Calendar.HOUR_OF_DAY, hour)
        c.set(Calendar.MINUTE, minute)
        c.set(Calendar.SECOND, 0)
        c.set(Calendar.MILLISECOND, 0)
        if (c.timeInMillis <= System.currentTimeMillis()) c.add(Calendar.DAY_OF_YEAR, 1)
        return c.timeInMillis
    }

    private fun pendingFor(ctx: Context): PendingIntent {
        val i = Intent(ctx, ReminderReceiver::class.java).setAction(ACTION)
        return PendingIntent.getBroadcast(ctx, NOTIF_ID, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    fun schedule(ctx: Context, at: Long) {
        val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val pi = pendingFor(ctx)
        try {
            if (Build.VERSION.SDK_INT >= 23) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
            else am.setExact(AlarmManager.RTC_WAKEUP, at, pi)
        } catch (e: SecurityException) {
            // 未获准精确闹钟（Android 12+ 可能如此）：退回为允许小幅延迟的闹钟
            am.set(AlarmManager.RTC_WAKEUP, at, pi)
        }
    }

    fun cancel(ctx: Context) {
        val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        am.cancel(pendingFor(ctx))
    }

    fun ensureChannel(ctx: Context) {
        if (Build.VERSION.SDK_INT >= 26) {
            val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.createNotificationChannel(NotificationChannel(CHANNEL_ID, "写日记提醒", NotificationManager.IMPORTANCE_DEFAULT))
        }
    }

    fun showNotification(ctx: Context) {
        if (Build.VERSION.SDK_INT >= 33 &&
            ctx.checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED
        ) return
        ensureChannel(ctx)
        val open = Intent(ctx, MainActivity::class.java)
            .putExtra(MainActivity.EXTRA_REVIEW, true)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        val pi = PendingIntent.getActivity(ctx, NOTIF_ID, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        @Suppress("DEPRECATION")
        val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(ctx, CHANNEL_ID) else Notification.Builder(ctx)
        val n = b.setSmallIcon(ctx.applicationInfo.icon)
            .setContentTitle("书忆")
            .setContentText("该写日记啦。点开看看上次这个时候写了什么")
            .setContentIntent(pi)
            .setAutoCancel(true)
            .build()
        (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(NOTIF_ID, n)
    }
}

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent?) {
        val p = Reminder.prefs(ctx)
        if (!p.getBoolean("on", false)) return
        Reminder.showNotification(ctx)
        // 登记明天的同一时刻
        Reminder.schedule(ctx, Reminder.nextTrigger(p.getInt("hour", 21), p.getInt("minute", 0)))
    }
}

/// 重启手机后，重新登记提醒（闹钟不会跨重启保留）
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent?) {
        if (intent?.action != Intent.ACTION_BOOT_COMPLETED) return
        val p = Reminder.prefs(ctx)
        if (!p.getBoolean("on", false)) return
        Reminder.schedule(ctx, Reminder.nextTrigger(p.getInt("hour", 21), p.getInt("minute", 0)))
    }
}
