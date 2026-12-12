"""Screen an all-success mix and test whether observed prices transfer to another offer."""
from __future__ import annotations

import argparse
import csv
import math
from collections import defaultdict
from pathlib import Path

from single_a_demand import ROUTES

# 75 detail and 15 search with one final Detail each. Every Search also visits both pages.
WEIGHTS = {"detail": .90, "search": .30, "create": .10}


def read(ledger):
    arms = defaultdict(dict)
    for row in ledger:
        lane = row["lane"]
        group = arms[row["arm"]]
        if lane not in ROUTES or lane in group:
            raise ValueError("Unexpected or duplicate lane")
        group[lane] = row
    if not arms:
        raise ValueError("No complete arms")
    for group in arms.values():
        if group.keys() != WEIGHTS.keys():
            raise ValueError("Incomplete mix")
        if len({int(row["seconds"]) for row in group.values()}) != 1:
            raise ValueError("Mismatched offer duration")
        for lane in group.values():
            if (
                int(lane["missing"]) or int(lane["leaders"]) <= 0 or not lane["hold_ms"]
                or not math.isfinite(float(lane["hold_ms"])) or float(lane["hold_ms"]) <= 0
                or int(lane["seconds"]) <= 0
            ):
                raise ValueError("Missing visits or unpriced route")
            counts = [int(lane[k]) for k in ("timely", "late", "failed")]
            if min(counts) < 0 or sum(counts) != int(lane["offered"]) or not sum(counts):
                raise ValueError("Unbalanced issuer")
        counts = [int(group[k]["offered"]) for k in ROUTES]
        if counts[0] * 2 != counts[2] * 15 or counts[1] * 2 != counts[2] * 3:
            raise ValueError("Changed offer mix")
    return arms


def screen(group, reference, target=1050, permits=32, reserve=.2):
    def volume(field):
        return sum(float(group[k][field]) * w for k, w in WEIGHTS.items())

    def paid(prices):
        return sum(float(prices[k]["hold_ms"]) * int(group[k]["leaders"]) for k in ROUTES) / 1000

    held = volume("hold_ms")
    controls = volume("tx_ms")
    budget = permits * (1 - reserve)
    observed = paid(group)
    predicted = paid(reference)
    return {
        "occupied": sum(float(row["good_slots"]) + float(row["error_slots"]) for row in group.values()),
        "error_slots": sum(float(row["error_slots"]) for row in group.values()),
        "observed_success_s": observed, "predicted_success_s": predicted,
        "relative_error_pct": 100 * (predicted / observed - 1),
        "all_leader_ms": held, "sql_calls": volume("sql"), "tx_control_ms": controls,
        "conditional_rps": 1000 * budget / held,
        "required_reduction_pct": 100 * (1 - 1000 * budget / (target * held)),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("ledger", type=Path, nargs="?", default=Path(__file__).with_name("offer_pressure.csv"))
    parser.add_argument("--reference", default="low")
    args = parser.parse_args()
    with args.ledger.open() as source:
        arms = read(csv.DictReader(source))
    for arm, group in arms.items():
        print(arm, {k: round(v, 3) for k, v in screen(group, arms[args.reference]).items()})


if __name__ == "__main__":
    main()
