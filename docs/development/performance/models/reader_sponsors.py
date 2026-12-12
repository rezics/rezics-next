"""Price the immediately preceding matched comparison without asserting it was the reserved donor."""
from __future__ import annotations

import argparse
import csv
from collections import Counter, defaultdict
from pathlib import Path
import sys

from journey_stages import distribution
from offer_routes import public_statement_window
from single_a_demand import read_file

ENROLL = "WITH search.public_filter_observation,search.public_filter_pit,search.public_filter_reference,search.public_filter_pit_claim "
RELEASE = "UPDATE search.public_filter_pit,search.public_filter_observation "
RESERVE = "WITH search.public_filter_pit,search.public_filter_observation,search.public_filter_reference "


def rows(arm):
    trace = read_file(arm, "request-work")
    start, stop, _ = public_statement_window(arm, trace)
    stamps = defaultdict(list)
    for row in trace["requests"]:
        if start <= row["at"] < stop:
            stamps[row["at"]].append(row)
    names = trace["summaries"]
    offers = sorted((s for s in trace["leases"] if start <= s[0] < stop), key=lambda v: v[0])
    if any(s[2] != 200 or s[3] is not True for s in offers):
        raise ValueError("This screen requires matching physical probes")
    hits = Counter(s[4] for s in offers)
    totals, samples, misses = Counter(), [], []
    prior = None
    for i, (at, elapsed, _, _, entered) in enumerate(offers, 1):
        matched = [r for r in stamps[entered] if any(names[int(k)].startswith(RESERVE) for k in r["sql"])]
        if len(matched) != 1 or hits[entered] != 1:
            totals["ambiguous"] += 1
            prior = None
            continue
        row, = matched
        def costs(prefix):
            return [v for k, v in row["sql"].items() if names[int(k)].startswith(prefix)]
        if costs(RESERVE)[0][0] != 1 or not -1 <= at-entered <= row["elapsed"]+1:
            raise ValueError("Probe and request clocks do not reconcile")
        samples.append(costs(RESERVE)[0][1])
        enrolled = bool(costs(ENROLL))
        rollback = bool(costs("ROLLBACK "))
        loss = any(s[:2] == [entered, row["surface"]] and s[3:5] == ["capture", "observation_lost"]
                   for s in trace["serving"])
        totals["enroll"] += enrolled
        totals["stop"] += bool(costs(RELEASE))
        totals["rollback"] += rollback
        totals["lost"] += loss
        if prior:
            totals["adjacent"] += 1
            totals["prior_stop"] += prior[1]
            totals["prior_stop_overlaps"] += prior[1] and prior[2] >= at
        if enrolled and rollback and loss:
            misses.append((i, row["surface"], entered-start, at-entered, prior))
        prior = row["surface"], bool(costs(RELEASE)), entered+row["elapsed"]
    base = dict(arm=arm.name, probes=len(offers), linked=len(samples), ambiguous=totals["ambiguous"],
                enrolled=totals["enroll"], stop=totals["stop"], rollback=totals["rollback"], lost=totals["lost"],
                adjacent=totals["adjacent"], prior_stop=totals["prior_stop"],
                prior_stop_overlaps=totals["prior_stop_overlaps"], reserve_ms=round(sum(samples), 2),
                **distribution("reserve", samples))
    for i, surface, rel, delta, previous in misses or [(None,)*5]:
        yield dict(**base, probe=i, surface=surface, entry_ms=rel, compared_ms=delta,
                   previous=previous[0] if previous else None, retiring=previous[1] if previous else None,
                   previous_end_ms=round(previous[2]-start-rel, 2) if previous else None)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("arms", type=Path, nargs="+")
    records = [row for arm in p.parse_args().arms for row in rows(arm)]
    writer = csv.DictWriter(sys.stdout, fieldnames=records[0], lineterminator="\n")
    writer.writeheader()
    writer.writerows(records)
