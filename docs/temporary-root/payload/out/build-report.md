# GhostLock54 payload build

运行：https://github.com/bin777707/Yanggu/actions/runs/53245137080

## 符号标定
```
   [4] 0000010000000100 000000000000003c 0000000000000000 0000000000000000  |  0000012400000004 0000000000000000 0000000000000000 0000000000000000
   [5] 0000000000000000 0000000000000000 0000000000000000 0000000000000000  |  0000012400000004 0000000000000000 0000000000000000 0000000000000000
   [6] 0000000000000000 0000000000000000 0000000000000000 0000000000000000  |  000001a400000004 0000000000000000 0000000000000000 0000000000000000
   [7] 0000000000000000 0000000000000000 0000000000000000 0000000000000000  |  000001a400000004 0000000000000000 0000000000000000 0000000000000000
符号总数：185419，基址取自 min = 0xffffff8008080000（落在镜像范围内的符号 185419 个）
诊断：raw_text=0xffffff8008080044 min=0xffffff8008080000 max=0xffffff800b3cf000
  random_misc_fops_off             0x02497da0  random_fops
  ashmem_misc_fops_off             0x02c34098  ashmem_misc
  ashmem_fops_off                  0x02412fd8  ashmem_fops
  ashmem_ioctl_off                 0x00168f58  ashmem_ioctl
  ashmem_compat_ioctl_off          0x001690fc  compat_ashmem_ioctl
  ashmem_mmap_off                  0x00169174  ashmem_mmap
  ashmem_open_off                  0x00169290  ashmem_open
  ashmem_release_off               0x0016930c  ashmem_release
  ashmem_show_fdinfo_off           0x00169314  ashmem_show_fdinfo
  ashmem_read_iter_off             0x00168f04  ashmem_read_iter
  configfs_read_file_off           0x00000000  （缺失）
  configfs_write_bin_file_off      0x00000000  （缺失）
  copy_splice_read_off             0x0052afe8  generic_file_splice_read
  noop_llseek_off                  0x004e2050  noop_llseek
  init_task_off                    0x02ca3e20  init_task
  init_uts_ns_off                  0x02ca26b0  init_uts_ns
  empty_zero_page_off              0x02f0a000  empty_zero_page
  root_task_group_off              0x02f1b96c  root_task_group
  selinux_blob_sizes_off           0x02568d18  selinux_blob_sizes
  selinux_enforcing_off            0x02f09001  selinux_state+1(.enforcing)
  security_hook_heads_off          0x02566fd4  security_hook_heads
  kmalloc_caches_off               0x025665c8  kmalloc_caches
  anon_pipe_buf_ops_off            0x0243efb8  anon_pipe_buf_ops
  slide_random_boot_id_data_off    0x032e8828  sysctl_bootid
  slide_sysctl_bootid_off          0x02d1c2f8  random_table+5*64+8(推算)
  slide_loggers_0_1_off            0x02bb3098  loggers
  slide_nfulnl_logger_off          0x02baacd8  nfulnl_logger
  init_cred_off                    0x02caf8fc  init_cred
  panic_scratch_off                0x02f1877c  panic_blink
  dump_skip_zeroes_off             0x03210000  scratch: bss 空隙（arr_read..task_info，37560 字节，镜像里全 0）

缺失 2 项：configfs_read_file_off, configfs_write_bin_file_off（这些功能会不可用，其余照常）

已写出：docs/temporary-root/payload/out/target.h / docs/temporary-root/payload/out/registry-entry.c / docs/temporary-root/payload/out/symbols.json
```
## 符号表日志（尾部 30 行）
```
  | 
=== 3b. 用它的表偏移 + 我们自己的地址解释 ===
[!] 粗筛 84407 个、形状匹配 3 个，都没通过 token_table 校验
[+] 借用日志里的表偏移：{'token_table': '0x1fa172c', 'token_index': '0x1fa1a54', 'markers': '0x1fa0b9c', 'names': '0x1ba64ac', 'num_syms': '0x1ba64a4', 'addresses': '0x1a3465c', 'nsyms_value': '0x2e3c8'}
[+] hint: 直接按日志范围切 token_table 0x01fa172c..0x01fa1a54 成功（808 字节）
[+] hint: num_syms=189384 names=0x01ba64ac，解码成功
[+] hint: 地址表=0x01aed584 步长=4 （4 字节基址相对）
[+] 符号 189384 个，_text=0xffffff8008080044，落在 [text, text+128MiB) 的 189381 个（100.00%）
    _text                0xffffff8008080044  (+0x00000000)
    _stext               0xffffff80080810a8  (+0x00001064)
    init_task            0xffffff800ad23e20  (+0x02ca3ddc)
    init_cred            0xffffff800ad2f8fc  (+0x02caf8b8)
    ashmem_fops          0xffffff800a492fd8  (+0x02412f94)
[+] 已写 build/payload/nm_hint.txt（189384 行）
hint 路线成功 -> 189384 个符号
=== 关键符号抽样 ===
_text	0xffffff8008080044	T
_stext	0xffffff80080810a8	T
ashmem_fops	0xffffff800a492fd8	d
stext	0xffffff800a780000	T
ashmem_misc	0xffffff800acb4098	d
init_task	0xffffff800ad23e20	D
init_cred	0xffffff800ad2f8fc	D
=== 头 3 行 / 尾 2 行 ===
_head	0xffffff8008080040	t
_text	0xffffff8008080044	T
pe_header	0xffffff8008080058	t
init_pg_end	0xffffff8008080000	B
_end	0xffffff8008080000	B
ok=1
```

## 编译
```
  -DTARGET_CONFIG_H=\"targets/pgim10/target.h\" -fPIE -pie -static src/su_daemon.c -fuse-ld=lld -Wl,-rpath-link,/usr/local/lib/android/sdk/ndk/27.3.13750724/toolchains/llvm/prebuilt/linux-x86_64/sysroot/usr/lib/arm-linux-androideabi/28 -L/usr/local/lib/android/sdk/ndk/27.3.13750724/toolchains/llvm/prebuilt/linux-x86_64/sysroot/usr/lib/arm-linux-androideabi/28 -L/usr/local/lib/android/sdk/ndk/27.3.13750724/toolchains/llvm/prebuilt/linux-x86_64/sysroot/usr/lib/arm-linux-androideabi -Wl,-dynamic-linker,/system/bin/linker -o build/pgim10/embed/su_daemon_arm32_static
clang: warning: argument unused during compilation: '-pie' [-Wunused-command-line-argument]
src/su_daemon.c:3:10: fatal error: 'errno.h' file not found
    3 | #include <errno.h>
      |          ^~~~~~~~~
1 error generated.
make: *** [Makefile:144: build/pgim10/embed/su_daemon_arm32_static] Error 1
  试 1 失败，日志尾部：
试 2：PROJECT=pgim10 sh makedist.sh（自动下载并缓存 NDK r29）
== 结果 ==
/home/runner/work/Yanggu/Yanggu/build/payload/ghostlock
/home/runner/work/Yanggu/Yanggu/build/payload/ghostlock/dist/ghostlock-pgim10-v1.0.0
/home/runner/work/Yanggu/Yanggu/build/payload/ghostlock/dist/ghostlock-pgim10-v1.0.0.zip
编译成功
=compiler-rt --unwindlib=none -march=armv7-a -mfloat-abi=softfp -O2 -g0 -Wall -Wextra -Isrc  -Wno-unused-parameter -Wno-sign-compare -Wno-unused-function \
  -DTARGET_CONFIG_H=\"targets/pgim10/target.h\" -fPIE -pie -static src/su_daemon.c -fuse-ld=lld -Wl,-rpath-link,/usr/local/lib/android/sdk/ndk/27.3.13750724/toolchains/llvm/prebuilt/linux-x86_64/sysroot/usr/lib/arm-linux-androideabi/28 -L/usr/local/lib/android/sdk/ndk/27.3.13750724/toolchains/llvm/prebuilt/linux-x86_64/sysroot/usr/lib/arm-linux-androideabi/28 -L/usr/local/lib/android/sdk/ndk/27.3.13750724/toolchains/llvm/prebuilt/linux-x86_64/sysroot/usr/lib/arm-linux-androideabi -Wl,-dynamic-linker,/system/bin/linker -o build/pgim10/embed/su_daemon_arm32_static
clang: warning: argument unused during compilation: '-pie' [-Wunused-command-line-argument]
src/su_daemon.c:3:10: fatal error: 'errno.h' file not found
    3 | #include <errno.h>
      |          ^~~~~~~~~
1 error generated.
make: *** [Makefile:144: build/pgim10/embed/su_daemon_arm32_static] Error 1
  试 1 失败，日志尾部：
试 2：PROJECT=pgim10 sh makedist.sh（自动下载并缓存 NDK r29）
Fetching android-ndk-r29-linux.zip
Unpacking toolchain
Fetching platform-tools-linux.zip
Fetching platform-tools-darwin.zip
Fetching platform-tools-windows.zip
Building GhostLock 1.0.0 for pgim10
clang: warning: argument unused during compilation: '-pie' [-Wunused-command-line-argument]
clang: warning: argument unused during compilation: '-pie' [-Wunused-command-line-argument]
src/q3slide.c:199:28: warning: variable 'last_bucket' set but not used [-Wunused-but-set-variable]
  199 |     int first_bucket = -1, last_bucket = 0;
      |                            ^
1 warning generated.

Wrote /home/runner/work/Yanggu/Yanggu/build/payload/ghostlock/dist/ghostlock-pgim10-v1.0.0.zip
        0  2027-01-02 04:02   ghostlock-pgim10-v1.0.0/
      605  2027-01-02 04:02   ghostlock-pgim10-v1.0.0/README.md
     7671  2027-01-02 04:02   ghostlock-pgim10-v1.0.0/root.sh
      138  2027-01-02 04:02   ghostlock-pgim10-v1.0.0/root.bat
        6  2027-01-02 04:02   ghostlock-pgim10-v1.0.0/VERSION
        0  2027-01-02 04:02   ghostlock-pgim10-v1.0.0/bin/
  5548360  2027-01-02 04:02   ghostlock-pgim10-v1.0.0/bin/preload
        0  2027-01-02 04:02   ghostlock-pgim10-v1.0.0/bin/linux/
 11114880  2027-01-02 04:02   ghostlock-pgim10-v1.0.0/bin/linux/adb
        0  2027-01-02 04:02   ghostlock-pgim10-v1.0.0/bin/windows/
  8659608  2027-01-02 04:02   ghostlock-pgim10-v1.0.0/bin/windows/adb.exe
    73368  2027-01-02 04:02   ghostlock-pgim10-v1.0.0/bin/windows/AdbWinUsbApi.dll
   108184  2027-01-02 04:02   ghostlock-pgim10-v1.0.0/bin/windows/AdbWinApi.dll
        0  2027-01-02 04:02   ghostlock-pgim10-v1.0.0/bin/mac/
 19722944  2027-01-02 04:02   ghostlock-pgim10-v1.0.0/bin/mac/adb
     8563  2027-01-02 04:02   ghostlock-pgim10-v1.0.0/root.ps1
0534c70f9559b90f1e5ca554eae64e9c41b00d9a77924ab3b47a78cc91454687  /home/runner/work/Yanggu/Yanggu/build/payload/ghostlock/dist/ghostlock-pgim10-v1.0.0.zip
== 结果 ==
/home/runner/work/Yanggu/Yanggu/build/payload/ghostlock
/home/runner/work/Yanggu/Yanggu/build/payload/ghostlock/dist/ghostlock-pgim10-v1.0.0
/home/runner/work/Yanggu/Yanggu/build/payload/ghostlock/dist/ghostlock-pgim10-v1.0.0.zip
编译成功
```
