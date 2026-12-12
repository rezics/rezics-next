"""Separate serving costs from issuer outcomes for the single-A Book diagnostics."""
from __future__ import annotations

import argparse
import csv
import json
import math
import sys
from collections import Counter
from pathlib import Path

from single_a_demand import ROUTES, read_file


def quantiles(observations):
    """Nearest-rank. Never fill an empty sample with zero."""
    ordered = sorted(observations)
    if not ordered:
        return [None] * 3
    return [round(ordered[math.ceil(len(ordered) * p) - 1], 3) for p in (0.5, 0.95, 0.99)]


def ratio(total, units):
    return round(total / units, 4) if units else None


def by_route(arm):
    report = read_file(arm, "report")
    duration = report["durationSeconds"]
    start = report["windowStartMs"]
    stop = start + duration * 1000
    if (arm / "all-listeners.json").exists():
        workers = [n["files"]["request-work.json"] for n in read_file(arm, "all-listeners")]
    else:
        workers = [read_file(arm, "request-work")]
    if len(workers) != read_file(arm, "summary")["listenerCount"]:
        raise ValueError("Incomplete listener set")
    if any(len(w["requests"]) >= 53000 or len(w.get("beats", ())) >= 75000 for w in workers):
        raise ValueError("Trace at recording limit")
    if sum(report["operations"][name]["arrivalBudget"]["offered"] for name in report["operations"]) != report["planned"]:
        raise ValueError("Unexpected schedule masks")
    # SELECT 1 runs on the sampler connection, distinct from all listener pools.
    probes = [r["probeMs"] for r in read_file(arm, "activity") if start <= r["at"] < stop and "probeMs" in r]
    # A delayed callback is a single late observation, not one sample per missed period.
    beats = [max(0, ms - 20) for w in workers for at, ms in w.get("beats", []) if start <= at < stop]
    for lane, key in zip(ROUTES, ("subject", "search", "create"), strict=True):
        op = report["operations"][key]
        accepted = 201 if lane == "create" else 200
        counter = Counter()
        holds = []
        queue = []
        busy = []
        for listener in workers:
            for row in listener["requests"]:
                if row["route"] != lane:
                    continue
                ok = row["status"] == accepted
                in_window = start <= row["at"] < stop
                costs = []
                for kind, _, queued, acquired, held in row["permits"]:
                    if kind != "normal":
                        continue
                    began = row["at"] + acquired
                    clipped = max(0, min(stop, began + held) - max(start, began))
                    counter["ok_cost" if ok else "bad_cost"] += clipped
                    if in_window:
                        queue.append(acquired - queued)
                        costs.append(held)
                if not in_window:
                    continue
                counter["http_ok" if ok else "http_bad"] += 1
                if not costs:
                    continue
                if not ok:
                    counter["bad_paid"] += 1
                    continue
                holds.append(sum(costs))
                for token, (calls, elapsed) in row["sql"].items():
                    counter["sql"] += calls
                    counter["sql_ms"] += elapsed
                    if int(token) < 0:
                        counter["unknown"] += calls
                        continue
                    verb = listener["summaries"][int(token)].split(" ", 1)[0].upper()
                    if verb in {"BEGIN", "START", "COMMIT", "ROLLBACK"}:
                        counter["tx"] += calls
                        counter["tx_ms"] += elapsed
                busy.append(row["leaseMs"])

        def ranks(prefix, raw):
            return dict(zip((f"{prefix}_p{q}" for q in (50, 95, 99)), quantiles(raw), strict=True))

        end_count = op["successful"] + op["failed"]
        yield dict(
            arm=arm.name,
            lane=lane,
            seconds=duration,
            offered=op["arrivalBudget"]["offered"],
            timely=op["successfulInWindow"],
            late=op["successfulAfterWindow"],
            failed=op["failed"],
            missing=op["arrivalBudget"]["offered"] - end_count,
            overloaded=op["unavailable"].get("overloaded", 0),
            http_ok=counter["http_ok"],
            http_bad=counter["http_bad"],
            bad_paid=counter["bad_paid"],
            good_slots=ratio(counter["ok_cost"], duration * 1000),
            error_slots=ratio(counter["bad_cost"], duration * 1000),
            leaders=len(holds),
            hold_ms=ratio(sum(holds), len(holds)),
            lease_ms=ratio(sum(busy), len(busy)),
            sql=ratio(counter["sql"], len(holds)),
            sql_ms=ratio(counter["sql_ms"], len(holds)),
            unknown_calls=counter["unknown"],
            tx_control=ratio(counter["tx"], len(holds)),
            tx_ms=ratio(counter["tx_ms"], len(holds)),
            **ranks("hold", holds),
            **ranks("normal_wait", queue),
            probes=len(probes),
            **ranks("probe", probes),
            beats=len(beats),
            **ranks("beat_late", beats),
        )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("arms", type=Path, nargs="+")
    args = parser.parse_args()
    records = [record for arm in args.arms for record in by_route(arm)]
    writer = csv.DictWriter(sys.stdout, fieldnames=list(records[0]), lineterminator="\n")
    writer.writeheader()
    writer.writerows(records)


if __name__ == "__main__":
    main()
