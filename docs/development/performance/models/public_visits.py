"""Keep public journeys and redirects separate in a complete 12/s offer."""
from __future__ import annotations

import argparse
import csv
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

from journey_stages import distribution

NAMES = ("home", "subject", "page", "kind", "text", "pagination")


def public_visits(arm, seconds):
    completed, elapsed, http, codes, failures = Counter(), defaultdict(list), defaultdict(list), Counter(), Counter()
    outcomes = Counter()
    with (arm / "public-series.json").open() as raw:
        for line in raw:
            point = json.loads(line)
            if point["type"] != "Point":
                continue
            data = point["data"]
            metric = point["metric"]
            tags = data.get("tags") or {}
            journey = tags.get("journey")
            value = data["value"]
            if metric == "public_journey_ms":
                completed[journey] += 1
                if tags["result"] == "valid":
                    elapsed[journey].append(value)
            elif metric == "public_read_failures":
                failures[journey, tags["reason"]] += int(value)
            elif metric == "http_req_duration":
                http[journey].append(value)
                codes[journey, tags.get("status")] += 1
            elif metric in ("iterations", "dropped_iterations"):
                outcomes[metric] += int(value)
            elif metric == "public_read_valid":
                outcomes["observed"] += 1
                outcomes["valid"] += int(value)
    # A constant-arrival-rate run can dispatch one final iteration at the boundary.
    # Preserve that visit and require it to follow the original cyclic assignment.
    count = outcomes["iterations"]
    boundary = count - seconds * 12
    if (
        boundary not in (0, 1) or outcomes["dropped_iterations"] or outcomes["observed"] != count
        or outcomes["valid"] != sum(map(len, elapsed.values()))
        or set(completed) != set(NAMES) or sum(completed.values()) != count
    ):
        raise ValueError("Public visits need a complete, balanced issuer trace")
    for name in NAMES:
        total = completed[name]
        failures_seen = sum(v for (j, _), v in failures.items() if name == j)
        if total != seconds * 2 + (boundary if name == NAMES[0] else 0) or total != len(elapsed[name]) + failures_seen:
            raise ValueError("Inconsistent visit count")
        budget = 200 if name == "pagination" else 100
        yield dict(
            arm=arm.name, journey=name, offered=total, valid=len(elapsed[name]), failed=failures_seen,
            wrong=failures[name, "wrong_result"], unavailable=failures[name, "http_503"],
            restart=failures[name, "http_409"], valid_late=sum(ms >= budget for ms in elapsed[name]),
            http=len(http[name]), redirects=codes[name, "308"],
            **distribution("valid", elapsed[name]), **distribution("http", http[name]),
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("arms", type=Path, nargs="+")
    parser.add_argument("--seconds", type=int, default=120)
    args = parser.parse_args()
    rows = [r for arm in args.arms for r in public_visits(arm, args.seconds)]
    writer = csv.DictWriter(sys.stdout, fieldnames=list(rows[0]), lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
