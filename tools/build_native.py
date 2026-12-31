#!/usr/bin/env python3
"""书忆 · 原生 Android APK 构建（纯 Java / Android Framework，无 WebView、无 Gradle）"""
import os, shutil, subprocess, sys, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APP = ROOT / 'native_app'
DIST = ROOT / 'dist'
TC = Path(os.environ.get('SHUYI_TOOLCHAIN', ROOT / '.cache' / 'toolchain'))
VERSION = '3.0.5'
CODE = '35'
APK_NAME = f'书忆-原生版-v{VERSION}.apk'

def run(cmd, **kw):
    p = subprocess.run([str(x) for x in cmd], capture_output=True, text=True, **kw)
    if p.returncode:
        print('FAILED:', ' '.join(str(x) for x in cmd))
        print(p.stdout[-3000:], p.stderr[-3000:])
        sys.exit(p.returncode)
    return p.stdout

def main():
    jdks = sorted((TC / 'extract').glob('jdk-17*'))
    java = jdks[0] if jdks else (Path(os.environ['JAVA_HOME']) if os.environ.get('JAVA_HOME') else None)
    if not java or not (java / 'bin' / 'javac').exists(): sys.exit('JDK17 未找到')
    env = dict(os.environ, JAVA_HOME=str(java), PATH=str(java / 'bin') + os.pathsep + os.environ['PATH'])
    sdk = (TC / 'android-sdk') if (TC / 'android-sdk' / 'platforms' / 'android-34' / 'android.jar').exists() else Path(os.environ.get('ANDROID_HOME', os.environ.get('ANDROID_SDK_ROOT', '')))
    if not sdk or not (sdk / 'platforms' / 'android-34' / 'android.jar').exists(): sys.exit('Android SDK 34 未找到')
    bts = sorted((sdk / 'build-tools').glob('34.*'))
    bt = bts[-1] if bts else sorted((sdk / 'build-tools').iterdir())[-1]
    android_jar = sdk / 'platforms' / 'android-34' / 'android.jar'
    out = Path('/tmp/shuyi_native_build')
    if out.exists(): shutil.rmtree(out)
    (out / 'classes').mkdir(parents=True)
    (out / 'res.zip').parent.mkdir(exist_ok=True)

    # 1. Java 编译
    srcs = sorted((APP / 'src' / 'app' / 'shuyi' / 'journal').glob('*.java'))
    run([java / 'bin' / 'javac', '-encoding', 'UTF-8', '-source', '8', '-target', '8',
         '-classpath', android_jar, '-d', out / 'classes'] + srcs, env=env)
    print('[1/6] Java 编译完成', len(srcs), '文件')

    # 2. DEX
    run([bt / 'd8', '--min-api', '26', '--output', out, *sorted((out / 'classes' / 'app' / 'shuyi' / 'journal').glob('*.class'))], env=env)
    print('[2/6] DEX 生成完成')

    # 3. 资源编译与链接
    run([bt / 'aapt2', 'compile', '--dir', APP / 'res', '-o', out / 'res.zip'], env=env)
    run([bt / 'aapt2', 'link', '-I', android_jar, '--auto-add-overlay',
         '--manifest', APP / 'AndroidManifest.xml', '-A', APP / 'assets',
         '-o', out / 'unsigned.apk', out / 'res.zip'], env=env)
    print('[3/6] 资源与清单链接完成')

    # 4. 合并 classes.dex
    with zipfile.ZipFile(out / 'unsigned.apk', 'a') as z:
        z.write(out / 'classes.dex', 'classes.dex')

    # 5. 对齐与签名
    stable = ROOT / 'tools' / 'shuyi-release.jks'
    keystore = stable if stable.exists() else (TC / 'shuyi-release.jks')
    keystore.parent.mkdir(parents=True, exist_ok=True)
    if not keystore.exists():
        run([java / 'bin' / 'keytool', '-genkeypair', '-keystore', keystore,
             '-storepass', 'shuyi2026', '-keypass', 'shuyi2026', '-alias', 'shuyi',
             '-keyalg', 'RSA', '-validity', '10000', '-dname', 'CN=Shuyi'], env=env)
    run([bt / 'zipalign', '-f', '4', out / 'unsigned.apk', out / 'aligned.apk'], env=env)
    run([bt / 'apksigner', 'sign', '--ks', keystore, '--ks-pass', 'pass:shuyi2026',
         '--key-pass', 'pass:shuyi2026', '--out', out / 'signed.apk', out / 'aligned.apk'], env=env)
    run([bt / 'apksigner', 'verify', out / 'signed.apk'], env=env)
    print('[5/6] 对齐与 v1/v2 签名校验通过')

    # 6. 输出
    DIST.mkdir(exist_ok=True)
    target = DIST / APK_NAME
    shutil.copyfile(out / 'signed.apk', target)
    print('[6/6] APK:', target, target.stat().st_size, 'bytes')
    badging = run([bt / 'aapt2', 'dump', 'badging', target], env=env).splitlines()[:3]
    for line in badging: print('  ', line)

    srczip = DIST / f'书忆-原生源码-v{VERSION}.zip'
    with zipfile.ZipFile(srczip, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        for f in APP.rglob('*'):
            if f.is_file(): z.write(f, 'native_app/' + str(f.relative_to(APP)))
        z.write(ROOT / 'tools' / 'build_native.py', 'tools/build_native.py')
    print('源码包:', srczip, srczip.stat().st_size, 'bytes')

if __name__ == '__main__':
    main()
