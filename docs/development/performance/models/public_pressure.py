"""Relate complete visitor outcomes to native reader pressure without storing locators."""
from __future__ import annotations

import argparse
import csv
import json
import sys
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path

from population_progress import engine
from public_visits import NAMES, public_visits
from single_a_demand import read_file


def pressure(arm):
    """Count completion times, including boundary visits and all pre-offer engine calls."""
    ledger = list(public_visits(arm, 120))
    inventory = engine(arm)
    origin = read_file(arm, "public-control")["readWindow"]
    buckets = defaultdict(Counter)

    def bucket(when):
        return buckets[max(-1, int((when - origin) // 10000))]

    with (arm / "public-series.json").open() as file:
        for line in file:
            record = json.loads(line)
            if record["type"] != "Point" or record["metric"] != "public_journey_ms":
                continue
            data = record["data"]
            tag = data["tags"]
            end = datetime.fromisoformat(data["time"].replace("Z", "+00:00"))
            if end.tzinfo is None or end.timestamp() * 1000 < origin:
                raise ValueError("Journey and gauge clocks do not align")
            b = bucket(end.timestamp() * 1000)
            name = tag["journey"]
            b["completed"] += 1
            if tag["result"] == "valid":
                b[name] += 1
                b["valid"] += 1
                b["on_time"] += data["value"] < (200 if name == "pagination" else 100)

    for verb, start, elapsed, status, _, capacity, *_ in read_file(arm, "request-work")["pits"]:
        if verb not in ("POST", "DELETE") or elapsed < 0:
            raise ValueError("Unknown physical operation")
        b = bucket(start + elapsed)
        if 200 <= status < 300:
            b["opened" if verb == "POST" else "closed"] += 1
        else:
            b["rejected" if verb == "POST" else "close_failed"] += 1
            b["capacity_429"] += status == 429 and capacity is True

    total = sum(buckets.values(), Counter())
    if (
        total["completed"] != sum(row["offered"] for row in ledger)
        or total["on_time"] != sum(row["valid"] - row["valid_late"] for row in ledger)
        or any(total[row["journey"]] != row["valid"] for row in ledger)
        or total["opened"] != inventory["opened"] or total["rejected"] != inventory["open_errors"]
    ):
        raise ValueError("Public or engine totals changed")

    snapshots = read_file(arm, "custody")
    gauges = [(g["at"] - origin, g["stats"][0]["point_in_time_current"])
              for g in read_file(arm, "engine-counts") if "stats" in g]
    for i in range(-1, max(max(buckets), gauges[-1][0] // 10000) + 1):
        b = buckets[i]
        # Sample at the start of a bin, without treating unsampled peaks as zero.
        gauge = min(gauges, key=lambda g: abs(g[0] - i * 10000))
        at, contexts = gauge if abs(gauge[0] - i * 10000) <= 2500 else (None, None)
        sample = min(snapshots, key=lambda s: abs(s["at"] - origin - i * 10000))
        observed = abs(sample["at"] - origin - i * 10000) <= 2500
        originals = sample.get("originals") if observed else None
        if originals is not None and len(originals) != 1:
            raise ValueError("Invalid target inventory")
        claims = sum(r["n"] for r in sample["pits"] if r["state"] == "uncertain") if observed else None
        yield dict(arm=arm.name, from_s=i * 10 if i >= 0 else "before", sample_ms=at, contexts=contexts,
                   custody_ms=sample["at"] - origin if observed else None, uncertain=claims,
                   **{k: originals[0][k] if originals else None
                      for k in ("observations", "registrations", "attached", "intrinsic")},
                   **{k: b[k] for k in ("opened", "closed", "rejected", "capacity_429", "close_failed",
                                        "completed", "valid", "on_time", *NAMES)})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("arms", type=Path, nargs="+")
    args = parser.parse_args()
    rows = [row for arm in args.arms for row in pressure(arm)]
    writer = csv.DictWriter(sys.stdout, fieldnames=list(rows[0]), lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
