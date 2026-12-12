"""Partition the complete public offer at ten seconds after the first observed visit start.

The issuer records completion and wall elapsed. The listener separately records HTTP starts
and 20 ms heartbeat intervals. The clocks share one machine. No nearest-neighbour request
join, replacement of failed visits, or assumption of synchrony between workers is required.
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path

from journey_stages import distribution
from offer_routes import public_statement_window
from public_visits import NAMES, public_visits
from single_a_demand import read_file


def events(arm):
    with (arm / "public-series.json").open() as f:
        for line in f:
            row = json.loads(line)
            if row["type"] != "Point" or row["metric"] != "public_journey_ms":
                continue
            point = row["data"]
            tags = point["tags"]
            wall = datetime.fromisoformat(point["time"].replace("Z", "+00:00"))
            duration = point["value"]
            if wall.tzinfo is None or duration < 0 or tags["result"] not in ("valid", "failed"):
                raise ValueError("Invalid issuer clock or outcome")
            yield wall.timestamp() * 1000 - duration, tags["journey"], tags["result"] == "valid", duration


def onset(arm, listener=False):
    ledger = {r["journey"]: r for r in public_visits(arm, 120)}
    log = read_file(arm, "request-work")
    start, end, source = public_statement_window(arm, log)
    visits = list(events(arm))
    origin = min(t for t, *_ in visits)
    http = [r for r in log["requests"] if start <= r["at"] < end]
    if not start <= origin <= end or any(t + ms > end + 2 for t, _, _, ms in visits):
        raise ValueError("Visits outside listener interval")
    if Counter(r["surface"] for r in http) != {k: v["http"] for k, v in ledger.items()}:
        raise ValueError("Listener and issuer HTTP totals differ")
    if len(log["beats"]) >= 75000 or not log["beats"] or log["beats"][-1][0] < end:
        raise ValueError("Incomplete heartbeat series")
    for name in NAMES:
        if sum(v and n == name for _, n, v, _ in visits) != ledger[name]["valid"]:
            raise ValueError("Mismatched visitor outcomes")
    for label, left, right in [("opening", start, origin + 10000), ("later", origin + 10000, end)]:
        rows = [r for r in http if left <= r["at"] < right]
        if listener:
            # Charge each gap once at its end. It includes the nominal 20 ms and time spent
            # descheduled. The excess is a delay observation, not attributed CPU time.
            gaps = [(t, d) for t, d in log["beats"] if left <= t < right and d > 200]
            failed = [r["at"] for r in rows if r["status"] >= 400]
            yield dict(arm=arm.name, window=source, period=label, http=len(rows),
                       errors=len(failed), last_error_start=round(max(failed) - origin, 2) if failed else None,
                       redirects=sum(r["status"] == 308 for r in rows), statements=sum(
                           v[0] for r in rows for v in r["sql"].values()),
                       checkouts=sum(r["leases"] for r in rows),
                       sql_ms=round(sum(r["queryMs"] for r in rows), 2),
                       held_ms=round(sum(r["leaseMs"] for r in rows), 2),
                       slow_intervals=len(gaps), excess_ms=round(sum(d - 20 for _, d in gaps), 2),
                       **distribution("gap", [d for _, d in gaps]))
            continue
        assigned = defaultdict(list)
        for t, name, valid, ms in visits:
            if left <= t < right:
                assigned[name].append((valid, ms))
        for name in NAMES:
            group = assigned[name]
            ok = [ms for valid, ms in group if valid]
            failures = [ms for valid, ms in group if not valid]
            budget = 200 if name == "pagination" else 100
            yield dict(arm=arm.name, window=source, period=label, journey=name, offered=len(group),
                       valid=len(ok), within=sum(ms < budget for ms in ok), failed=len(failures),
                       **distribution("ok", ok), **distribution("failed", failures))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("arms", type=Path, nargs="+")
    parser.add_argument("--listener", action="store_true")
    args = parser.parse_args()
    rows = [r for arm in args.arms for r in onset(arm, args.listener)]
    writer = csv.DictWriter(sys.stdout, fieldnames=list(rows[0]), lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
