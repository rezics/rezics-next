"""Reduce the mounted J8 slot ledger. No payload, database or fixture access."""
import argparse
import csv
import json
import math
import sys
from collections import Counter
from pathlib import Path
from statistics import median

ARMS = ("siblings-first", "history-first")
DIMENSIONS = {"small": (1, 2), "siblings": (8, 2), "history": (1, 8), "both": (8, 8)}
SQL = ("calls", "connections", "publicBodies", "privateBodies", "exact", "live", "children")


def plan(arm):
    def read(stage):
        for step, viewer in (
            ("public-subject", "guest"), ("index-writer", "writer"), ("index-reader", "reader"),
            ("outline", "writer"), ("history", "writer"), ("read-head", "writer"),
            ("read-personal", "reader"), ("foreign-head", "reader"), ("foreign-personal", "writer"),
            ("draft-exact", "reader"), ("private-sibling", "guest"), ("live", "guest"),
        ):
            hidden = step.startswith("foreign-") or step in ("draft-exact", "private-sibling")
            yield stage, step, viewer, "GET", 404 if hidden else 200
        for viewer in ("guest", "reader"):
            for order in (("AB", "BA") if arm == ARMS[0] else ("BA", "AB")):
                for letter in order:
                    yield stage, order + ("-plain" if letter == "A" else "-citing"), viewer, "GET", 200

    for step, viewer, method, status in (
        ("create-character", "writer", "POST", 201), ("public-before", "guest", "GET", 200),
        ("open-character", "writer", "GET", 200), ("create-writer-book", "writer", "POST", 201),
        ("parent", "writer", "POST", 201), ("analysis", "writer", "POST", 201),
        ("sibling-1", "writer", "POST", 201), ("revision-2", "writer", "POST", 200),
        ("preview-writer", "writer", "GET", 200), ("publish-writer", "writer", "POST", 200),
        ("select-citation-target", "reader", "GET", 200), ("create-reader-book", "reader", "POST", 201),
        ("personal-note", "reader", "POST", 201), ("citation", "reader", "POST", 201),
        ("preview-reader", "reader", "GET", 200), ("publish-reader", "reader", "POST", 200),
    ):
        yield "entry", step, viewer, method, status
    yield from read("small")
    for axis in (("siblings", "history") if arm == ARMS[0] else ("history", "siblings")):
        for index in range(2 if axis == "siblings" else 3, 9):
            title = ("sibling-" if axis == "siblings" else "revision-") + str(index)
            yield "grow-" + axis, title, "writer", "POST", 201 if axis == "siblings" else 200
        yield from read(axis if arm.startswith(axis) else "both")
    for step, viewer, status in (
        ("before", "reader", 200), ("withdraw", "writer", 200), ("after", "reader", 404),
        ("projected-citation", "guest", 200), ("anonymous-exact", "guest", 404),
        ("anonymous-live", "guest", 404), ("read-head", "writer", 200),
        ("read-personal", "reader", 200), ("public-subject", "guest", 200),
    ):
        yield "withdrawal", step, viewer, "POST" if step == "withdraw" else "GET", status


def need(value, code):
    if not value:
        raise ValueError("Invalid J8 evidence: " + code)


def nonnegative(value):
    return type(value) in (int, float) and math.isfinite(value) and value >= 0


def guard(ledger):
    slots = ledger["slots"]
    expected = [(arm, *row) for arm in ARMS for row in plan(arm)]
    need(ledger.get("version") == 1 and len(expected) == len(slots) == 196, "version or denominator")
    need(ledger["phase"] in ("fixture", "definitions", "observers", "journey", "finished"), "phase")
    need(nonnegative(ledger["endMs"]) and ledger["totalMs"] >= ledger["endMs"], "driver clock")
    need(ledger["finished"] is (ledger["phase"] == "finished"), "completion")
    if ledger["finished"]:
        need(nonnegative(ledger["setupMs"]), "fixture setup")
    prior = ledger["setupMs"] or 0
    for n, (row, target) in enumerate(zip(slots, expected), 1):
        need(row["n"] == n and tuple(row[k] for k in ("arm", "stage", "step", "viewer", "method", "expected")) == target,
             "unexpected slot " + str(n))
        state = row["state"]
        need(state in ("correct", "failed", "unissued"), "slot state")
        if state == "unissued":
            need(not any(k in row for k in ("issueMs", "status", "sql", "elapsedMs", "outBytes")), "unissued work")
            continue
        need(all(nonnegative(row[k]) for k in ("issueMs", "elapsedMs", "cpuMs", "authSql")), "timing")
        need(row["issueMs"] + 0.001 >= prior, "nonserial issuer")
        prior = row["issueMs"] + row["elapsedMs"]
        cost = row["sql"]
        need(set(cost) == set(SQL) and all(type(x) is int and x >= 0 for x in cost.values()), "SQL fields")
        need(cost["calls"] >= cost["connections"] and sum(cost[k] for k in SQL[2:]) <= cost["calls"], "SQL counts")
        if state == "failed":
            continue
        need("failure" not in row and row.get("status") == row["expected"] and row["outBytes"] > 0, "incorrect outcome")
        need((row["inBytes"] == 0) == (row["method"] == "GET"), "request body")
        step = row["step"]
        if step not in ("create-character", "open-character", "public-before", "public-subject"):
            need(row.get("noStore") is True, "cache")
        if row["expected"] == 404:
            need(not cost["publicBodies"] and not cost["privateBodies"], "concealed body")
            if step in ("draft-exact", "after", "anonymous-exact"):
                need((cost["exact"], cost["live"]) == (1, 0), "exact denial")
            if step in ("private-sibling", "anonymous-live"):
                need((cost["exact"], cost["live"]) == (0, 1), "live denial")
        else:
            need(cost["calls"] > 0, "missing application SQL")
        if step in ("read-head", "read-personal"):
            need((cost["publicBodies"], cost["privateBodies"]) == (0, 1), "private document")
        if step == "outline":
            need(cost["children"] == 1, "child seek")
        if step in ("outline", "history", "index-reader", "index-writer"):
            need(not cost["publicBodies"] and not cost["privateBodies"], "metadata loaded a document")
        if step.endswith(("-plain", "-citing")) or step in ("before", "select-citation-target", "live", "projected-citation"):
            selections = (4, 0) if step.endswith("-citing") else (2, 0)
            if step == "live":
                selections = (0, 2)
            if step == "projected-citation":
                selections = (3, 0)
            need((cost["exact"], cost["live"]) == selections, "public authority")
            need((cost["publicBodies"], cost["privateBodies"]) == (1, 0), "public document")
    need(prior <= ledger["endMs"] + 0.001, "ledger end")
    for field, total in (("sql", "applicationSql"), ("authSql", "authSql")):
        attributed = sum(r["sql"]["calls"] if field == "sql" else r["authSql"] for r in slots if field in r)
        need((ledger[total] or 0) >= attributed, "overlapping SQL")
    return slots


def distribution(values):
    seq = sorted(values)
    if not seq:
        return None
    def rank(q):
        return round(seq[math.ceil(q * len(seq)) - 1], 3)
    return {"n": len(seq), "p50": rank(.50), "p95": rank(.95), "p99": rank(.99), "max": rank(1)}


def rollup(rows):
    issued = [r for r in rows if r["state"] != "unissued"]
    correct = [r for r in issued if r["state"] == "correct"]
    timely = sum(r["elapsedMs"] <= 250 for r in correct)
    return {
        "planned": len(rows), "issued": len(issued), "unissued": len(rows) - len(issued),
        "correct": len(correct), "failed": len(issued) - len(correct), "timelyCorrect": timely,
        "correctOver250": len(correct) - timely,
        "statuses": dict(Counter(str(r.get("status", "no-response")) for r in issued)),
        "correctConcealments": sum(r["status"] == 404 for r in correct),
        "issuedMs": distribution(r["elapsedMs"] for r in issued),
        "correctMs": distribution(r["elapsedMs"] for r in correct),
        "slotCpuMs": round(sum(r["cpuMs"] for r in issued), 3),
        "inBytes": sum(r.get("inBytes", 0) for r in issued),
        "outBytes": sum(r.get("outBytes", 0) for r in issued),
        "sql": {k: sum(r["sql"][k] for r in issued) for k in SQL if k != "connections"},
        "authSql": sum(r["authSql"] for r in issued),
    }


def pairs(rows):
    index = {(r["viewer"], r["step"]): r for r in rows}
    result = []
    for viewer in ("guest", "reader"):
        for order in ("AB", "BA"):
            a, b = (index[viewer, order + suffix] for suffix in ("-plain", "-citing"))
            correct = a["state"] == b["state"] == "correct"
            item = {"viewer": viewer, "order": order, "plain": a["n"], "citing": b["n"], "bothCorrect": correct}
            if a["state"] != "unissued" and b["state"] != "unissued":
                first, last = (a, b) if order == "AB" else (b, a)
                item["bothElapsedMs"] = round(last["issueMs"] + last["elapsedMs"] - first["issueMs"], 3)
            if correct:
                item.update(ms=round(b["elapsedMs"] - a["elapsedMs"], 3),
                            cpuMs=round(b["cpuMs"] - a["cpuMs"], 3),
                            sql=b["sql"]["calls"] - a["sql"]["calls"],
                            bytes=b["outBytes"] - a["outBytes"])
            result.append(item)
    return result

def report(data, native_exit):
    slots = guard(data)
    total = rollup(slots)
    good = data["finished"] and data["closed"] is True and total["correct"] == len(slots)
    response = {
        "phase": data["phase"], "closed": data["closed"], "nativeExit": native_exit,
        "linkWorkerSql": data.get("workerSql"),
        "completeSlots": good, "accepted": good and native_exit == 0, "all": total,
        "fixtureMs": data["setupMs"], "untilEndMs": data["endMs"], "includingCloseMs": data["totalMs"],
        "applicationOutsideSlots": (data["applicationSql"] or 0) - total["sql"]["calls"],
        "authOutsideSlots": (data["authSql"] or 0) - total["authSql"],
        "unsuccessful": [{"n": r["n"], "state": r["state"], "status": r.get("status"),
                          "step": r["step"], "class": r.get("failure") if r.get("failure") in {
                              "cache", "shape", "response", "transport", "decode", "status", "prerequisite", "character",
                              "subject-changed", "book-receipt", "create-receipt", "revision-receipt", "preview", "preview-body",
                              "selection", "publication", "public-bytes", "withdrawn-projection", "one-source-body",
                              "exact-selections", "live-selections", "public-private-body", "index-time", "index-scope",
                              "private-head", "private-body", "private-target-body", "outline-next", "outline", "outline-keys",
                              "history-next", "history", "missing-target", "reference", "withdrawal", "missing-sql",
                              "concealment", "error-fields", "private-text", "denied-body"} else "unclassified"}
                         for r in slots if r["state"] != "correct"],
        "arms": {},
    }
    for arm in ARMS:
        rows = [r for r in slots if r["arm"] == arm]
        summary = {"all": rollup(rows), "byStage": {}, "growth": []}
        windows = {}
        for stage in dict.fromkeys(r["stage"] for r in rows):
            events = [r for r in rows if r["stage"] == stage]
            view = summary["byStage"][stage] = rollup(events)
            if stage in DIMENSIONS:
                windows[stage] = events
                view["siblings"], view["savedRevisions"] = DIMENSIONS[stage]
                view["citingMinusPlain"] = pairs(events)
                view["privateAndPublic"] = {
                    key: rollup([r for r in events if r["step"].endswith(key)]) for key in
                    ("read-head", "read-personal", "outline", "history", "-plain", "-citing")
                }
            if stage == "withdrawal":
                before, withdraw, after, projection = events[:4]
                view["confirmed"] = all(r["state"] == "correct" for r in events)
                if all(r["state"] != "unissued" for r in (before, withdraw, after, projection)):
                    ack = withdraw["issueMs"] + withdraw["elapsedMs"]
                    view["dispatchGapMs"] = round(after["issueMs"] - ack, 3)
                    view["withdrawResponseToDenialMs"] = round(after["issueMs"] + after["elapsedMs"] - ack, 3) if (
                        withdraw["state"] == after["state"] == "correct") else None
                    view["withdrawResponseToProjectionMs"] = round(
                        projection["issueMs"] + projection["elapsedMs"] - ack, 3) if (
                        withdraw["state"] == projection["state"] == "correct") else None
        stages = list(windows)
        for first, last in zip(stages, stages[1:]):
            previous, current = windows[first], windows[last]
            matched = [(a, b) for a, b in zip(previous, current) if a["state"] == b["state"] == "correct"]
            need(all((a["viewer"], a["step"]) == (b["viewer"], b["step"]) for a, b in matched), "unpaired growth")
            a, b = DIMENSIONS[first], DIMENSIONS[last]
            summary["growth"].append({
                "from": first, "to": last, "axis": "siblings" if a[0] != b[0] else "history",
                "plannedPairs": len(previous), "correctPairs": len(matched),
                "medianDeltaMs": round(median(y["elapsedMs"] - x["elapsedMs"] for x, y in matched), 3) if matched else None,
                "totalDeltaSql": sum(y["sql"]["calls"] - x["sql"]["calls"] for x, y in matched),
                "totalDeltaBytes": sum(y["outBytes"] - x["outBytes"] for x, y in matched),
            })
        response["arms"][arm] = summary
    return response


def stages(result):
    for arm in ("all", *ARMS):
        groups = {"all": result["all"]} if arm == "all" else result["arms"][arm]["byStage"]
        for stage, group in groups.items():
            issued, valid = group["issuedMs"] or {}, group["correctMs"] or {}
            matched = [p for p in group.get("citingMinusPlain", []) if p["bothCorrect"]]
            yield {
                "arm": arm, "stage": stage,
                **{key: group[key] for key in ("planned", "issued", "unissued", "correct", "failed",
                    "timelyCorrect", "correctConcealments", "slotCpuMs", "inBytes", "outBytes", "authSql")},
                **group["sql"],
                "linkWorkerSql": result["linkWorkerSql"] if arm == "all" else None,
                **{f"{name}_{q}": row.get(q) for name, row in (("issued", issued), ("correct", valid))
                   for q in ("p50", "p95", "p99")},
                "completePairs": len(matched),
                "citationExtraMs": round(median(p["ms"] for p in matched), 4) if matched else None,
                "citationExtraSql": median(p["sql"] for p in matched) if matched else None,
                "withdrawToDenialMs": group.get("withdrawResponseToDenialMs"),
                "withdrawToProjectionMs": group.get("withdrawResponseToProjectionMs"),
                "wholeStageConfirmed": group.get("confirmed"),
            }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("artifacts", type=Path)
    parser.add_argument("--native-exit", type=int)
    parser.add_argument("--stages", action="store_true")
    args = parser.parse_args()
    with (args.artifacts / "j8-native.json").open(encoding="utf-8") as stream:
        reduced = report(json.load(stream), args.native_exit)
    if args.stages:
        rows = list(stages(reduced))
        writer = csv.DictWriter(sys.stdout, fieldnames=list(rows[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    else:
        print(json.dumps(reduced, indent=2, allow_nan=False))
    if args.native_exit is not None and not reduced["accepted"]:
        raise SystemExit(1)
