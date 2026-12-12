"""Reconcile per-observation close attempts with process exit and both independent inventories."""
from __future__ import annotations

import argparse
import csv
import sys
from collections import defaultdict
from pathlib import Path

from journey_stages import distribution
from single_a_demand import read_file


def grouped(arm):
    control = read_file(arm, "public-control")
    stop = read_file(arm, "shutdown")
    log = read_file(arm, "retirements")
    snapshots = read_file(arm, "custody")
    if (
        control["nativeExit"] != stop["nativeExit"]
        or stop["stopped"] - stop["shutdown"] != stop["wall"]
        or not control["finish"] < snapshots[-2]["at"] <= stop["shutdown"]
        or snapshots[-1]["at"] < stop["stopped"]
        or not 0 <= log["elapsed"] <= stop["wall"] + 2
    ):
        raise ValueError("Missing shutdown boundaries")
    attempts = log["results"]
    expected = sum(w[1] for w in log["windows"])
    if not expected or len(attempts) != expected or log["active"] != 0:
        raise ValueError("Incomplete retirement attempt ledger")
    if not all(w[3] == 40 and w[4] == 2000 for w in log["windows"] if w[1]):
        raise ValueError("Unexpected pool limits")
    counts = {}
    for edge, snap in zip(("before", "after"), snapshots[-2:], strict=True):
        for state in ("owned", "transferred", "released"):
            matches = [m for m in snap["members"] if m["state"] == state]
            counts[edge + "_" + state] = sum(m["members"] for m in matches)
            if state == "owned":
                counts[edge + "_owned_pits"] = sum(m["physical"] for m in matches)
        counts[edge + "_scheduled"] = sum(s["scheduled"] for s in snap["scheduled"])
    if stop["nativeExit"] == 0 and (any(r[2] != "closed" for r in attempts) or counts["after_owned"]):
        raise ValueError("A successful exit did not settle the captured reader inventory")
    groups = defaultdict(list)
    for start, end, status, reason, failure, transport, *cost in attempts:
        if not 0 <= start <= end <= log["elapsed"]:
            raise ValueError("Invalid close timing")
        groups[status, reason, failure, transport, tuple(cost)].append((start, end))
    for (status, reason, failure, transport, cost), times in sorted(groups.items()):
        statements, rows, inputs, points, writes, engine = cost
        yield dict(arm=arm.name, exit=stop["nativeExit"], wall_ms=stop["wall"],
                   factory_ms=round(log["elapsed"], 2), attempts=expected, peak=log["peak"], **counts,
                   status=status, reason=reason, failure=failure, transport=transport,
                   statements=statements, rows=rows, inputs=inputs, points=points, writes=writes, engine=engine,
                   count=len(times), first_start=round(min(a for a, _ in times), 2),
                   last_end=round(max(b for _, b in times), 2), **distribution("elapsed", [b - a for a, b in times]))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("arms", type=Path, nargs="+")
    args = parser.parse_args()
    rows = [r for arm in args.arms for r in grouped(arm)]
    writer = csv.DictWriter(sys.stdout, fieldnames=rows[0], lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
