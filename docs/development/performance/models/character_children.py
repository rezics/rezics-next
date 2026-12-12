"""Attribute failed first-width Character pages. Preserve the original price and wire outcome."""
import argparse
import csv
import hashlib
import json
import sys
from collections import defaultdict
from pathlib import Path

from character_overview import BASE, BACKGROUND, BUDGET, COMPOSITION, STAGES, visits
from journey_stages import distribution


def digest(slots):
    return hashlib.sha256(json.dumps(slots, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def load(path):
    parent = [dict(id=i, **slot) for i, slot in enumerate(visits(STAGES))]
    plan = [slot for slot in parent if slot["width"] == 1]
    rows = [json.loads(line) for line in path.read_text().splitlines()]
    header = dict(event="begin", base=BASE, plan=digest(plan), parentPlan=digest(parent), budgetMs=BUDGET,
                  treatment=COMPOSITION, diagnostic="width-one-child", background=BACKGROUND, offered=len(plan))
    if plan != parent[:504] or any(rows[0].get(k) != v for k, v in header.items()):
        raise ValueError("Different child diagnostic plan")
    events = [r for r in rows if r["event"] in ("dispatch", "complete")]
    if [(r["id"], r["event"]) for r in events] != [(s["id"], t) for s in plan for t in ("dispatch", "complete")]:
        raise ValueError("Partial ledger. Keep the entire plan open")
    end = rows[-1]
    if (end["event"] != "end" or end["finished"] != end["issued"] or end["issued"] != len(plan)
            or end["unissued"] or end["failed"] != sum(not r["correct"] for r in events[1::2])
            or end["observed"]["outside"] or end["observed"]["late"] or end["pricingErrors"]):
        raise ValueError("Original receipt and paid calls differ")
    for slot, receipt in zip(plan, events[1::2], strict=True):
        if (receipt["outside"] or receipt["lateCalls"] or not receipt["costOK"]
                or receipt["poolCalls"] != receipt["sql"]["calls"]):
            raise ValueError("Work is missing from the charged window")
        yield {**slot, **receipt}


def diagnose(row):
    if row["route"] == "direct":
        return "credits", "", "", ""
    proof = row.get("diagnostic")
    if not proof or proof["overflow"]:
        return "unknown", "unpriced", "", ""
    wire = proof["wire"]
    if sorted(w[1] for w in wire) != row["nested"]:
        raise ValueError("Child statuses changed")
    faults = [item for item in wire if item[1] != 200 and item != ["collections", 403, "platform_closed"]]
    if not faults:
        return "overview", "ok" if row["correct"] else "mismatch", "", ""
    names = "+".join(sorted(x[0] for x in faults))
    codes = "+".join(sorted(str(x[2] or x[1]) for x in faults))
    children = [c for c in proof["children"] if c["status"] in {x[1] for x in faults}]
    stages = "+".join(sorted(c.get("stage", "unknown") for c in children))
    changed = sorted({k for c in children for k, v in (c.get("changed") or {}).items() if v})
    return names, codes, stages, "+".join(changed)


def summary(path, by):
    if by == "writers":
        failed = [x for x in load(path) if not x["correct"]]
        if not failed or any(diagnose(x)[-2:] != ("threads.compare", "position") for x in failed):
            raise ValueError("Not every failure was a position change")
        writers = json.loads(path.with_name("w1-writers.json").read_text())
        if not writers or sum(w["comparisons"] for w in writers) < len(failed):
            raise ValueError("Incomplete position coverage")
        for w in writers:
            if (not w["type"].startswith("com.rezics.") or not 1 <= w["comparisons"] <= len(failed)
                    or not w["comparisons"] <= w["positions"] <= w["events"]):
                raise ValueError("Unidentified advancement")
            yield dict(failed=len(failed), **w)
        return
    if by == "discussion":
        for label, group in (("returned", True), ("failed", False)):
            pages = [row for row in load(path) if row["route"] == "overview" and row["correct"] == group]
            children = [[c for c in row["diagnostic"]["children"] if "thread" in c["route"].lower()] for row in pages]
            if any(len(a) != 1 for a in children):
                raise ValueError("Missing discussion")
            sql = [a[0]["calls"] for a in children]
            elapsed = [a[0]["ms"] for a in children]
            yield dict(outcome=label, visits=len(pages), full_sql=sum(r["poolCalls"] for r in pages),
                       discussion_sql=sum(sql), discussion_ms=round(sum(elapsed), 3),
                       **distribution("calls", sql), **distribution("child", elapsed))
        return
    groups = defaultdict(list)
    for row in load(path):
        key = {"arm": row["arm"], "route": row["route"]}
        if by == "cause":
            key.update(zip(("child", "code", "stage", "changed"), diagnose(row), strict=True))
        if by == "order":
            key.update(direction=row["direction"], viewer=row["viewer"], language=row["language"])
        groups[tuple(key.items())].append(row)
    for group, rows in sorted(groups.items()):
        ok = [r for r in rows if r["correct"]]
        bad = [r for r in rows if not r["correct"]]
        yield dict(group, offered=len(rows), correct=len(ok), failed=len(bad),
                   within=sum(r["elapsedMs"] < BUDGET for r in ok), sql=sum(r["poolCalls"] for r in rows),
                   cpu_ms=round(sum(r["userUs"] + r["systemUs"] for r in rows)/1000, 3),
                   first_id=min(r["id"] for r in rows), last_id=max(r["id"] for r in rows),
                   **distribution("ok", [r["elapsedMs"] for r in ok]),
                   **distribution("failed", [r["elapsedMs"] for r in bad]))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("ledger", type=Path)
    parser.add_argument("--by", choices=("cause", "arm", "order", "discussion", "writers"), default="cause")
    args = parser.parse_args()
    output = list(summary(args.ledger, args.by))
    writer = csv.DictWriter(sys.stdout, list(output[0]), lineterminator="\n")
    writer.writeheader()
    writer.writerows(output)
