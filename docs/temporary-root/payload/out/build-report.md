# GhostLock54 payload build

运行：https://github.com/bin777707/Yanggu/actions/runs/53235788421

## 符号标定
```
找不到合理的基址（候选：{'min': '0x4400000040', 'stext': '0x251723002517228', '__primary_switched': '0x2517438025173c0', '_text': '0x27c44873b50a5aeb', '_head': '0x9fadeca28c021984', '_stext': '0xf98fdd822cdbcf21'}）
```
## 编译
```
      |                                ^
src/registry.c:22:38: error: invalid digit 'c' in decimal constant
   22 |       .ashmem_misc_fops_off = 0x-2558c8c0b29edb50ULL,
      |                                      ^
src/registry.c:23:27: error: invalid suffix 'x' on integer constant
   23 |       .ashmem_fops_off = 0x-27215aabb4676ddfULL,
      |                           ^
src/registry.c:23:34: error: invalid digit 'a' in decimal constant
   23 |       .ashmem_fops_off = 0x-27215aabb4676ddfULL,
      |                                  ^
src/registry.c:24:28: error: invalid suffix 'x' on integer constant
   24 |       .ashmem_ioctl_off = 0x-2229664ac1800c1fULL,
      |                            ^
src/registry.c:24:37: error: invalid digit 'a' in decimal constant
   24 |       .ashmem_ioctl_off = 0x-2229664ac1800c1fULL,
      |                                     ^
src/registry.c:34:27: error: invalid suffix 'x' on integer constant
   34 |       .noop_llseek_off = 0x-629d421289e1689ULL,
      |                           ^
src/registry.c:34:32: error: invalid digit 'd' in decimal constant
   34 |       .noop_llseek_off = 0x-629d421289e1689ULL,
      |                                ^
src/registry.c:35:25: error: invalid suffix 'x' on integer constant
   35 |       .init_task_off = 0x-2557eed9b29e0164ULL,
      |                         ^
src/registry.c:35:31: error: exponent has no digits
   35 |       .init_task_off = 0x-2557eed9b29e0164ULL,
      |                               ^
src/registry.c:36:27: error: invalid suffix 'x' on integer constant
   36 |       .init_uts_ns_off = 0x-2557ef64b29e01f4ULL,
      |                           ^
src/registry.c:36:33: error: exponent has no digits
   36 |       .init_uts_ns_off = 0x-2557ef64b29e01f4ULL,
      |                                 ^
src/registry.c:37:31: error: invalid suffix 'x' on integer constant
   37 |       .empty_zero_page_off = 0x-24dcee0bb22300c3ULL,
      |                               ^
src/registry.c:37:35: error: invalid digit 'd' in decimal constant
   37 |       .empty_zero_page_off = 0x-24dcee0bb22300c3ULL,
      |                                   ^
src/registry.c:38:31: error: invalid suffix 'x' on integer constant
   38 |       .root_task_group_off = 0x-24d92fe3b21f42a3ULL,
      |                               ^
src/registry.c:38:35: error: invalid digit 'd' in decimal constant
   38 |       .root_task_group_off = 0x-24d92fe3b21f42a3ULL,
      |                                   ^
src/registry.c:39:34: error: invalid suffix 'x' on integer constant
   39 |       .selinux_blob_sizes_off = 0x-26d3b257b419c5efULL,
      |                                  ^
fatal error: too many errors emitted, stopping now [-ferror-limit=]
20 errors generated.
src/q3slide.c:199:28: warning: variable 'last_bucket' set but not used [-Wunused-but-set-variable]
  199 |     int first_bucket = -1, last_bucket = 0;
      |                            ^
1 warning generated.
make: *** [Makefile:166: build/pgim10/bin/preload] Error 1
  试 2 失败，日志尾部：
== 结果 ==
/home/runner/work/Yanggu/Yanggu/build/payload/ghostlock
编译未成功，日志尾部：
```
