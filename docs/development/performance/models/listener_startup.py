"""Locate synchronous schema work on the listener clock, independently of external CPU samples."""
from __future__ import annotations

import argparse
import csv
from datetime import datetime
import json
from collections import defaultdict
from math import isfinite
from pathlib import Path
import sys

from journey_stages import distribution
from public_visits import public_visits
from single_a_demand import read_file


def union(intervals, left, right):
    paid, end = 0.0, left
    for start, finish in sorted(intervals):
        until = min(right, finish)
        paid += max(0, until-max(start, end))
        end = max(end, until)
    return paid


def evidence(arm):
    data = read_file(arm, "request-work")
    first = read_file(arm, "public-control")["readWindow"]
    spans = []
    if len(data["prepares"]) >= 5000 or len(data["beats"]) >= 75000:
        raise ValueError("Truncated synchronous observations")
    for site, surface, at, duration in data["prepares"]:
        if not all(isfinite(x) for x in (at, duration)) or duration < 1:
            raise ValueError("Invalid preparation record")
        spans.append((at-first, at-first+duration, site, surface))
    gaps = [(end-first-ms, end-first) for end, ms in data["beats"] if first <= end < first+120000 and ms > 200]
    return spans, gaps


def failures(arm):
    visits = list(public_visits(arm, 120))
    first = read_file(arm, "public-control")["readWindow"]
    groups = defaultdict(list)
    with (arm / "public-series.json").open() as series:
        for line in series:
            point = json.loads(line)
            if point["type"] == "Point" and point["metric"] == "public_read_failures":
                body = point["data"]
                tags = body["tags"]
                wall = datetime.fromisoformat(body["time"].replace("Z", "+00:00"))
                if wall.tzinfo is None or body["value"] != 1:
                    raise ValueError("Unknown error timestamp or multiplicity")
                groups[tags["journey"], tags["reason"], tags.get("detail", "")].append(wall.timestamp()*1000-first)
    for route in visits:
        failed = sum(len(events) for (k, _, _), events in groups.items() if k == route["journey"])
        if failed != route["offered"] - route["valid"]:
            raise ValueError("Unattributed outcome")
    for (k, reason, detail), events in sorted(groups.items()):
        yield dict(arm=arm.name, journey=k, reason=reason, detail=detail, count=len(events),
                   first_end=round(min(events), 2), last_end=round(max(events), 2))


def interior_samples(profile, start, end):
    # Only corroborate timed checks with complete 100 ms buckets inside the gap.
    # Recorded top lists discard singletons and tails. Missing dependency hits count as zero.
    clocks = profile["clocks"]
    offset = clocks["offset"]
    if (not clocks["n"] or clocks["ticks"] != clocks["n"] or abs(offset) > 50 or
            abs(clocks["duration"] - clocks["sum"]) > 100 or clocks["elapsed"] < clocks["duration"] - 1):
        return dict(samples=None, typebox_leaf=None, typebox_stack=None)
    selected = [(n, leaf, stack) for t, n, leaf, stack in profile["early"]
                if start + 1 <= t + offset and t + offset + 100 <= end - 1]
    return dict(samples=sum(n for n, _, _ in selected),
                typebox_leaf=sum(dict(leaf).get("dependency/typebox", 0) for _, leaf, _ in selected),
                typebox_stack=sum(dict(stack).get("dependency/typebox", 0) for _, _, stack in selected))


def summary(arm, by):
    if by == "failure":
        yield from failures(arm)
        return
    spans, gaps = evidence(arm)
    if by == "stall":
        profile = read_file(arm, "listener-start")
        for i, (left, right) in enumerate(gaps):
            overlapping = [(a, b, site) for a, b, site, _ in spans if min(b, right) > max(a, left)]
            sites = {site for _, _, site in overlapping}
            paid = sorted(((union([(a, b) for a, b, s in overlapping if s == site], left, right), site)
                           for site in sites), reverse=True)
            total = union([(a, b) for a, b, _ in overlapping], left, right)
            compiles = [(a, b) for a, b, site in overlapping if site.startswith("compile/")]
            yield dict(arm=arm.name, gap=i+1, start=round(left, 2), end=round(right, 2), wall=round(right-left, 2),
                       covered=round(total, 2), other=round(right-left-total, 2), sites=len(sites),
                       longest=paid[0][1] if paid else None, longest_ms=round(paid[0][0], 2) if paid else None,
                       compile_ms=round(union(compiles, left, right), 2), **interior_samples(profile, left, right))
        return
    groups = defaultdict(list)
    for a, b, site, surface in spans:
        phase = "before" if a < 0 else "opening" if a < 10000 else "later" if a < 120000 else "after"
        key = (phase, site, surface) if by == "site" else (phase, "*", "*")
        groups[key].append((a, b))
    for (phase, site, surface), times in sorted(groups.items()):
        start = min(a for a, _ in times)
        end = max(b for _, b in times)
        values = [b-a for a, b in times]
        yield dict(arm=arm.name, phase=phase, site=site, surface=surface, starts=len(times),
                   first_ms=round(start, 2), last_ms=round(end, 2), sum_ms=round(sum(values), 2),
                   union_ms=round(union(times, start, end), 2),
                   stall_overlap_ms=round(sum(union(times, a, b) for a, b in gaps), 2),
                   **distribution("call", values))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("arms", type=Path, nargs="+")
    parser.add_argument("--by", choices=("phase", "site", "stall", "failure"), default="phase")
    args = parser.parse_args()
    records = [r for arm in args.arms for r in summary(arm, args.by)]
    if records:
        writer = csv.DictWriter(sys.stdout, fieldnames=records[0], lineterminator="\n")
        writer.writeheader()
        writer.writerows(records)
