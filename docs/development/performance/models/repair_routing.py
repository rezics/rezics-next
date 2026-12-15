"""Separate elapsed query charges into the number of calls and time per call.

An ordinary series describes a contrast only. A switchback holds the reader
constant, changes only the routing function and checks that all four arms
finished. No diagnostic observation qualifies as a capacity run.
"""
import csv
import math
import sys
from collections import Counter
from pathlib import Path

import capacity_service
from publication_work import publisher, snapshots
from window_service import read, score

OWNERS = ('subject', 'discovery', 'links', 'page', 'other')
KINDS = ('sql', 'begin', 'commit', 'rollback')
CONTROLS = ('profile', 'listeners', 'sessions', 'pool_policy', 'worker_sessions',
            'relation_sessions', 'writers', 'buffers', 'statements', 'seconds')


def split(calls_a, ms_a, calls_b, ms_b):
    """Exact symmetric decomposition, in the same units as the two elapsed charges."""
    for calls, ms in ((calls_a, ms_a), (calls_b, ms_b)):
        if not (math.isfinite(calls) and math.isfinite(ms) and calls >= 0 and ms >= 0 and (calls or not ms)):
            raise ValueError('Unknown call price')
    if not calls_a or not calls_b:
        # No price comparison exists for work present on only one side.
        return ms_b - ms_a, 0
    a, b = ms_a / calls_a, ms_b / calls_b
    return (calls_b - calls_a) * (a + b) / 2, (b - a) * (calls_a + calls_b) / 2


def check_order(rows, order):
    if order not in ('ABBA', 'BAAB') or len(rows) != 5:
        raise ValueError('Need a complete switchback')
    for index, row in enumerate(rows):
        width = None if not index else {'A': 4, 'B': 16}[order[index-1]]
        if row['proof'] != dict(order=order, index=index, width=width):
            raise ValueError('Mismatched route or sequence')
        if not row['drained'] or not row['stable']:
            raise ValueError('Unfinished or replaced publication')
        if index and any(row[k] != rows[1][k] for k in (*CONTROLS, 'rate')):
            raise ValueError('Cannot compare different arms')


def observe(label, root):
    points = snapshots(root / 'publisher.ndjson')
    result = []
    for path in root.glob('book-*/proof.json'):
        start, row = score(label, path.parent)
        if row['relation_sessions'] or row['births'] <= 0:
            raise ValueError('Need all worker charges and positive writes')
        samples = read(path.parent / 'samples.json')
        end = start + row['seconds'] * 1000
        row['proof'] = read(path).get('repairTrial')
        row['parts'] = Counter()
        worker = publisher(points, start, samples[-1]['time'], parts=row['parts'])
        charges = row['parts']
        if (sum(charges[o, k, 'calls'] for o in OWNERS for k in KINDS) != worker['sql'] or
                not math.isclose(sum(charges[o, k, 'ms'] for o in OWNERS for k in KINDS),
                                 worker['sql_ms'], abs_tol=0.006)):
            raise ValueError('Unreconciled worker operations')
        row['conflicts'] = worker['conflicts']
        row['worker_ms'] = worker['worker_cpu_ms']
        row['full'] = capacity_service.pressure(samples, start, end)['cpu_full_pct']
        lo, hi, _ = capacity_service.interval(samples, start, end)
        first, last = (s['resources'].get('scheduling') for s in (samples[lo], samples[hi]))
        row['throttles'] = ''
        if row['proof'] or first or last:
            counts = [s.get('nr_throttled') if s else None for s in (first, last)]
            if any(type(n) is not int for n in counts) or not 0 <= counts[0] <= counts[1]:
                raise ValueError('Missing or reset throttle sample')
            row['throttles'] = counts[1] - counts[0]
        result.append((start, row))
    rows = [r for _, r in sorted(result)]
    if not rows:
        raise ValueError('No offers')
    if any(r['proof'] is not None for r in rows):
        check_order(rows, (rows[0]['proof'] or {}).get('order'))
    return rows


def contrast(before, after):
    """Time a complete worker spent on submitted calls per durable birth.

    Keep a distinct price for each owner's regular statements, begins, commits
    and rollbacks. A changed mix within one category can still affect price.
    """
    if any(before[key] != after[key] for key in (*CONTROLS, 'rate')):
        raise ValueError('Mismatched rates or resources')
    if not all(r['stable'] and r['drained'] for r in (before, after)):
        raise ValueError('Incomplete observation')
    for owner in OWNERS:
        count, price = 0, 0
        a, b = Counter(), Counter()
        for kind in KINDS:
            pair = []
            for arm, totals in ((before, a), (after, b)):
                values = {k: arm['parts'][owner, kind, k] / arm['births'] for k in ('ms', 'calls', 'conflicts')}
                totals.update(values)
                pair.extend([values['calls'], values['ms']])
            quantity, duration = split(*pair)
            count += quantity
            price += duration
        if not math.isclose(b['ms'] - a['ms'], count + price, abs_tol=1e-8):
            raise ValueError('Unreconciled time')
        yield dict(owner=owner, calls_a=a['calls'], calls_b=b['calls'],
                   conflicts_a=a['conflicts'], conflicts_b=b['conflicts'],
                   ms_a=a['ms'], ms_b=b['ms'], from_calls_ms=count, from_price_ms=price)


def contrasts(args):
    series = []
    for arg in args:
        name, path = arg.split('=', 1)
        series.append(observe(name, Path(path)))
    for rows in series:
        if not rows[0]['proof']:
            continue
        for x, y in ((1, 2), (3, 4)):
            a, b = sorted((rows[x], rows[y]), key=lambda r: r['proof']['width'])
            yield a['proof']['index'], b['proof']['index'], a, b
    pilot = [rows for rows in series if not rows[0]['proof']]
    if pilot:
        if len(pilot) != 2 or len(pilot[0]) != len(pilot[1]):
            raise ValueError('Supply two ordinary series in the same order')
        for i, (a, b) in enumerate(zip(*pilot)):
            yield i, i, a, b


def main(args):
    writer = None
    for x, y, a, b in contrasts(args):
        base = dict(series_a=a['series'], arm_a=x, series_b=b['series'], arm_b=y, rate=a['rate'],
                    order=(a['proof'] or {}).get('order', 'separate'), cpu_full_a=a['full'], cpu_full_b=b['full'],
                    throttles_a=a['throttles'], throttles_b=b['throttles'],
                    births_a=a['births'], births_b=b['births'], timely_a=a['on_time'], timely_b=b['on_time'])
        for item in contrast(a, b):
            row = {**base, **{k: round(v, 5) if isinstance(v, float) else v for k, v in item.items()}}
            if not writer:
                writer = csv.DictWriter(sys.stdout, fieldnames=row, lineterminator='\n')
                writer.writeheader()
            writer.writerow(row)


if __name__ == '__main__':
    main(sys.argv[1:])
