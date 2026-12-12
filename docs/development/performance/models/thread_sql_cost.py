"""Partition the application clock on diagnostic Post traces. Timed visits have no SQL observer."""
from __future__ import annotations

import argparse
import csv
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

from journey_stages import distribution
from thread_preparation import (
    CLOCK_ARMS, CLOCK_ORDERS, DIRECT_ARMS, DIRECT_ORDERS, FORUM_ARMS, FORUM_ORDERS,
    PLAN_ARMS, PLAN_ORDERS, ROOT_ARMS, ROOT_ORDERS, SHAPES, decode,
)


def family(tag):
    verb, objects, fingerprint = tag.split(" ")
    if not fingerprint.isdecimal():
        raise ValueError("Missing normalized statement identity")
    if verb in ("buyer", "inverse", "chain", "direct"):
        return verb
    if verb in ("BEGIN", "COMMIT", "ROLLBACK", "SET", "SHOW", "SAVEPOINT"):
        return verb.lower()
    if objects:
        return objects.split(",")[0]
    return "other"


def price(item, reference):
    n = reference["statements"]
    if not item["correct"] or item["elapsedMs"] != reference["elapsedMs"] or n != len(item["times"]):
        raise ValueError("Mismatched diagnostic response")
    duration = round(item["elapsedMs"] * 1_000)
    points = defaultdict(list)
    samples = defaultdict(list)
    unresolved = 0
    for entry in item["times"]:
        key = family(item["tags"][entry[0]])
        if len(entry) != 3:
            unresolved += 1
            continue
        _, begin, end = entry
        if begin < 0 or begin > end or end > duration + 1:
            raise ValueError("SQL outside diagnostic interval")
        points[begin].append((key, 1))
        points[end].append((key, -1))
        samples[key].append((end-begin)/1_000)
    if unresolved or len(samples.get("buyer", [])) != reference["buyerReads"]:
        raise ValueError("Cannot reconcile diagnostic SQL and buyer population")
    active, exposure, alone = Counter(), Counter(), Counter()
    busy, peak, last = 0, 0, 0
    for at, changes in sorted(points.items()):
        delta = at-last
        keys = [key for key in active if active[key] > 0]
        if keys:
            busy += delta
            for key in keys:
                exposure[key] += delta
            if len(keys) == 1:
                alone[keys[0]] += delta
        for key, event in changes:
            active[key] += event
        peak = max(peak, active.total())
        last = at
    if any(active.values()) or busy > duration+1:
        raise ValueError("Unclosed SQL exposure")
    base = dict(arm=item["arm"], shape=item["shape"])
    yield dict(base, family="all", calls=n, summed_ms=round(sum(map(sum, samples.values())), 3),
               union_ms=busy/1_000, alone_ms=sum(alone.values())/1_000, peak=peak, wall_ms=duration/1_000,
               residual_ms=(duration-busy)/1_000, cpu_ms=round(item["cpuMs"], 3),
               **distribution("call_ms", [v for series in samples.values() for v in series]))
    for key, values in sorted(samples.items()):
        yield dict(base, family=key, calls=len(values), summed_ms=round(sum(values), 3),
                   union_ms=exposure[key]/1_000, alone_ms=alone[key]/1_000,
                   **distribution("call_ms", values))


def costs(path, plans=False, roots=False, direct=False, forum=False):
    arms, orders = (PLAN_ARMS, PLAN_ORDERS) if plans else (CLOCK_ARMS, CLOCK_ORDERS)
    if roots:
        arms, orders = ROOT_ARMS, ROOT_ORDERS
    if direct:
        arms, orders = DIRECT_ARMS, DIRECT_ORDERS
    if forum:
        arms, orders = FORUM_ARMS, FORUM_ORDERS
    calls = decode(path / "f2-windows.jsonl", arms, orders)
    traces = [json.loads(s) for s in (path / "f2-costs.jsonl").read_text().splitlines()]
    keys = Counter((t["shape"], t["arm"]) for t in traces)
    if keys != Counter((s, arm) for s in SHAPES for arm in arms):
        raise ValueError("Expected one cost trace per shape and arm")
    for item in traces:
        yield from price(item, calls["sql", item["shape"], item["arm"], 0])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("artifacts", type=Path)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--plans", action="store_true")
    mode.add_argument("--roots", action="store_true")
    mode.add_argument("--direct", action="store_true")
    mode.add_argument("--forum", action="store_true")
    args = parser.parse_args()
    rows = list(costs(args.artifacts, args.plans, args.roots, args.direct, args.forum))
    writer = csv.DictWriter(sys.stdout, fieldnames=list(rows[0]), lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
