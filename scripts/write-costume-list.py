"""Write the Stage's per-character costume list (换装清单.md) and costume dropdown catalog
(outfit-catalog.json, plus models/<key>/textures.json in the batch) for an outfit export batch.

usage: python write-costume-list.py <batch dir> <stage dir>
Names and how each costume is obtained come from <batch>/master/Costume.yaml;
Beat costume keywords come from the Stage's library.json.
"""

import json
import re
import sys
from pathlib import Path

import yaml

batch, stage = Path(sys.argv[1]), Path(sys.argv[2])
models = json.loads((batch / "index.json").read_text(encoding="utf-8"))["models"]
costumes = {r["id"]: r for r in yaml.safe_load((batch / "master/Costume.yaml").read_text(encoding="utf-8"))}
characters = {r["id"]: r for r in yaml.safe_load((batch / "master/Character.yaml").read_text(encoding="utf-8"))}
library = json.loads((stage / "library.json").read_text(encoding="utf-8"))


def export_key(idol, outfit):
    key = f"{idol}-{outfit.lower()}"
    return key if re.search(r"-\d{4}$", key) else key + "-0000"  # library writes CASL for casl-0000


beat_keywords = {}
for idol in library["idols"]:
    beat_keywords[export_key(idol["id"], idol["outfit"])] = "Default"
    for keyword, variant in (idol.get("costumes") or {}).items():
        beat_keywords[export_key(idol["id"], variant["outfit"])] = keyword


def full_name(chara):
    person = characters.get(chara, {})
    return f"{person.get('lastName', '')} {person.get('firstName', '')}".strip()


def how_obtained(key, chara):
    text = (costumes.get(key) or {}).get("description") or ""
    names = [n for n in (full_name(chara), full_name(chara).replace(" ", "")) if n]
    for name in names:
        text = text.replace(name, "").strip()
    text = re.sub(r"\s+", " ", text)
    rules = [
        (r"^最初から所持$", "初始持有"),
        (r"^イベント報酬で獲得$", "活动奖励"),
        (r"^の?親愛度Lvを(\d+)にする$", r"亲爱度 Lv\1"),
        (r"^のアイドルへの道 ステージ(\d+)をクリア$", r"偶像之路 第 \1 关"),
        (r"^のマスターアチーブメントをRank(\d+)にする$", r"大师成就 Rank \1"),
        (r"^入手不可$", "无法获得"),
        (r"^イベント報酬または、特定のイベントコミュ読了で獲得$", "活动奖励或读完特定活动剧情"),
        (r"^(【.+?】.*?) ?[をの]才能開花4段階目で入手$", r"卡 \1 才能开花 4 阶段"),
        (r"^(【.+?】.*?) ?を入手$", r"卡 \1"),
        (r"^(.+?)衣装パックを購入など$", r"商店服装包「\1」"),
        (r"^(.+?)（）を購入$", r"商店购买"),
        (r"^(.+?)を購入$", r"商店购买"),
    ]
    for pattern, replacement in rules:
        if re.search(pattern, text):
            return re.sub(pattern, replacement, text).strip()
    return text or "—"


esc = lambda s: str(s).replace("|", "\\|")
order = [i["id"] for i in library["idols"]]
groups = {}
for m in models:
    groups.setdefault(m["character"], []).append(m)
ordered = sorted(groups, key=lambda c: (order.index(c) if c in order else len(order), c))

lines = [
    "# 换装清单（按角色）",
    "",
    f"数据来源：游戏主数据 `Costume.yaml`；模型来自 `{batch}`，共 {len(models)} 套，每套是 `models\\<服装 ID>\\<服装 ID>.glb`。",
    "这些 GLB 都已登记在 `secondary-motion-manifest.json`，在 Stage 导入时会按 GLB 哈希自动使用对应的二次运动配置。",
    "",
    "「Beat」列：Beat 脚本里 `costume=\"…\"` 可直接切换的服装（Default / Solo1 / Agitato，见 `library.json` 与 `beat-costumes.js`）。"
    "其余服装目前只能通过导入 GLB 使用。",
    "「获取方式」中「卡【…】」为获得该卡时的服装，「才能开花 4 阶段」为同一张卡开花后的服装。",
    "",
    "| 角色 | 服装数 | Beat 可切换 |",
    "|---|---|---|",
]
for chara in ordered:
    keys = [f"{beat_keywords[m['key']]}={m['key']}" for m in groups[chara] if m["key"] in beat_keywords]
    lines.append(f"| {groups[chara][0]['characterName']}（{chara}） | {len(groups[chara])} | {'、'.join(keys) or '—'} |")

for chara in ordered:
    rows = groups[chara]
    lines += ["", f"## {rows[0]['characterName']}（{chara}）", "", "| 服装 ID | 游戏内名称 | 获取方式 | Beat |", "|---|---|---|---|"]
    for m in rows:
        name = m["name"] or "（主数据中无条目）"
        lines.append(f"| {m['key']} | {esc(name)} | {esc(how_obtained(m['key'], chara))} | {beat_keywords.get(m['key'], '')} |")

missing = sorted(set(beat_keywords) - {m["key"] for m in models})
if missing:
    lines += ["", "## 不在这批导出中的 Beat 服装", "", *[f"- {k}（{beat_keywords[k]}）" for k in missing]]

target = stage / "换装清单.md"
target.write_text("\n".join(lines) + "\n", encoding="utf-8")
print(f"{len(models)} costumes, {len(ordered)} characters, {len(beat_keywords) - len(missing)} Beat keywords matched -> {target}")

# Costume dropdown on the Stage idol cards: outfit-catalog.json lists each idol's costumes;
# the models are served from library/file/<mount>/<key>/ (a directory link to <batch>/models),
# and each model folder gets textures.json so the Stage can request its Texture2D files.
catalog = {"version": 1, "mount": "outfits", "root": str((batch / "models").resolve()).replace("\\", "/"), "idols": {}}
for chara in ordered:
    catalog["idols"][chara] = [{"key": m["key"], "name": m["name"]} for m in groups[chara]]
    for m in groups[chara]:
        folder = batch / "models" / m["key"]
        names = sorted(p.name for p in (folder / "Texture2D").glob("*") if p.suffix.lower() in (".png", ".jpg", ".jpeg"))
        (folder / "textures.json").write_text(json.dumps(names) + "\n", encoding="utf-8")
(stage / "outfit-catalog.json").write_text(json.dumps(catalog, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
link = stage / "library" / "file" / catalog["mount"]
print(f"outfit-catalog.json written; serve the models by linking {link} -> {catalog['root']}")
