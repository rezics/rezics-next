"""Screen Discovery replacements on original overlapping arrivals, one HTTP request at a time."""
from __future__ import annotations

import argparse
import csv
import math
import sys
from collections import Counter, defaultdict
from pathlib import Path

from journey_stages import distribution
from offer_routes import interval, limits
from single_a_demand import read_file


def split(request, marks):
    """Measure disjoint spans between progress receipts, without summing overlapping SQL timers."""
    if request['status'] != 200 or not marks:
        return
    milestones = tuple((v[3], v[4]) for v in marks)
    opened = (('allocation', 'active'), ('capture', 'captured'), ('query', 'queried'), ('final', 'finished'))
    if milestones == opened:
        leg = 'open'
    elif milestones == opened[:1] + opened[2:] and request['surface'] == 'pagination':
        leg = 'next'
    else:
        return
    elapsed = request['elapsed']
    # Stage offsets are wall-clock integers. The outer elapsed time uses a monotonic clock.
    # Clip a sub-millisecond rounding crossing only at the right edge.
    if marks[-1][2] > elapsed + 1 or marks[0][2] < 0 or any(b[2] < a[2] for a, b in zip(marks, marks[1:])):
        raise ValueError('Inconsistent progress clocks')
    times = [min(elapsed, x[2]) for x in marks]
    if leg == 'next':
        times.insert(1, times[0])
    _, begin, queried, final = times
    return leg, dict(
        elapsed=elapsed, entry=times[0], capture=begin - times[0], query=queried - begin,
        final=final - queried, exit=elapsed - final,
        no_capture=elapsed - (begin - times[0]), no_query=elapsed - (queried - begin),
        no_final=elapsed - (final - queried), no_open_query=elapsed - (queried - times[0]),
        half_inner=elapsed - (final - times[0]) * .5, outside=elapsed - (final - times[0]),
    )


def phases(arm):
    control, start, stop = interval(arm)
    trace = read_file(arm, 'request-work')
    limits(control, trace)
    counts, grouped, marks = Counter(), defaultdict(list), defaultdict(list)
    for row in trace['serving']:
        if start <= row[0] < stop:
            marks[row[0], row[1]].append(row)
    for request in trace['requests']:
        surface = request['surface']
        if surface in ('home', 'kind', 'text', 'pagination') and start <= request['at'] < stop:
            counts[surface] += 1
            grouped[request['at'], surface].append(request)
    measured, unmatched = defaultdict(list), Counter()
    for key, requests in grouped.items():
        if len(requests) > 1:
            unmatched[key[1]] += len(requests)
            continue
        pair = split(requests[0], marks[key])
        if not pair:
            unmatched[key[1]] += 1
            continue
        leg, spans = pair
        measured[key[1], leg].append(spans)
    for surface in sorted(counts):
        if counts[surface] != unmatched[surface] + sum(len(v) for (s, _), v in measured.items() if s == surface):
            raise ValueError('Unbalanced Discovery coverage')
        for leg in ('open', 'next') if surface == 'pagination' else ('open',):
            rows = measured[surface, leg]
            # A fixed-price lower screen. Assign each request a required fractional reduction of
            # its entire inner path to reach 100 ms. A value >= 1 means this cannot suffice.
            shares = [
                max(0, r['elapsed'] - 100) / (r['elapsed'] - r['outside'])
                if r['elapsed'] > r['outside'] else 0 if r['elapsed'] < 100 else math.inf
                for r in rows
            ]
            keys = ('elapsed', 'entry', 'capture', 'query', 'final', 'exit', 'no_capture', 'no_query',
                    'no_final', 'no_open_query', 'half_inner', 'outside')
            yield dict(arm=arm.name, surface=surface, leg=leg, http=counts[surface],
                       outside_sample=unmatched[surface], measured=len(rows),
                       **{col: v for name in keys for col, v in distribution(name, [r[name] for r in rows]).items()},
                       **distribution('inner_cut', shares))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('arms', type=Path, nargs='+')
    items = [item for arm in parser.parse_args().arms for item in phases(arm)]
    if not items:
        parser.error('No Discovery visits')
    writer = csv.DictWriter(sys.stdout, fieldnames=list(items[0]), lineterminator='\n')
    writer.writeheader()
    writer.writerows(items)
