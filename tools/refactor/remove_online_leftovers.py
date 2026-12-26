"""Second pass for online-service removal: resource constants, list type, menu item."""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
APP = os.path.join(ROOT, "app/src")


def p(rel):
    return os.path.join(ROOT, rel)


def rm_lines(rel, needles, expect_each=1):
    with open(p(rel), encoding="utf-8") as f:
        lines = f.readlines()
    out = []
    for line in lines:
        if any(n in line for n in needles):
            continue
        out.append(line)
    removed = len(lines) - len(out)
    if removed < 1:
        sys.exit(f"{rel}: nothing removed for {needles}")
    with open(p(rel), "w", encoding="utf-8", newline="") as f:
        f.write("".join(out))
    print(rel, "removed", removed)


def rep(rel, old, new=""):
    with open(p(rel), encoding="utf-8") as f:
        text = f.read()
    if text.count(old) != 1:
        sys.exit(f"{rel}: expected 1 match, got {text.count(old)}")
    with open(p(rel), "w", encoding="utf-8", newline="") as f:
        f.write(text.replace(old, new))
    print(rel, "edited")


ONLINE_CONSTS = [
    'name="account_type_sync"', 'name="sync_authority_', 'name="shikimori_',
    'name="anilist_', 'name="mal_clientId"', 'name="kitsu_', 'name="discord_app_id"',
]
rm_lines("app/src/main/res/values/constants.xml", ONLINE_CONSTS)
rep("app/src/main/res/values/constants.xml",
    '\t<string-array name="sync_url_list" translatable="false">\n\t</string-array>\n', "")
rm_lines("app/src/debug/res/values/constants.xml", ['name="account_type_sync"', 'name="sync_authority_'])
rm_lines("app/src/nightly/res/values/constants.xml", ['name="account_type_sync"', 'name="sync_authority_'])

rm_lines("app/src/main/kotlin/app/aether/list/ui/adapter/ListItemType.kt", ["\tMANGA_SCROBBLING,\n"])
rm_lines("app/src/main/kotlin/app/aether/list/ui/adapter/TypedListSpacingDecoration.kt",
         ["ListItemType.MANGA_SCROBBLING,"])

# opt_details.xml: remove the scrobbling menu item
MENU = "app/src/main/res/menu/opt_details.xml"
with open(p(MENU), encoding="utf-8") as f:
    text = f.read()
m = re.search(r"\t<item\n\t\tandroid:id=\"@\+id/action_scrobbling\"\n.*?/>\n\n", text, flags=re.S)
if not m:
    sys.exit("opt_details action_scrobbling not found")
text = text[:m.start()] + text[m.end():]
with open(p(MENU), "w", encoding="utf-8", newline="") as f:
    f.write(text)
print(MENU, "item removed")
