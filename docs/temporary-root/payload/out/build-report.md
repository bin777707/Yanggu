# GhostLock54 payload build

运行：https://github.com/bin777707/Yanggu/actions/runs/53240681076

## 符号标定
```
找不到合理的基址（候选：{'min': '0x4400000040', 'stext': '0x251723002517228', '__primary_switched': '0x2517438025173c0', '_text': '0x27c44873b50a5aeb', '_head': '0x9fadeca28c021984', '_stext': '0xf98fdd822cdbcf21'}）
```
## 符号表日志（尾部 30 行）
```
ver 1.4.0
=== 3. kallsyms-finder（只借它定位各个表）===
  | [+] Found kallsyms_num_syms at file offset 0x01ba64a4
  | [+] Null addresses overall: 0.000528028 %
  | [+] Found kallsyms_addresses at file offset 0x01a3465c
  | [+] Guessed the base address using the first_symbol_virtual_address fallback heuristic (9fadeca28c020000)
  | [+] Symbol types => ['B', 'D', 'R', 'T', 'V', 'W', 'b', 'd', 'r', 't']
  | 
=== 3b. 用它的表偏移 + 我们自己的地址解释 ===
[!] 粗筛命中 84407 个位置，形状匹配 74013 个，都没通过 token_table 校验
[+] 借用日志里的表偏移：{'token_table': '0x1fa172c', 'token_index': '0x1fa1a54', 'markers': '0x1fa0b9c', 'names': '0x1ba64ac', 'num_syms': '0x1ba64a4', 'addresses': '0x1a3465c', 'nsyms_value': '0x2e3c8'}
[!] hint 给的 token_index 0x01fa1a54 附近找不到 token_table
找不到 kallsyms_token_index
=== 3c. 最后兜底：直接用 kallsyms-finder 的地址（可能不准）===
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
