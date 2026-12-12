"""Reduce the mixed publisher and engine inventories without copying any locators."""
from __future__ import annotations

import argparse
import csv
import sys
from collections import Counter
from pathlib import Path

from single_a_demand import read_file


def progress(arm):
    snapshots = read_file(arm, "custody")
    start = snapshots[0]["at"]
    for index, snap in enumerate(snapshots):
        if index and snap["at"] < snapshots[index - 1]["at"]:
            raise ValueError("Reordered custody samples")
        # Several registrations can share a shape, including distinct text operands.
        for row in snap["mixedCuts"]:
            if row["shape"] not in {
                "home", "kind-book", "kind-person", "kind-concept", "kind-other", "id-order", "relevance", "other"
            }:
                raise ValueError("Unknown shape")
            if row.get("source_owner") not in (None, "semantic", "accounts"):
                raise ValueError("Unknown repair owner")
            yield dict(
                arm=arm.name, sample=index, after_ms=snap["at"] - start, sample_ms=snap["elapsed"],
                shape=row["shape"], generation=row["generation"], state=row["state"],
                keys=row.get("keys"), combined=row.get("combined"),
                owns_first=row.get("owns_first"), owns_last=row.get("owns_last"),
                enrollment=row["account_after"], receiver=row["receiver_after"],
                owner=row["source_owner"], phase=row["source_phase"], home=row["source_home"],
                verified=row["verified_steps"], terminal=row["complete"], ack=row["ack_after"],
                outstanding=row["behind_cap9"], prior=row["before_ack_cap9"], native=row["native_gap_cap9"],
                delivery=row["delivery_revision"],
            )


def engine(arm):
    gauges = read_file(arm, "engine-counts")
    trace = read_file(arm, "request-work")
    inventory = [(sample["at"], sample["stats"]) for sample in gauges if "stats" in sample]
    if len(inventory) < 2 or any(len(stats) != 1 for _, stats in inventory):
        raise ValueError("Expected one engine node and independent starting and ending samples")
    if len(trace["pits"]) >= 5000:
        raise ValueError("Incomplete PIT trace")
    values = [stats[0]["point_in_time_current"] for _, stats in inventory]
    operations = Counter((a, 200 <= status < 300) for a, _, _, status, *_ in trace["pits"])
    pressure = [at for at, stats in inventory if stats[0]["point_in_time_current"] >= 300]
    return dict(
        arm=arm.name, samples=len(inventory), missing=len(gauges) - len(inventory),
        elapsed_ms=inventory[-1][0] - inventory[0][0],
        initial=values[0], maximum=max(values), last=values[-1],
        full_after_ms=pressure[0] - inventory[0][0] if pressure else None,
        opened=operations["POST", True], open_errors=operations["POST", False],
        closed=operations["DELETE", True], close_errors=operations["DELETE", False],
        capacity_errors=sum(row[5] is True for row in trace["pits"]),
        circuit_errors=sum(row[6] is True for row in trace["pits"]),
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("arms", nargs="+", type=Path)
    parser.add_argument("--engine", action="store_true")
    args = parser.parse_args()
    rows = [engine(a) for a in args.arms] if args.engine else [row for a in args.arms for row in progress(a)]
    writer = csv.DictWriter(sys.stdout, fieldnames=list(rows[0]), lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
