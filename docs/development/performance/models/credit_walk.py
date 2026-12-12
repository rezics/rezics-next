"""Reduce one closed reverse-credits directory to a price and an independently constructed order proof."""
from __future__ import annotations

import argparse
import csv
import sys
import hashlib
import json
import math
import re
from collections import Counter, defaultdict
from functools import lru_cache
from pathlib import Path
from typing import Any

A, B = "unpacked", "packed"
PINS = ["59db2b7c6db50", "6a8dd5fb1332c", "254d9298de3d6"]
MEMORY = ["rss", "hwm", "heapSize", "heapCapacity", "extraMemorySize", "heapUsed", "heapTotal", "external"]
HEX = re.compile(r"[a-f0-9]{64}")


def schedule():
    specs = [(mode, n, shape) for mode, sizes in [
        ("price", (499, 500, 501, 4096, 65536)), ("retained", (4096, 65536))
    ] for n in sizes for shape in ("one", "many")]
    specs.extend([("stale", 4096, "many"), ("overlap", 4096, "many"), ("wide", 4096, "many"),
                  ("shard", 501, "many"), ("writer", 501, "one"), ("hit", 501, "one"), ("empty", 0, "one")])
    for block, (scenario, size, shape) in enumerate(specs):
        for sequence, arm in enumerate((A, B, B, A)):
            yield dict(slot=4 * block + sequence, sequence=sequence, arm=arm, scenario=scenario, size=size, shape=shape,
                       offers=2 if scenario in ("shard", "writer") else 1)


def uuid(n, route):
    return f"{n:08x}-0000-7000-8000-{route:04x}00000000"


@lru_cache(None)
def oracle(scenario: str, size: int, shape: str, attempt: int):
    """Group a mathematical union by first-seen home. No knowledge of runs, buffers or production iteration."""
    failed = scenario if not attempt and scenario in ("writer", "shard") else "ok"
    walks = 2 if scenario in ("wide", "overlap") else 0 if scenario == "empty" else 1
    extra = 3 if scenario == "hit" else 2 if scenario == "empty" else 0
    pages = walks * (1 + size // 500) + extra
    seen = size * walks + int(scenario == "hit")
    overlap = size // 2 if walks == 2 else 0
    rows = 0
    finished = 0
    offered = 0
    completed = 0
    ordered = hashlib.sha256()
    accepted = hashlib.sha256()
    # Local semantic keys precede remote survey results. The origin account follows all origin Semantic chunks.
    homes: dict[int, dict[tuple, None]] = {1: {}}
    if scenario != "stale":
        for kind in ("schema:Book", "schema:Person"):
            homes[1][kind, uuid(0, 16), 16] = None
    if failed != "shard":
        for n in range(attempt, attempt + size + overlap):
            home = 1 if shape == "one" else (1 + n * 17) % 4096
            route = home * 16 + n % 16
            homes.setdefault(home, {})["schema:Book", uuid(n, route), route] = None
        for home, table in homes.items():
            semantic = list(table)
            groups = [("semantic", semantic[p:p + 256]) for p in range(0, len(semantic), 256)]
            if home == 1 and scenario != "stale":
                groups.append(("accounts", [("account", uuid(200000, 16), 16)]))
            for owner, keys in groups:
                frame = [home, owner, "101" if home == 1 else "0", False, keys]
                record = (json.dumps(frame, separators=(",", ":")) + "\n").encode()
                ordered.update(record)
                offered += 1
                rows += len(keys)
                if failed == "writer" and offered == 2:
                    break
                accepted.update(record)
                completed += 1
                finished += len(keys)
            if failed == "writer" and offered == 2:
                break
    captures = int(scenario != "stale" and failed != "shard")
    return dict(outcome=failed, posts=pages, continuations=walks * (size // 500), rawHits=seen,
                writes=offered, completed=completed, offeredRows=rows, completedRows=finished,
                siblingReads=2 if extra else 0, captures=captures, captured=(size + overlap * (scenario == "wide")) * captures,
                orderedHash=ordered.hexdigest(), acceptedHash=accepted.hexdigest(), transportViolation=False, conforming=True)


def valid(v):
    return type(v) in (int, float) and math.isfinite(v) and v >= 0


def metrics(row, issuer_ms):
    data = {name: row[name] for name in ("wallMs", "userMs", "systemMs", "decodeMs", "sinkMs")}
    data.update(cpuMs=row["userMs"] + row["systemMs"], issuerMs=issuer_ms)
    if row["scanMs"] is not None:
        data["throughCreatorScanMs"] = row["scanMs"]
        data["afterCreatorScanMs"] = row["wallMs"] - row["scanMs"]
    if row["firstWriteMs"] is not None:
        data["throughFirstWriteMs"] = row["firstWriteMs"]
    before, after = row["before"], row["after"]
    for key in MEMORY:
        data["setup_" + key] = before[key]
        data["end_" + key] = after[key]
        data["delta_" + key] = after[key] - before[key]
        for point, value in row["retained"].items():
            data[point + "_" + key] = value[key]
            data[point + "_minus_setup_" + key] = value[key] - before[key]
    return data


def packed_bytes(size: int, shape: str):
    """Logical capacity of the retained Buffer payload only. Excludes all JS and allocator metadata."""
    homes = Counter(1 if shape == "one" else (1 + n * 17) % 4096 for n in range(size))
    total = blocks = 0
    for count in homes.values():
        capacity = 1
        while count > 0:
            blocks += 1
            total += capacity * 20
            count -= capacity
            capacity = min(256, capacity * 2)
    return {"homes": len(homes), "buffers": blocks, "payloadCapacity": total, "recordBytes": size * 20}


def comparisons(measured):
    output = []
    for (scenario, size, shape), rows in measured.items():
        if scenario not in ("price", "retained"):
            continue
        fields = {}
        for key in rows[0]:
            if scenario == "retained" and key.endswith("Ms"):
                continue
            a1, b1, b2, a2 = (entry[key] for entry in rows)
            delta = [b1 - a1, b2 - a2]
            fields[key] = dict(unpacked=[a1, a2], packed=[b1, b2], packedMinusUnpacked=delta,
                               meanDelta=sum(delta) / 2)
        entry = dict(scenario=scenario, size=size, shape=shape, metrics=fields)
        if size >= 500:
            entry["singleRunModel"] = packed_bytes(size, shape)
        output.append(entry)
    return output

def reduce(root: Path):
    slots = list(schedule())
    problems = []
    totals = Counter(plannedChildren=len(slots), plannedOffers=sum(s["offers"] for s in slots))
    report: dict[str, Any] = {"counts": totals, "invalid": problems, "offers": []}
    measured = defaultdict(list)
    evidence = {}
    outcomes = Counter()
    report["outcomes"] = outcomes

    def require(condition, where, reason):
        if not condition:
            problems.append([where, reason])

    def read(name):
        output = []
        try:
            for line in (root / name).read_text(encoding="utf8").splitlines():
                item = json.loads(line)
                if not isinstance(item, dict):
                    raise ValueError("record")
                output.append(item)
        except (OSError, ValueError):
            problems.append([name, "missing or truncated ledger"])
        return output

    plan_rows = read("plan.json")
    plan = plan_rows[0] if plan_rows else {}
    require(len(plan_rows) == 1 and plan.get("version") == 1 and plan.get("slots") == slots, "plan", "schedule")
    require(plan.get("platform") == "linux" and plan.get("childMs") == 20000 and plan.get("windowMs") == 480000,
            "plan", "isolation")
    pins = plan.get("pins", {}).get("commits", {})
    require(all(pins.get(p, "").startswith(p) for p in PINS), "plan", "pin")
    report["environment"] = {k: plan.get(k) for k in ("bun", "platform", "arch", "pins", "origin")}
    ledger = read("issuer.jsonl")
    expected_order = [(event, s["slot"]) for s in slots for event in ("issued", "closed")] + [("done", None)]
    require([(row.get("event"), row.get("slot")) for row in ledger] == expected_order, "issuer", "missing or reordered")
    require(ledger and ledger[-1].get("event") == "done" and ledger[-1].get("failed") == 0, "issuer", "failed")
    report["issuerMs"] = ledger[-1].get("issuerMs") if ledger and ledger[-1].get("event") == "done" else None
    children = defaultdict(list)
    packed = read('slots.jsonl')
    expected = [s['slot'] for s in slots for _ in range(3 + 2 * s['offers'])]
    require([r.get('slot') for r in packed] == expected, 'slots', 'missing or unordered')
    for r in packed:
        children[r.get('slot')].append(r)
    end_ms = 0
    for s in slots:
        k = s["slot"]
        tag = (s["scenario"], s["size"], s["shape"])
        events = [row for row in ledger if row.get("slot") == k]
        issued = any(r.get("event") == "issued" for r in events)
        if not issued:
            totals["unissuedChildren"] += 1
            totals["unissuedOffers"] += s["offers"]
            require(False, k, "unissued child")
            continue
        totals["issuedChildren"] += 1
        close = next((r for r in events if r.get("event") == "closed"), {})
        totals["closedChildren"] += int(bool(close))
        totals["lateChildren"] += int(bool(close.get("late")))
        require(close.get("late") is False and close.get("exit") == 0 and close.get("signal") is None,
                k, "timeout, failed or missing child")
        child = children[k]
        tokens = ["boot", "ready"] + ["begin", "end"] * s["offers"] + ["done"]
        require([r.get("event") for r in child] == tokens, k, "worker sequence")
        starts = [r for r in child if r.get("event") == "begin"]
        ends = [r for r in child if r.get("event") == "end"]
        totals["startedOffers"] += len(starts)
        totals["unissuedOffers"] += max(s["offers"] - len(starts), 0)
        totals["endedOffers"] += len(ends)
        totals["unfinishedOffers"] += max(len(starts) - len(ends), 0)
        for row in ends:
            outcome = row.get("outcome")
            outcomes[outcome if outcome in ("writer", "shard", "ok") else "unexpected"] += 1
        try:
            start = events[0]["start"]
            require(start >= end_ms and 0 < events[0]["budget"] <= min(20000, 480000 - start)
                    and 0 <= close["issuerMs"] <= events[0]["budget"]
                    and abs(close["end"] - start - close["issuerMs"]) < 0.001, k, "issuer time")
            end_ms = close["end"]
            require(child[0] == dict(event="boot", **s) and child[-1]["failures"] == 0, k, "worker identity")
            ready = child[1]
            require(ready["mappings"] == 1 and len(ready["frames"]) == s["offers"], k, "setup workload")
            for attempt in range(s["offers"]):
                row, frame = ends[attempt], ready["frames"][attempt]
                expected = oracle(*tag, attempt)
                require(starts[attempt] == dict(slot=k, event="begin", attempt=attempt, expected=expected["outcome"])
                        and row["attempt"] == attempt, k, "attempt order")
                for name, value in expected.items():
                    require(row.get(name) == value, k, f"offer {attempt} {name}")
                kind = "none" if not expected["captures"] else (
                    "run" if s["arm"] == B and s["size"] >= 500 and s["scenario"] != "wide" else "array")
                require(row["representation"] == kind, k, "capture path")
                require(row["received"] == frame["bytes"] > 0 and row["posts"] == frame["pages"]
                        and HEX.fullmatch(frame["hash"]) and HEX.fullmatch(row["requestHash"]), k, "input")
                key = tag + (attempt,)
                proof = {**frame, "requestHash": row["requestHash"], "orderedHash": row["orderedHash"],
                         "acceptedHash": row["acceptedHash"]}
                require(evidence.setdefault(key, proof) == proof, k, "cross-arm hashes")
                if attempt:
                    original = evidence[tag + (0,)]
                    require(original["hash"] != proof["hash"] and original["orderedHash"] != proof["orderedHash"],
                            k, "fresh replay")
                mark = {"scan", "firstWrite"} if s["scenario"] == "retained" else set()
                require(set(row["retained"]) == mark, k, "retention probes")
                for m in (row["before"], row["after"], *row["retained"].values()):
                    require(all(valid(m[v]) for v in MEMORY) and m["rss"] > 0 and m["hwm"] >= m["rss"]
                            and m["heapSize"] > 0, k, "memory accounting")
                require(row["after"]["hwm"] >= row["before"]["hwm"], k, "high water")
                require(all(valid(row[name]) for name in ("wallMs", "userMs", "systemMs", "decodeMs", "sinkMs"))
                        and row["wallMs"] > 0 and row["decodeMs"] + row["sinkMs"] <= row["wallMs"] + 0.01,
                        k, "time accounting")
                for name, present in (("scanMs", expected["captures"]), ("firstWriteMs", expected["writes"])):
                    require((valid(row[name]) and row[name] <= row["wallMs"]) if present else row[name] is None,
                            k, name)
                price = metrics(row, close["issuerMs"])
                measured[tag].append(price)
                report["offers"].append(dict(slot=k, attempt=attempt, arm=s["arm"], scenario=s["scenario"],
                    size=s["size"], shape=s["shape"], representation=row["representation"], **expected,
                    inputHash=frame["hash"], received=frame["bytes"], requestHash=row["requestHash"],
                    wallMs=price["wallMs"], cpuMs=price["cpuMs"], setupMs=ready["setupMs"],
                    childIssuerMs=close["issuerMs"], rssHighWater=price["end_hwm"], heap=price["end_heapSize"]))
                for name in ("posts", "rawHits", "received", "continuations", "writes", "completed",
                             "offeredRows", "completedRows", "siblingReads"):
                    totals[name] += row[name]
        except (KeyError, TypeError, ValueError, IndexError, OverflowError):
            problems.append([k, "incomplete or malformed worker evidence"])
    require(outcomes == {"ok": 84, "writer": 4, "shard": 4}, "all", "outcomes")
    require(totals["posts"] == 2536 and totals["rawHits"] == 1218056, "all", "offered work")
    report["valid"] = not problems
    if not problems:
        report["comparisons"] = comparisons(measured)
    return report


def summary(result, table):
    if table == "ledger":
        yield {**result["counts"], **result["outcomes"], "issuer_ms": round(result["issuerMs"], 3)}
        return
    for group in result["comparisons"]:
        if group["scenario"] != table:
            continue
        for name, values in group["metrics"].items():
            if table == "price" and not name.endswith("Ms") and name != "delta_hwm":
                continue
            if table == "retained" and not name.startswith(("scan_minus_setup_", "firstWrite_minus_setup_")):
                continue
            scale = 1 if name.endswith("Ms") else 2**20
            a, ar = (round(x / scale, 3) for x in values["unpacked"])
            b, br = (round(x / scale, 3) for x in values["packed"])
            d, dr = (round(x / scale, 3) for x in values["packedMinusUnpacked"])
            yield dict(hits=group["size"], placement=group["shape"], metric=name,
                       unit="ms" if scale == 1 else "MiB", control=a, binary=b, binary_reverse=br,
                       control_reverse=ar, delta=d, delta_reverse=dr)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path, help="Returned reverse-credits directory")
    parser.add_argument("--table", choices=["ledger", "price", "retained"], default="price")
    args = parser.parse_args()
    result = reduce(args.root)
    if not result["valid"]:
        raise ValueError("Missing or invalid reverse lookup proof")
    rows = list(summary(result, args.table))
    writer = csv.DictWriter(sys.stdout, list(rows[0]), lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)


if __name__ == "__main__":
    main()
