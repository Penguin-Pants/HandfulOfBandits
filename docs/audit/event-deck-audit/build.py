"""Build the event deck audit deliverables from the audit YAML files.

Reads the current card package (read-only) and docs/rules/prototype-card-reference.md for
original card text. Writes Markdown deliverables B, C, E and G, and review-app/cards.json.
Run from the repository root: python docs/audit/event-deck-audit/build.py
"""
import json
import re
from pathlib import Path

import yaml

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
PKG = ROOT / "game-packages" / "kurdish-coin" / "0.1.0" / "cards"
REF_MD = ROOT / "docs" / "rules" / "prototype-card-reference.md"
WEIGHTS = [25, 25, 15, 15, 10, 10]
CRITERIA = ["Historical accuracy", "Historical-mechanical fidelity", "Significance", "Mechanical validity",
            "Strategic value", "Editorial"]
ORDER = ["C1", "C2", "C3", "C4", "C5", "Pivotal"]


def load_package():
    cards = {}
    for f in sorted(PKG.glob("*.yaml")):
        for c in yaml.safe_load(f.read_text(encoding="utf-8")):
            cards[c["id"]] = c
    return cards


def load_reference_text():
    """Map card id to its printed U, S and Always text from the generated card reference."""
    text = REF_MD.read_text(encoding="utf-8")
    out = {}
    for block in re.split(r"\n### ", text)[1:]:
        head, _, body = block.partition("\n")
        m = re.match(r"(DK-\d+)", head)
        if not m:
            continue
        entry = {}
        for key, label in (("u", "U"), ("s", "S"), ("always", "Always"), ("propaganda", "Propaganda")):
            mm = re.search(r"\*\*" + label + r":\*\* (.+)", body)
            if mm:
                entry[key] = mm.group(1).strip()
        if "u" not in entry and "Earliest" in body:
            entry["pivotal"] = "\n".join(l for l in body.strip().split("\n") if not re.fullmatch(r"\*[^*].*\*", l)).strip()
        out[m.group(1)] = entry
    return out


def weighted(scores):
    return round(sum(s / 5 * w for s, w in zip(scores, WEIGHTS)))


def campaign_of(card):
    return "Pivotal" if card.get("type") == "pivotal" else card["campaign"]


def build():
    pkg = load_package()
    ref = load_reference_text()
    audit = []
    for name in ("audit-c1-c2.yaml", "audit-c3-c5.yaml"):
        audit += yaml.safe_load((HERE / name).read_text(encoding="utf-8"))
    new_cards = yaml.safe_load((HERE / "new-cards.yaml").read_text(encoding="utf-8"))
    refs = {r["id"]: r for r in yaml.safe_load((HERE / "references.yaml").read_text(encoding="utf-8"))}

    ids_pkg = set(pkg)
    ids_audit = [a["id"] for a in audit]
    assert len(ids_audit) == len(set(ids_audit)), "duplicate audit entry"
    missing = ids_pkg - set(ids_audit)
    extra = set(ids_audit) - ids_pkg
    assert not missing, f"cards without audit: {sorted(missing)}"
    assert not extra, f"audit entries without card: {sorted(extra)}"
    for a in audit:
        for r in a.get("refs", []):
            assert r in refs, f"{a['id']}: unknown reference {r}"
    for n in new_cards:
        for r in n.get("refs", []):
            assert r in refs, f"{n['id']}: unknown reference {r}"

    rows = []
    for a in audit:
        c = pkg[a["id"]]
        t = ref.get(a["id"], {})
        rev = a.get("rev", {}) or {}
        row = {
            "id": a["id"],
            "campaign": campaign_of(c),
            "type": c.get("type"),
            "mandatory": bool(c.get("mandatory")),
            "date": str(c.get("date") or ""),
            "title": c["title"],
            "orig": {"u": t.get("u", ""), "s": t.get("s", ""), "always": t.get("always", ""),
                     "pivotal": t.get("pivotal", ""), "propaganda": t.get("propaganda", "")},
            "audit": a,
            "score": weighted(a["scores"]) if "scores" in a else None,
            "final": {
                "title": rev.get("title", c["title"]),
                "date": str(rev.get("date", c.get("date") or "")),
                "u": rev.get("u", t.get("u", "")),
                "s": rev.get("s", t.get("s", "")),
                "flavor": a.get("flavor", ""),
            },
        }
        rows.append(row)
    rows.sort(key=lambda r: (ORDER.index(r["campaign"]), r["id"]))
    write_register(rows)
    write_reviews(rows, refs)
    write_revised_deck(rows, new_cards)
    write_companion(rows, new_cards, refs)
    write_app_data(rows, new_cards, refs)
    write_stats(rows, new_cards)
    print(f"Built {len(rows)} card audits and {len(new_cards)} new-card proposals.")


def md_escape(s):
    return str(s).replace("|", "\\|").replace("\n", " ")


def write_register(rows):
    lines = ["# Deliverable B: Card audit register", "",
             "Every existing card, in Campaign order. Score is the weighted score out of 100 (method: README). "
             "Propaganda cards are not scored. A score never overrides a critical defect: RESEARCH REQUIRED, "
             "REDESIGN and REPLACE cards are not approved, whatever their score.", "",
             "| ID | Title | Period | Category | Score | Confidence | Disposition | Principal defects | Recommended action |",
             "|:--|:--|:--|:--|--:|:--|:--|:--|:--|"]
    for r in rows:
        a = r["audit"]
        lines.append("| " + " | ".join(md_escape(x) for x in [
            r["id"], r["title"], f"{r['campaign']} {r['date']}", a["cat"],
            r["score"] if r["score"] is not None else "n/a", a["conf"], a["disp"],
            " ".join(a.get("defects", [])) or "None", a["action"]]) + " |")
    (HERE / "B-card-audit-register.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def ref_line(refs, rid):
    r = refs[rid]
    url = f" <{r['url']}>" if r.get("url") else ""
    return f"- {r['cite']}{url} ({r['check']})"


def write_reviews(rows, refs):
    lines = ["# Deliverable C: Detailed card reviews", "",
             "Original text is quoted from `docs/rules/prototype-card-reference.md`. "
             "**Proposed** lines are proposals, not approved changes.", ""]
    camp = None
    for r in rows:
        if r["campaign"] != camp:
            camp = r["campaign"]
            lines += [f"## {camp}", ""]
        a = r["audit"]
        rev = a.get("rev", {}) or {}
        o = r["orig"]
        lines += [f"### {r['id']} · {r['title']}", ""]
        lines.append(f"**Disposition:** {a['disp']}. **Score:** {r['score'] if r['score'] is not None else 'n/a'}. "
                     f"**Confidence:** {a['conf']}. **Category:** {a['cat']}."
                     + (f" **Class:** {a['class']}." if a.get("class") else ""))
        lines.append("")
        lines.append("**Original text**")
        lines.append("")
        for k, label in (("always", "Always"), ("u", "Unshaded"), ("s", "Shaded"), ("pivotal", "Pivotal"),
                         ("propaganda", "Propaganda")):
            if o.get(k):
                lines.append(f"> {label}: {o[k]}")
                lines.append(">")
        if lines[-1] == ">":
            lines.pop()
        lines += ["", f"**Historical findings.** {a['hist']}", "",
                  f"**Mechanical findings.** {a['mech']}", "",
                  f"**Strategic findings.** {a['strat']}", ""]
        if a.get("uncertain"):
            lines += [f"**Uncertainty.** {a['uncertain']}", ""]
        if "scores" in a:
            lines.append("**Scores:** " + ", ".join(f"{c} {s}" for c, s in zip(CRITERIA, a["scores"])) + ".")
            lines.append("")
        if rev:
            lines.append("**Proposed revision**")
            lines.append("")
            for k, label in (("title", "Title"), ("date", "Date"), ("u", "Unshaded"), ("s", "Shaded")):
                if rev.get(k):
                    lines.append(f"- {label}: {rev[k]}")
            lines += ["", f"**Why.** {a.get('changes', '')}", ""]
        lines += [f"**Proposed flavor text.** {a.get('flavor', '')}", ""]
        if a.get("refs"):
            lines.append("**Evidence**")
            lines.append("")
            lines += [ref_line(refs, x) for x in a["refs"]]
            lines.append("")
    (HERE / "C-card-reviews.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def write_revised_deck(rows, new_cards):
    lines = ["# Deliverable E: Proposed revised deck", "",
             "Consolidated proposal. Status column: retained, revised, merged, removed-pending (RESEARCH REQUIRED: "
             "stays in the pool only after verification), replaced or new. Nothing here is approved.", ""]
    camp = None
    out_of_pool = {"MERGE", "REMOVE"}
    for r in rows:
        if r["campaign"] != camp:
            camp = r["campaign"]
            lines += [f"## {camp}", "", "| ID | Status | Title | Always | Unshaded | Shaded | Flavor |", "|:--|:--|:--|:--|:--|:--|:--|"]
            for n in new_cards:
                if n["campaign"] == camp:
                    lines.append("| " + " | ".join(md_escape(x) for x in [
                        n["id"], f"new ({n['priority']})", n["title"], "", n["u"], n["s"], n["flavor"]]) + " |")
        a = r["audit"]
        status = {"KEEP": "retained", "EDIT": "revised", "REDESIGN": "revised", "REPLACE": "replaced",
                  "MERGE": "merged", "REMOVE": "removed", "RESEARCH REQUIRED": "removed-pending"}[a["disp"]]
        f = r["final"]
        if a["disp"] in out_of_pool:
            lines.append(f"| {r['id']} | {status} | {md_escape(r['title'])} | | {md_escape(a['action'])} | | |")
            continue
        u = f["u"] or (r["orig"].get("pivotal") or r["orig"].get("propaganda") or "")
        lines.append("| " + " | ".join(md_escape(x) for x in [r["id"], status, f["title"], r["orig"].get("always", ""), u, f["s"], f["flavor"]]) + " |")
    lines += ["", "## Change log", "", "| ID | Disposition | Change | Rationale |", "|:--|:--|:--|:--|"]
    for r in rows:
        a = r["audit"]
        if a["disp"] != "KEEP":
            lines.append("| " + " | ".join(md_escape(x) for x in [
                r["id"], a["disp"], a.get("changes") or a["action"], " ".join(a.get("defects", []))]) + " |")
    for n in new_cards:
        lines.append("| " + " | ".join(md_escape(x) for x in [n["id"], f"NEW ({n['priority']})", n["title"], n["rationale"]]) + " |")
    (HERE / "E-proposed-revised-deck.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def write_companion(rows, new_cards, refs):
    lines = ["# Deliverable G: Historical event companion", "",
             "Draft text for a companion booklet. 'Historical' marks documented outcomes. 'Game alternative' marks "
             "the hypothetical outcome an Event side represents. Cards marked MERGE are omitted.", ""]
    for r in rows:
        a = r["audit"]
        if a["disp"] in ("MERGE", "REMOVE") or r["type"] == "propaganda":
            continue
        f = r["final"]
        lines += [f"## {r['id']} · {f['title']}", "", f"*{f['flavor']}*", "",
                  f"**Background and documented consequences.** {a['hist']}", "",
                  f"**Unshaded.** {a.get('ru', '')}", "", f"**Shaded.** {a.get('rs', '')}", "",
                  "**Historical or alternative.** Effects that match the documented outcome are historical; the "
                  "other side is a plausible alternative the game allows.", ""]
        if a.get("uncertain"):
            lines += [f"**Remaining uncertainty.** {a['uncertain']}", ""]
        if a.get("refs"):
            lines += ["**Sources**", ""] + [ref_line(refs, x) for x in a["refs"]] + [""]
    for n in new_cards:
        lines += [f"## {n['id']} · {n['title']} (proposed)", "", f"*{n['flavor']}*", "",
                  f"**Background.** {n['rationale']}", "", f"**Unshaded.** {n['ru']}", "",
                  f"**Shaded.** {n['rs']}", "", f"**Open issues.** {n['issues']}", "", "**Sources**", ""]
        lines += [ref_line(refs, x) for x in n["refs"]] + [""]
    (HERE / "G-historical-companion.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def write_app_data(rows, new_cards, refs):
    cards = []
    for r in rows:
        a = r["audit"]
        cards.append({
            "id": r["id"], "campaign": r["campaign"], "type": r["type"], "mandatory": r["mandatory"],
            "date": r["final"]["date"], "origin": "existing", "orig": {"title": r["title"], "date": r["date"], **r["orig"]},
            "prop": r["final"], "disp": a["disp"], "conf": a["conf"], "cat": a["cat"], "score": r["score"],
            "scores": a.get("scores"), "hist": a["hist"], "mech": a["mech"], "strat": a["strat"],
            "defects": a.get("defects", []), "action": a["action"], "changes": a.get("changes", ""),
            "ru": a.get("ru", ""), "rs": a.get("rs", ""), "uncertain": a.get("uncertain", ""),
            "cls": a.get("class", ""), "refs": [refs[x] for x in a.get("refs", [])],
        })
    for n in new_cards:
        cards.append({
            "id": n["id"], "campaign": n["campaign"], "type": "event", "mandatory": False, "date": n["date"],
            "origin": "proposed", "orig": {"title": n["title"], "u": "", "s": ""},
            "prop": {"title": n["title"], "u": n["u"], "s": n["s"], "flavor": n["flavor"]},
            "disp": "NEW (" + n["priority"] + ")", "conf": n["conf"], "cat": n["cat"], "score": None,
            "scores": None, "hist": n["rationale"], "mech": "Effect primitives: " + n["prims"] + ".",
            "strat": n["impact"], "defects": [], "action": "Approve, edit or reject.", "changes": "",
            "ru": n["ru"], "rs": n["rs"], "uncertain": n["issues"], "cls": "", "refs": [refs[x] for x in n["refs"]],
        })
    app = HERE / "review-app"
    app.mkdir(exist_ok=True)
    (app / "cards.json").write_text(json.dumps(cards, ensure_ascii=False, indent=0), encoding="utf-8")


def write_stats(rows, new_cards):
    from collections import Counter
    disp = Counter(r["audit"]["disp"] for r in rows)
    conf = Counter(r["audit"]["conf"] for r in rows)
    cat = Counter(r["audit"]["cat"] for r in rows if r["type"] != "propaganda")
    by_camp = {}
    for r in rows:
        by_camp.setdefault(r["campaign"], Counter())[r["audit"]["disp"]] += 1
    scored = [r["score"] for r in rows if r["score"] is not None]
    stats = {"cards": len(rows), "disp": disp, "conf": conf, "cat": cat,
             "by_campaign": by_camp, "mean_score": round(sum(scored) / len(scored), 1),
             "min_score": min(scored), "max_score": max(scored), "new": len(new_cards)}
    (HERE / "stats.json").write_text(json.dumps(stats, indent=1, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    build()
