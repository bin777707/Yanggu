# spike-booksource — Tachiyomi 扩展 APK 静态检查器（零构建 Spike）

对真实的 Tachiyomi 扩展 APK 做静态逆向，验证「Mihon 私有扩展」加载路线的各项假设
（manifest 契约、入口类实例化、宿主 ABI 面、依赖打包/类加载要求），**不需要 Android SDK**。

## 用法

```sh
python3 -m venv venv && venv/bin/pip install androguard
venv/bin/python inspect_extension.py path/to/extension.apk [more.apk ...] \
    --json report.json --abi-union
```

输出：

- stdout：每个 APK 的 manifest 元数据、入口类/构造器、签名指纹、依赖族统计；
- `--json`：完整机器可读报告；
- `--abi-union`：所有 APK 的宿主 ABI 联合清单（类 + 成员签名）——即宿主 shim 的实现规格。

## 已有产物

- `abi-union-1.4.txt`：对 9 个真实扩展（extensions-lib 1.4 时代，见
  [`docs/mihon-route-spike.md`](../../docs/mihon-route-spike.md)）导出的宿主 ABI 联合清单
  （38 类 / 123 方法引用）。M1 实现 `:tachiyomi-api` shim 时以它做验收清单。

## 实现说明

- APK/AXML 解析用 [androguard](https://pypi.org/project/androguard/)（唯一依赖）；
- dex 表（string/type/proto/field/method/class_def/class_data）由脚本内置的迷你解析器直接读取，
  不依赖分析 API，输出稳定可复现。
