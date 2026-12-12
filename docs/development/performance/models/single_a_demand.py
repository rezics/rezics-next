"""Reduce the mounted Book diagnostic to service counters. No identities, URLs or bodies."""
from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path

ROUTES = ("detail", "search", "create")
COUNTERS = (
    "run arm seconds route offered successful timely failed dropped "
    "http_starts http_ok leaders normal_ms normal_leader_ms bearer_ms lease_ms lease_leader_ms "
    "sql sql_leader occupied_ms error_normal_ms"
).split()


def read_file(directory, stem):
    return json.loads((directory / (stem + ".json")).read_text())


def reduce_arm(run, arm, enabled="DSC"):
    """Keep auxiliary observations in server demand and out of the issuer's outcomes."""
    report = read_file(arm, "report")
    summary = read_file(arm, "summary")
    if (arm / "all-listeners.json").is_file():
        nodes = [r["files"]["request-work.json"] for r in read_file(arm, "all-listeners")]
    else:
        nodes = [read_file(arm, "request-work")]
    if len(nodes) != summary["listenerCount"] or any(len(n["requests"]) >= 53000 for n in nodes):
        raise ValueError("Missing listener or possibly truncated request trace")
    caps = summary["caps"]
    if (caps["connections"], caps["permits"], caps["bearer"]) != (40, 32, 4):
        raise ValueError("Changed aggregate service limits")
    if not all(summary["config"][k] == "on" for k in ("fsync", "synchronous_commit", "full_page_writes")):
        raise ValueError("Changed database durability")
    if report["droppedByK6"]:
        raise ValueError("Recover dropped slot ordinals from the issuer before making a new calibration")
    duration = report["durationSeconds"]
    start = report["windowStartMs"]
    end = start + duration * 1000
    requests = [r for n in nodes for r in n["requests"]]
    for code, route, operation in zip("DSC", ROUTES, ("subject", "search", "create")):
        if code not in enabled:
            continue
        op = report["operations"][operation]
        offered = op["arrivalBudget"]["offered"]
        all_rows = [r for r in requests if r["route"] == route]
        # Occupancy uses clipped intervals. Service uses entire holds of in-window starts, through drain.
        occupied = 0
        for r in all_rows:
            for lane, _, _, acquired, hold in r["permits"]:
                if lane == "normal":
                    when = r["at"] + acquired
                    occupied += max(0, min(when + hold, end) - max(when, start))
        rows = [r for r in all_rows if start <= r["at"] < end]
        success = 201 if route == "create" else 200
        ok = [r for r in rows if r["status"] == success]
        leaders = [r for r in ok if any(p[0] == "normal" for p in r["permits"])]

        def hold_time(selected, pool="normal"):
            return round(sum(p[4] for r in selected for p in r["permits"] if p[0] == pool), 3)

        def leased(selected):
            return round(sum(r["leaseMs"] for r in selected), 3)

        def statements(selected):
            return sum(pair[0] for r in selected for pair in r["sql"].values())

        yield (
            run, arm.name, duration, route, offered, op["successful"], op["successfulInWindow"], op["failed"],
            0, len(rows), len(ok), len(leaders), hold_time(ok), hold_time(leaders), hold_time(ok, "bearer"),
            leased(ok), leased(leaders), statements(ok), statements(leaders), round(occupied, 3),
            hold_time([r for r in rows if r["status"] != success]),
        )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("arms", nargs="+", help="RUN,ENABLED,ARM_DIRECTORY e.g. run1,DS,path/to/DS")
    args = parser.parse_args()
    import sys
    out = csv.writer(sys.stdout, lineterminator="\n")
    out.writerow(COUNTERS)
    for value in args.arms:
        run, enabled, path = value.split(",", 2)
        if enabled not in {"D", "DS", "DC", "DSC"}:
            parser.error("Unknown lane mask")
        out.writerows(reduce_arm(run, Path(path), enabled))


if __name__ == "__main__":
    main()
