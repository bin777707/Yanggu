#!/usr/bin/env python3
"""inspect_extension.py — Tachiyomi extension APK static inspector (no-build spike).

Validates the assumptions behind the "Mihon private extension" loading route against
real extension APKs, without compiling anything:

  1. manifest contract (uses-feature `tachiyomi.extension`, meta-data keys);
  2. entry classes (`tachiyomi.extension.class` / `...factory`): superclass chain,
     no-arg constructor, Source / SourceFactory interfaces;
  3. host ABI surface: every `eu/kanade/tachiyomi/**`, `androidx/preference/**` …
     type referenced but NOT bundled inside the APK (= must be provided by the host
     class loader), with the exact method/field call surface;
  4. bundled vs external dependency families (kotlin stdlib, okhttp, jsoup …),
     which decides the delegate-last class loader requirements.

Dependencies: androguard (APK/AXML parsing only). Dex tables are parsed by the
built-in mini parser below so the analysis does not depend on analysis APIs.

Usage:
    python inspect_extension.py APK [APK ...] [--json OUT.json] [--abi-union]
"""

from __future__ import annotations

import argparse
import hashlib
import json
import struct
import sys
import zipfile
from pathlib import Path

# ---------------------------------------------------------------------------
# Minimal dex parser (header / string_ids / type_ids / proto_ids / field_ids /
# method_ids / class_defs / class_data).  Format reference: Android dex-format.
# ---------------------------------------------------------------------------


class Dex:
    def __init__(self, data: bytes):
        self.data = data
        if data[:4] != b"dex\n":
            raise ValueError("not a dex file")
        endian = struct.unpack_from("<I", data, 0x28)[0]
        if endian != 0x12345678:
            raise ValueError("unsupported dex endianness")
        (
            self.string_ids_size,
            self.string_ids_off,
            self.type_ids_size,
            self.type_ids_off,
            self.proto_ids_size,
            self.proto_ids_off,
            self.field_ids_size,
            self.field_ids_off,
            self.method_ids_size,
            self.method_ids_off,
            self.class_defs_size,
            self.class_defs_off,
        ) = struct.unpack_from("<12I", data, 0x38)
        self._strings: dict[int, str] = {}
        self._types: list[str] | None = None

    # -- strings ------------------------------------------------------------
    def string(self, idx: int) -> str:
        if idx in self._strings:
            return self._strings[idx]
        off = struct.unpack_from("<I", self.data, self.string_ids_off + 4 * idx)[0]
        # uleb128 utf16_size, then MUTF-8 bytes terminated by 0x00
        pos = off
        shift = 0
        while True:
            b = self.data[pos]
            pos += 1
            if not (b & 0x80):
                break
            shift += 7
        end = self.data.index(b"\x00", pos)
        s = self.data[pos:end].decode("utf-8", errors="replace")
        self._strings[idx] = s
        return s

    # -- types --------------------------------------------------------------
    def types(self) -> list[str]:
        if self._types is None:
            out = []
            for i in range(self.type_ids_size):
                (desc_idx,) = struct.unpack_from(
                    "<I", self.data, self.type_ids_off + 4 * i
                )
                out.append(self.string(desc_idx))
            self._types = out
        return self._types

    # -- protos -------------------------------------------------------------
    def proto(self, idx: int) -> str:
        """Return a method descriptor like (Ljava/lang/String;)V for proto idx."""
        shorty_idx, return_type_idx, params_off = struct.unpack_from(
            "<3I", self.data, self.proto_ids_off + 12 * idx
        )
        ret = self.types()[return_type_idx]
        params = ""
        if params_off:
            (size,) = struct.unpack_from("<I", self.data, params_off)
            for j in range(size):
                (t_idx,) = struct.unpack_from(
                    "<H", self.data, params_off + 4 + 2 * j
                )
                params += self.types()[t_idx]
        return f"({params}){ret}"

    # -- ids ----------------------------------------------------------------
    def field_refs(self):
        """yield (class, type, name) for every field id (reference table)."""
        for i in range(self.field_ids_size):
            class_idx, type_idx, name_idx = struct.unpack_from(
                "<2HI", self.data, self.field_ids_off + 8 * i
            )
            yield (
                self.types()[class_idx],
                self.types()[type_idx],
                self.string(name_idx),
            )

    def method_refs(self):
        """yield (class, name, descriptor) for every method id (reference table)."""
        for i in range(self.method_ids_size):
            class_idx, proto_idx, name_idx = struct.unpack_from(
                "<2HI", self.data, self.method_ids_off + 8 * i
            )
            yield (
                self.types()[class_idx],
                self.string(name_idx),
                self.proto(proto_idx),
            )

    def class_defs(self):
        """yield dicts describing each defined class (with its methods)."""
        types = self.types()
        for i in range(self.class_defs_size):
            (
                class_idx,
                access_flags,
                superclass_idx,
                interfaces_off,
                _source_file_idx,
                _annotations_off,
                class_data_off,
                _static_values_off,
            ) = struct.unpack_from("<8I", self.data, self.class_defs_off + 32 * i)
            interfaces = []
            if interfaces_off:
                (n,) = struct.unpack_from("<I", self.data, interfaces_off)
                for j in range(n):
                    (t_idx,) = struct.unpack_from(
                        "<H", self.data, interfaces_off + 4 + 2 * j
                    )
                    interfaces.append(types[t_idx])
            methods = []  # (name, descriptor, is_direct)
            if class_data_off:
                pos = class_data_off

                def uleb() -> int:
                    nonlocal pos
                    result = shift = 0
                    while True:
                        b = self.data[pos]
                        pos += 1
                        result |= (b & 0x7F) << shift
                        if not (b & 0x80):
                            return result
                        shift += 7

                static_fields = uleb()
                instance_fields = uleb()
                direct_methods = uleb()
                virtual_methods = uleb()
                # skip fields (idx diff + access flags)
                for _ in range(static_fields + instance_fields):
                    uleb()
                    uleb()
                for count, is_direct in (
                    (direct_methods, True),
                    (virtual_methods, False),
                ):
                    idx = 0
                    for _ in range(count):
                        idx += uleb()
                        uleb()  # access flags
                        uleb()  # code off
                        m_class, m_name, m_desc = self.method_id(idx)
                        methods.append((m_name, m_desc, is_direct))
            yield {
                "name": types[class_idx],
                "super": types[superclass_idx] if superclass_idx != 0xFFFFFFFF else None,
                "interfaces": interfaces,
                "access": access_flags,
                "methods": methods,
            }

    def method_id(self, i: int):
        class_idx, proto_idx, name_idx = struct.unpack_from(
            "<2HI", self.data, self.method_ids_off + 8 * i
        )
        return self.types()[class_idx], self.string(name_idx), self.proto(proto_idx)


# ---------------------------------------------------------------------------
# APK-level analysis
# ---------------------------------------------------------------------------

FAMILIES = [
    ("kotlin stdlib", "Lkotlin/"),
    ("kotlinx (coroutines/serialization)", "Lkotlinx/"),
    ("okhttp", "Lokhttp3/"),
    ("okio", "Lokio/"),
    ("jsoup", "Lorg/jsoup/"),
    ("gson", "Lcom/google/gson/"),
    ("keiyoushi core", "Lkeiyoushi/"),
    ("tachiyomi ABI (host)", "Leu/kanade/tachiyomi/"),
    ("androidx.preference stub", "Landroidx/preference/"),
    ("android.webkit (boot)", "Landroid/webkit/"),
    ("appcompat", "Landroidx/appcompat/"),
    ("rxjava", "Lio/reactivex/"),
]

ABI_PREFIXES = (
    "Leu/kanade/tachiyomi/",
    "Landroidx/preference/",
)


def desc_to_dotted(desc: str) -> str:
    """Leu/kanade/tachiyomi/source/Source; -> eu.kanade.tachiyomi.source.Source"""
    if desc.startswith("L") and desc.endswith(";"):
        return desc[1:-1].replace("/", ".")
    return desc


def inspect_apk(path: Path) -> dict:
    from androguard.core.apk import APK

    apk = APK(str(path))
    xml = apk.get_android_manifest_xml()

    features = [
        el.get("{http://schemas.android.com/apk/res/android}name")
        for el in xml.findall(".//uses-feature")
    ]
    meta = {}
    for el in xml.findall(".//meta-data"):
        name = el.get("{http://schemas.android.com/apk/res/android}name")
        value = el.get("{http://schemas.android.com/apk/res/android}value")
        meta[name] = value

    # signing certificates (sha256 fingerprints)
    certs = []
    try:
        for der in apk.get_certificates_der_v2() or []:
            certs.append("v2:" + hashlib.sha256(der).hexdigest())
    except Exception:
        pass
    try:
        for der in apk.get_certificates_der_v3() or []:
            certs.append("v3:" + hashlib.sha256(der).hexdigest())
    except Exception:
        pass
    if not certs:
        for name in apk.get_signature_names() or []:
            certs.append("v1:" + name)

    zf = zipfile.ZipFile(path)
    names = zf.namelist()
    dex_files = sorted(n for n in names if n.endswith(".dex"))

    dexes = [Dex(zf.read(n)) for n in dex_files]

    # merged index
    defined: dict[str, dict] = {}
    type_refs: set[str] = set()
    method_refs: list[tuple[str, str, str]] = []
    field_refs: list[tuple[str, str, str]] = []
    for d in dexes:
        type_refs.update(d.types())
        for cd in d.class_defs():
            defined[cd["name"]] = cd
        method_refs.extend(d.method_refs())
        field_refs.extend(d.field_refs())

    external_types = sorted(
        t
        for t in type_refs
        if t not in defined and t.startswith("L")
    )

    # entry classes
    entries = []
    raw_class_meta = meta.get("tachiyomi.extension.class", "")
    factory_meta = meta.get("tachiyomi.extension.factory")
    pkg = apk.get_package()
    entry_names = []
    for part in raw_class_meta.split(";"):
        part = part.strip()
        if not part:
            continue
        if part.startswith("."):
            part = pkg + part
        entry_names.append(part)

    def dotted_to_desc(n: str) -> str:
        return "L" + n.replace(".", "/") + ";"

    def walk_super(desc: str) -> list[str]:
        chain = []
        cur = desc
        while cur and cur in defined:
            chain.append(cur)
            cur = defined[cur].get("super")
        if cur:
            chain.append(cur + " (external)")
        return chain

    for name in entry_names:
        desc = dotted_to_desc(name)
        cd = defined.get(desc)
        if cd is None:
            entries.append({"class": name, "found": False})
            continue
        ctors = sorted(
            {
                m[1]
                for m in cd["methods"]
                if m[0] == "<init>"
            }
        )
        entries.append(
            {
                "class": name,
                "found": True,
                "super_chain": walk_super(cd.get("super") or ""),
                "interfaces": [desc_to_dotted(i) for i in cd["interfaces"]],
                "constructors": ctors,
                "has_noarg_ctor": "()V" in ctors,
                "defined_methods": sorted(
                    {f"{m[0]}{m[1]}" for m in cd["methods"] if m[0] != "<init>"}
                )[:40],
            }
        )

    factory_info = None
    if factory_meta:
        fd = defined.get(dotted_to_desc(factory_meta))
        factory_info = {
            "class": factory_meta,
            "found": fd is not None,
            "has_createSources": bool(fd)
            and any(
                m[0] == "createSources" for m in fd["methods"]
            ),
        }

    # ABI surface: external types under ABI prefixes + their referenced members.
    # Only types NOT defined inside the APK count: extension classes live under
    # eu/kanade/tachiyomi/extension/** and would pollute the host checklist.
    abi_classes = [t for t in external_types if t.startswith(ABI_PREFIXES)]
    abi_set = set(abi_classes)
    abi_methods: dict[str, set] = {}
    for cls, name, desc in method_refs:
        if cls in abi_set:
            abi_methods.setdefault(cls, set()).add(f"{name}{desc}")
    abi_fields: dict[str, set] = {}
    for cls, ftype, name in field_refs:
        if cls in abi_set:
            abi_fields.setdefault(cls, set()).add(f"{name}:{desc_to_dotted(ftype)}")

    # bundled vs external families
    families = {}
    for label, prefix in FAMILIES:
        defined_n = sum(1 for c in defined if c.startswith(prefix))
        external_n = sum(1 for t in external_types if t.startswith(prefix))
        families[label] = {"defined": defined_n, "referenced_external": external_n}

    # Source / SourceFactory implementors (by interface list or super chain)
    def implements(desc: str, target: str) -> bool:
        cd = defined.get(desc)
        if not cd:
            return False
        if target in cd["interfaces"]:
            return True
        return implements(cd["super"], target) if cd.get("super") else False

    src_target = "Leu/kanade/tachiyomi/source/Source;"
    factory_target = "Leu/kanade/tachiyomi/source/SourceFactory;"
    source_impls = sorted(
        desc_to_dotted(c)
        for c in defined
        if implements(c, src_target)
    )
    factory_impls = sorted(
        desc_to_dotted(c)
        for c in defined
        if implements(c, factory_target)
    )

    return {
        "file": path.name,
        "size": path.stat().st_size,
        "package": pkg,
        "versionName": apk.get_androidversion_name(),
        "versionCode": apk.get_androidversion_code(),
        "uses_features": features,
        "meta_data": meta,
        "signatures": certs,
        "zip": {
            "dex_files": [(n, zf.getinfo(n).file_size) for n in dex_files],
            "has_resources_arsc": "resources.arsc" in names,
            "native_libs": [n for n in names if n.startswith("lib/")],
            "total_entries": len(names),
        },
        "classes": {
            "defined_total": len(defined),
            "external_types_total": len(external_types),
            "entry_classes": entries,
            "factory_meta": factory_info,
            "source_implementations": source_impls,
            "source_factory_implementations": factory_impls,
        },
        "abi_surface": {
            "classes": [desc_to_dotted(c) for c in abi_classes],
            "methods": {
                desc_to_dotted(c): sorted(v) for c, v in sorted(abi_methods.items())
            },
            "fields": {
                desc_to_dotted(c): sorted(v) for c, v in sorted(abi_fields.items())
            },
        },
        "families": families,
    }


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("apks", nargs="+", type=Path)
    ap.add_argument("--json", type=Path, help="write full JSON report here")
    ap.add_argument(
        "--abi-union",
        action="store_true",
        help="print the union of ABI classes/methods across all APKs",
    )
    args = ap.parse_args()

    reports = []
    for p in args.apks:
        try:
            reports.append(inspect_apk(p))
        except Exception as e:  # keep batch going
            reports.append({"file": p.name, "error": f"{type(e).__name__}: {e}"})

    if args.json:
        args.json.write_text(json.dumps(reports, indent=2, ensure_ascii=False))
        print(f"JSON report → {args.json}")

    # compact stdout summary
    for r in reports:
        if "error" in r:
            print(f"\n=== {r['file']} ===\n  ERROR {r['error']}")
            continue
        m = r["meta_data"]
        print(f"\n=== {r['file']} ===")
        print(f"  package     : {r['package']}  v{r['versionName']} (code {r['versionCode']})")
        print(f"  uses-feature: {r['uses_features']}")
        print(f"  meta-data   : {json.dumps(m, ensure_ascii=False)}")
        print(f"  signatures  : {r['signatures'][:2]}")
        print(f"  dex         : {r['zip']['dex_files']}  classes={r['classes']['defined_total']} (external types {r['classes']['external_types_total']})")
        for e in r["classes"]["entry_classes"]:
            if not e.get("found"):
                print(f"  ENTRY  !! not found in dex: {e['class']}")
                continue
            print(
                f"  ENTRY  {e['class']}  noarg_ctor={e['has_noarg_ctor']}  "
                f"super={' -> '.join(e['super_chain'])}"
            )
        if r["classes"]["factory_meta"]:
            fi = r["classes"]["factory_meta"]
            print(f"  FACTORY {fi['class']} found={fi['found']} createSources={fi['has_createSources']}")
        print(f"  Source impls      : {len(r['classes']['source_implementations'])} → {r['classes']['source_implementations'][:5]}")
        print(f"  Factory impls     : {r['classes']['source_factory_implementations']}")
        fam = r["families"]
        print("  families (defined/referenced-external):")
        for label, v in fam.items():
            if v["defined"] or v["referenced_external"]:
                print(f"    {label:38s} {v['defined']:5d} / {v['referenced_external']:5d}")
        print(f"  ABI classes referenced: {len(r['abi_surface']['classes'])}")

    if args.abi_union:
        u_classes: set[str] = set()
        u_methods: dict[str, set] = {}
        u_fields: dict[str, set] = {}
        for r in reports:
            if "error" in r:
                continue
            u_classes.update(r["abi_surface"]["classes"])
            for c, ms in r["abi_surface"]["methods"].items():
                u_methods.setdefault(c, set()).update(ms)
            for c, fs in r["abi_surface"]["fields"].items():
                u_fields.setdefault(c, set()).update(fs)
        print("\n=== ABI UNION (host must provide) ===")
        for c in sorted(u_classes):
            print(c)
        print("\n--- member call surface ---")
        for c in sorted(u_methods):
            print(c)
            for m in sorted(u_methods[c]):
                print(f"    .{m}")
        for c in sorted(u_fields):
            print(c)
            for f in sorted(u_fields[c]):
                print(f"    .{f}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
