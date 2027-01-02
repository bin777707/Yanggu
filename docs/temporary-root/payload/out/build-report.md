# GhostLock54 payload build

运行：https://github.com/bin777707/Yanggu/actions/runs/53238396091

## 符号标定
```
(无)
```
## 符号表日志（尾部 30 行）
```
[~]     - Documentation/process/changes.rst: https://git.kernel.org/pub/scm/linux/kernel/git/torvalds/linux.git/tree/Documentation/process/changes.rst?id=v5.4
[+]   Architecture arm64 (EM_AARCH64) supports 64-bit, big-endian, little-endian
[~]     - Documentation/arm64/booting.rst: https://git.kernel.org/pub/scm/linux/kernel/git/torvalds/linux.git/tree/Documentation/arm64/booting.rst?id=v5.4
[~]     - arch/arm64/kernel/vmlinux.lds.S: https://git.kernel.org/pub/scm/linux/kernel/git/torvalds/linux.git/tree/arch/arm64/kernel/vmlinux.lds.S?id=v5.4
[~]     - arch/arm64/kernel/head.S: https://git.kernel.org/pub/scm/linux/kernel/git/torvalds/linux.git/tree/arch/arm64/kernel/head.S?id=v5.4
[~]     - arch/arm64/kernel/Makefile: https://git.kernel.org/pub/scm/linux/kernel/git/torvalds/linux.git/tree/arch/arm64/kernel/Makefile?id=v5.4
[~]     - arch/arm64/boot/Makefile: https://git.kernel.org/pub/scm/linux/kernel/git/torvalds/linux.git/tree/arch/arm64/boot/Makefile?id=v5.4
[~]     - arch/arm64/include/asm/elf.h: https://git.kernel.org/pub/scm/linux/kernel/git/torvalds/linux.git/tree/arch/arm64/include/asm/elf.h?id=v5.4
[+]   Suggested build environment: docker run -it debian/eol:buster (Debian 10.0 "Buster" released 2019-07-06)
[+] Found kallsyms_token_table at file offset 0x01fa172c
[+] Found kallsyms_token_index at file offset 0x01fa1a54
[+] Found kallsyms_markers at file offset 0x01fa0b9c
[+] Found kallsyms_names at file offset 0x01ba64ac (189384 symbols)
[+] Found kallsyms_num_syms at file offset 0x01ba64a4
[+] Null addresses overall: 0.000528028 %
[+] Found kallsyms_addresses at file offset 0x01a3465c
[+] Guessed the base address using the first_symbol_virtual_address fallback heuristic (9fadeca28c020000)
[+] Reconstructing ELF with guessed base address (9fadeca28c020000)
[+] Successfully wrote the new ELF kernel to build/payload/vmlinux.elf
-rw-r--r-- 1 runner runner 60291487 Jan  2 02:56 build/payload/vmlinux.elf
build/payload/vmlinux.elf: ELF 64-bit LSB executable, ARM aarch64, version 1 (SYSV), statically linked, not stripped
=== 抽取符号 ===
kallsyms-finder 成功（stderr 33 行）
  | [+] Found kallsyms_num_syms at file offset 0x01ba64a4
  | [+] Null addresses overall: 0.000528028 %
  | [+] Found kallsyms_addresses at file offset 0x01a3465c
  | [+] Guessed the base address using the first_symbol_virtual_address fallback heuristic (9fadeca28c020000)
  | [+] Symbol types => ['B', 'D', 'R', 'T', 'V', 'W', 'b', 'd', 'r', 't']
  | 
awk: fatal: cannot open file `build/payload/syms.raw' for reading: No such file or directory
```

## 编译
```
(无)
```
