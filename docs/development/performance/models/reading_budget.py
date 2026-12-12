"""Evaluate critical-path savings needed for first and stable reading at the original width."""
import argparse
import csv
import math
import sys
from pathlib import Path

from sustained_reading import pairs, receipt


def need(sample, quantile, cap, admission, body, gap):
    """Least common fraction of the specified work to remove per visit, allowing no reordered stages."""
    # Ineligible or unfinished turns cost infinity. A covered fraction above 1 is infeasible.
    ranks = []
    for a, g, b, _, t in sample:
        removable = a * admission + b * body + g * gap
        ranks.append(0 if t <= cap else (t - cap) / removable if removable else math.inf)
    rank = math.ceil(quantile * 20)
    if len(ranks) < rank:
        return None
    value = sorted(ranks)[rank - 1]
    return round(100 * value, 3) if math.isfinite(value) else 'unreachable'


def screen(turns, cap=500):
    for action in ('next', 'previous'):
        observed = list(pairs(turns, action))
        if any(not (0 <= parts[-2] <= parts[-1]) for parts in observed):
            raise ValueError('Cannot time an inverted first and stable pair')
        for name, metric in (('first', 4), ('stable', 5)):
            sample = [(*parts[:4], parts[metric]) for parts in observed]
            for quantile in (.5, .95, .99):
                for region, admission, body, gap in (
                    ('gap', 0, 0, 1), ('admission', 1, 0, 0), ('body', 0, 1, 0),
                    ('paired_round', .5, .25, 0), ('both', 1, 1, 0),
                ):
                    price = [t - a * admission - b * body - g * gap for a, g, b, _, t in sample]
                    rank = math.ceil(20 * quantile)
                    yield dict(action=action, stage=name, q=quantile, allowed_ms=cap, region=region, scheduled=20,
                               measured=len(sample), now=sum(r[-1] <= cap for r in sample), required=rank,
                               minimum_percent=need(sample, quantile, cap, admission, body, gap),
                               free_timely=sum(t <= cap for t in price),
                               free_ms=round(sorted(price)[rank-1], 3) if len(price) >= rank else None)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('log', type=Path)
    args = parser.parse_args()
    sessions, passed = receipt(args.log)
    result = [dict(host_pass=passed, **r) for r in screen(sessions.get('turn', []))]
    out = csv.DictWriter(sys.stdout, fieldnames=result[0], lineterminator='\n')
    out.writeheader()
    out.writerows(result)
