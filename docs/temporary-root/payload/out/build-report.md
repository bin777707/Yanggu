# GhostLock54 payload build

运行：https://github.com/bin777707/Yanggu/actions/runs/53235227897

## 符号标定
```
符号总数：185419，_text=_text=0x27c44873b50a5aeb
  random_misc_fops_off             0x-270a9b43b450adeb  random_fops
  ashmem_misc_fops_off             0x-2558c8c0b29edb50  ashmem_misc
  ashmem_fops_off                  0x-27215aabb4676ddf  ashmem_fops
  ashmem_ioctl_off                 0x-2229664ac1800c1f  ashmem_ioctl
  ashmem_compat_ioctl_off          0x623176b08824a118  compat_ashmem_ioctl
  ashmem_mmap_off                  0xace0305771ae16e  ashmem_mmap
  ashmem_open_off                  0x1295cf0e8899c976  ashmem_open
  ashmem_release_off               0x3046ac5781c94196  ashmem_release
  ashmem_show_fdinfo_off           0x9dd700250cff0263  ashmem_show_fdinfo
  ashmem_read_iter_off             0x8ce2b6a76d80bc54  ashmem_read_iter
  configfs_read_file_off           0x00000000  （缺失）
  configfs_write_bin_file_off      0x00000000  （缺失）
  copy_splice_read_off             0x25321524e27b2d86  generic_file_splice_read
  noop_llseek_off                  0x-629d421289e1689  noop_llseek
  init_task_off                    0x-2557eed9b29e0164  init_task
  init_uts_ns_off                  0x-2557ef64b29e01f4  init_uts_ns
  empty_zero_page_off              0x-24dcee0bb22300c3  empty_zero_page
  root_task_group_off              0x-24d92fe3b21f42a3  root_task_group
  selinux_blob_sizes_off           0x-26d3b257b419c5ef  selinux_blob_sizes
  selinux_enforcing_off            0x00000000  （缺失）
  security_hook_heads_off          0x-26d3be6fb419d183  security_hook_heads
  kmalloc_caches_off               0x-26d3d64fb419e953  kmalloc_caches
  anon_pipe_buf_ops_off            0x-2717c34fb45dd5e7  anon_pipe_buf_ops
  slide_random_boot_id_data_off    0x00000000  （缺失）
  slide_sysctl_bootid_off          0x-24d35d7bb2196ffb  sysctl_bootid
  slide_loggers_0_1_off            0x-255d6c4bb2a37edb  loggers
  slide_nfulnl_logger_off          0x-255dca0bb2a3dc9b  nfulnl_logger
  init_cred_off                    0x-2557b0a3b29dc343  init_cred
  panic_scratch_off                0x-24d96013b21f7293  panic_blink
  dump_skip_zeroes_off             0x00000000  （缺失）

缺失 5 项：configfs_read_file_off, configfs_write_bin_file_off, selinux_enforcing_off, slide_random_boot_id_data_off, dump_skip_zeroes_off（这些功能会不可用，其余照常）

已写出：docs/temporary-root/payload/out/target.h / docs/temporary-root/payload/out/registry-entry.c / docs/temporary-root/payload/out/symbols.json
```
## 编译
```
== 克隆 https://github.com/R0rt1z2/GhostLock (5.4) ==
commit: a8c48bd
== 安装 target ==
== 打 registry 补丁 ==
registry.c 已插入 1 个条目（39 行）
== 编译 ==
build/payload/build.log: No such file or directory (os error 2)
使用 NDK：/usr/local/lib/android/sdk/ndk/27.3.13750724
```
