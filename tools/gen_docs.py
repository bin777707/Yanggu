#!/usr/bin/env python3
"""从 web/games.json 与 web/gm/*.js 生成 docs/games.md（游戏清单 + 操作 + 修改器条目）。"""
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB = os.path.join(ROOT, "web")

TYPE_CN = {
    "stick": "摇杆",
    "dpad": "方向键",
    "btn": "按键",
    "layer": "指针区域",
    "cursor": "指针盘",
}


def load_games():
    with open(os.path.join(WEB, "games.json"), encoding="utf-8") as f:
        return json.load(f)["games"]


def gm_items(game_id):
    """从 gm/<id>.js 里按顺序抽 items（type / label / desc），不依赖具体写法。

    按 `id: '...'` 切成一块块，再在各自的小块里找 type / label / desc ——
    早先按「往后看 500 字」找 desc，条目隔得远就会串到下一项的描述上。
    """
    path = os.path.join(WEB, "gm", game_id + ".js")
    if not os.path.exists(path):
        return [], None
    src = open(path, encoding="utf-8").read()
    items = []
    marks = [m.start() for m in re.finditer(r"\bid:\s*'", src)]
    for a, b in zip(marks, marks[1:] + [len(src)]):
        chunk = src[a:b]
        km = re.search(r"type:\s*'(toggle|button|slider|select)'", chunk)
        lm = re.search(r"label:\s*'([^']*)'", chunk)
        dm = re.search(r"desc:\s*'([^']*)'", chunk)
        if not (km and lm):
            continue
        desc = dm.group(1) if dm else ""
        if not desc:
            # 滑杆没写 desc 的，用取值范围顶上，免得文档里只剩一个「—」
            mn_ = re.search(r"min:\s*(-?[\d.]+)", chunk)
            mx_ = re.search(r"max:\s*(-?[\d.]+)", chunk)
            un_ = re.search(r"unit:\s*'([^']*)'", chunk)
            if mn_ and mx_:
                desc = "范围 %s–%s%s" % (mn_.group(1), mx_.group(1), un_.group(1) if un_ else "")
        items.append((km.group(1), lm.group(1), desc))
    note = None
    mn = re.search(r"note:\s*'([^']*)'", src)
    if mn:
        note = mn.group(1)
    seen, uniq = set(), []
    for it in items:
        if it in seen:
            continue
        seen.add(it)
        uniq.append(it)
    return uniq, note


def controls_desc(pad):
    if not pad:
        return "全触屏"
    ctrls = pad.get("controls") or []
    if not ctrls:
        return "全触屏（游戏自带触屏操作）"
    parts = []
    for c in ctrls:
        t = TYPE_CN.get(c.get("t"), c.get("t", "?"))
        label = c.get("label") or ""
        if c.get("t") == "btn":
            parts.append("「%s」按钮" % (label or c.get("code", "")))
        elif c.get("t") in ("stick", "dpad"):
            keys = " / ".join(k for k in (c.get("keys") or {}).values())
            parts.append("%s（%s）" % (t, keys))
        elif c.get("t") == "layer":
            parts.append("指针区域「%s」" % label if label else "指针区域")
        else:
            parts.append(t)
    return " + ".join(parts)


def main():
    games = load_games()
    lines = ["# 游戏清单 · 操作 · 修改器", "",
             "共 %d 款。操作栏写的就是 App 里给这款游戏单独配的虚拟按键；修改器条目在游戏内「≡ → 内置修改器」里开关，随时可关。"
             % len(games), "",
             "| # | 游戏 | 原名 | 画面 | 虚拟按键 | 修改器 |", "|---|---|---|---|---|---|"]
    for i, g in enumerate(games, 1):
        items, _ = gm_items(g["id"])
        orient = {"landscape": "横屏", "portrait": "竖屏", "any": "自适应"}.get(g.get("orient"), "自适应")
        lines.append("| %d | %s | %s | %s | %s | %d 项 |" % (
            i, g.get("zh", ""), g.get("title", ""), orient, controls_desc(g.get("pad")), len(items)))
    lines.append("")
    lines.append("## 逐款说明")
    lines.append("")
    for g in games:
        items, note = gm_items(g["id"])
        lines.append("### %s · %s" % (g.get("zh", ""), g.get("title", "")))
        lines.append("")
        if g.get("tagline"):
            lines.append("> %s" % g["tagline"])
            lines.append("")
        lines.append("- 画面：%s" % {"landscape": "横屏", "portrait": "竖屏", "any": "自适应"}.get(g.get("orient"), "自适应"))
        lines.append("- 操作：%s" % controls_desc(g.get("pad")))
        if g.get("note"):
            lines.append("- 提示：%s" % g["note"])
        if items:
            lines.append("- 修改器：")
            for t, label, desc in items:
                lines.append("  - **%s** — %s" % (label, desc))
            if note:
                lines.append("- 修改器说明：%s" % note)
        else:
            lines.append("- 修改器：暂无")
        lines.append("")
    os.makedirs(os.path.join(ROOT, "docs"), exist_ok=True)
    out = os.path.join(ROOT, "docs", "games.md")
    open(out, "w", encoding="utf-8").write("\n".join(lines))
    print("写入", os.path.relpath(out, ROOT), len(lines), "行")


if __name__ == "__main__":
    main()
