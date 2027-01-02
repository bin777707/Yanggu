# GhostLock54 payload build

运行：https://github.com/bin777707/Yanggu/actions/runs/53239861766

## 符号标定
```
找不到合理的基址（候选：{'min': '0x4400000040', 'stext': '0x251723002517228', '__primary_switched': '0x2517438025173c0', '_text': '0x27c44873b50a5aeb', '_head': '0x9fadeca28c021984', '_stext': '0xf98fdd822cdbcf21'}）
```
## 符号表日志（尾部 30 行）
```
=== 1. 自研 kallsyms 解析器（基址取自镜像里的 kallsyms_relative_base，不猜）===
找不到 kallsyms_token_index
kallsyms_extract 失败，走回退路线
=== 2. 安装 vmlinux-to-elf（回退路线才需要）===
ver 1.4.0
=== 3. kallsyms-finder（直接输出符号表）===
  | [+] Null addresses overall: 0.000528028 %
  | [+] Found kallsyms_addresses at file offset 0x01a3465c
  | [+] Guessed the base address using the first_symbol_virtual_address fallback heuristic (9fadeca28c020000)
  | [+] Symbol types => ['B', 'D', 'R', 'T', 'V', 'W', 'b', 'd', 'r', 't']
  | 
kallsyms-finder -> 189384 个符号
=== 关键符号抽样 ===
_text	0x27c44873b50a5aeb
_stext	0xf98fdd822cdbcf21
ashmem_fops	0x00a2edc800a2ed0c
stext	0x0251723002517228
ashmem_misc	0x026b7fb3026b7f9b
init_task	0x026c599a026c5987
init_cred	0x026c97d0026c97a8
=== 头 3 行 / 尾 2 行 ===
_head	0x9fadeca28c021984
_text	0x27c44873b50a5aeb
pe_header	0x5308e5cc4db8b2c0
init_pg_end	0x0334c0000334b0f8
_end	0x0334f0000334f000
ok=1
```

## 编译
```
(无)
```
