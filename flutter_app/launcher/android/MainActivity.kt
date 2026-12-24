package app.shuyi.journal

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

/// 桌面图标切换：Dart 只记录“想要的图标”，真正切换在应用退出（进入后台）时进行，
/// 通过启用对应的 activity-alias（Icon_<配色>_<明暗>）并停用旧的。
/// open：各桌面图标变体的 Activity（LaunchVariants.kt 中的 Launch_<变体>）继承它，以携带各自的启动主题
open class MainActivity : FlutterActivity() {
    private val prefs by lazy { getSharedPreferences("launcher_icon", Context.MODE_PRIVATE) }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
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
                    else -> result.notImplemented()
                }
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
