"""Price home-local batches on a retained roster with a named clock.

Input TSV columns: cohort, home, id, at_us, enrollment. Give the clock an explicit
name. A transaction-start clock may differ from the time a committed item was ready.
"""
import argparse
import csv
import json
from collections import defaultdict
from pathlib import Path


def minimum_groups(home_times, span_us):
    """Minimum number of same-home groups, with no capacity limit per group."""
    groups = 0
    for times in home_times:
        end = None
        for time in times:
            if end is None or time > end:
                groups += 1
                end = time + span_us
    return groups


def full_packets(arrivals, span_us):
    """Maximize items in full fours with singles allowed, ignoring home conflicts."""
    index = full = distinct = 0
    while index + 3 < len(arrivals):
        if arrivals[index + 3][0] - arrivals[index][0] > span_us:
            index += 1
            continue
        homes = {home for _, home in arrivals[index:index + 4]}
        full += 4
        distinct += 4 if len(homes) == 4 else 0
        index += 4
    return {"upperItems": full, "attainedDistinctHomeItems": distinct}


def analyze(rows):
    homes = defaultdict(list)
    enrollments = {}
    ids = set()
    for row in rows:
        home, at = int(row["home"]), int(row["at_us"])
        key, enrollment = row["id"], row["enrollment"]
        if not key or key in ids or not enrollment or not 0 <= home < 4096 or at < 0:
            raise ValueError("Invalid or duplicate Book roster entry")
        if enrollments.setdefault(enrollment, home) != home:
            raise ValueError("A native enrollment crosses homes")
        ids.add(key)
        homes[home].append(at)
    times = [sorted(items) for items in homes.values()]
    arrivals = sorted((at, home) for home, instants in homes.items() for at in instants)
    groups = len(enrollments)
    lower = 0
    upper = max(items[-1] - items[0] for items in times)
    while lower < upper:
        middle = (lower + upper) // 2
        if minimum_groups(times, middle) <= groups:
            upper = middle
        else:
            lower = middle + 1
    return {
        "books": len(ids),
        "homes": len(homes),
        "observedGroups": groups,
        "maximumFurtherGroupsRemovable": groups - len(homes),
        "minimumSpanUsForAtMostObservedGroups": lower,
        "groupsOneMicrosecondBelow": minimum_groups(times, lower - 1) if lower else None,
        "minimumGroupsBySpanMs": {
            ms: minimum_groups(times, ms * 1000)
            for ms in (0, 2, 10, 100, 1000, 5000, 30000, 60000)
        },
        "crossHomeFullFoursBySpanMs": {
            ms: full_packets(arrivals, ms * 1000)
            for ms in (0, 2, 10, 25, 50, 100, 150, 250)
        },
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("roster", type=Path)
    parser.add_argument("--clock", required=True, help="the native meaning of at_us")
    args = parser.parse_args()
    by_cohort = defaultdict(list)
    with args.roster.open(newline="") as source:
        reader = csv.DictReader(source, delimiter="\t")
        required = {"cohort", "home", "id", "at_us", "enrollment"}
        if not required.issubset(reader.fieldnames or []):
            parser.error("Missing required TSV columns")
        for row in reader:
            if not row["cohort"]:
                parser.error("Missing cohort")
            by_cohort[row["cohort"]].append(row)
    if not by_cohort:
        parser.error("Empty roster")
    output = {
        "clock": args.clock,
        "cohorts": {key: analyze(rows) for key, rows in by_cohort.items()},
    }
    print(json.dumps(output, indent=2))


if __name__ == "__main__":
    main()
