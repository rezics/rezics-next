"""Decompose observed writer starts into occupied slots and connection cost."""
import csv
import math
import sys
from collections import defaultdict
from pathlib import Path


def measure(rows):
    if not rows or len({r['listener'] for r in rows}) != len(rows):
        raise ValueError('Missing or duplicate listener')
    seconds, = {float(r['seconds']) for r in rows}

    def total(key):
        return sum(float(r[key]) for r in rows)

    def charge(label):
        return sum(float(r[label]) * float(r[label + '_ms']) for r in rows if float(r[label]))

    for row in rows:
        if any(not math.isfinite(float(row[k])) or float(row[k]) < 0 for k in
               ('visits', 'clean', 'retried', 'created', 'data_slots', 'seconds')):
            raise ValueError('Invalid service quantity')
        for k in ('clean', 'retried'):
            if float(row[k]) and not (0 < float(row[k + '_ms']) < math.inf):
                raise ValueError('Missing positive checkout time')
        if float(row['clean']) + float(row['retried']) != float(row['created']):
            raise ValueError('Lost response cohort')
    clean, retried, n = total('clean'), total('retried'), total('created')
    slots = total('data_slots')
    if (n != clean + retried or not 0 < clean <= n <= total('visits') or not seconds > 0 or
            not math.isfinite(slots) or slots <= 0):
        raise ValueError('Invalid writer population')
    regular = charge('clean') / clean
    extra = (charge('retried') - regular * retried) / n
    cost = slots * 1000 * seconds / n
    other = cost - regular - extra
    # Service is stored at 0.0001 slots and 0.001 milliseconds.
    if other < -(0.001 + len(rows) * 0.05 * seconds / n):
        raise ValueError('Successes exceed total occupied service')
    return dict(rate=n / seconds, slots=slots, cost=cost, clean=regular, retry=extra, other=other)


def changes(a, b):
    # Midpoints split a product difference exactly, including interactions.
    unit = -500 * (a['slots'] + b['slots']) / (a['cost'] * b['cost'])
    parts = dict(occupancy=500 * (b['slots'] - a['slots']) * (1 / a['cost'] + 1 / b['cost']),
                 **{key: unit * (b[key] - a[key]) for key in ('clean', 'retry', 'other')})
    if not math.isclose(b['rate'] - a['rate'], sum(parts.values()), abs_tol=1e-7):
        raise ValueError('Unbalanced rate change')
    return parts


def series(table, baseline, candidate):
    groups = defaultdict(list)
    for row in table:
        if row['series'] in (baseline, candidate):
            groups[row['series'], int(row['arm']), row['rate']].append(row)
    keys = sorted({(arm, rate) for _, arm, rate in groups})
    if not keys or len(groups) != 2 * len(keys):
        raise ValueError('Missing counterpart')
    for arm, rate in keys:
        left, right = (groups[k, arm, rate] for k in (baseline, candidate))
        if {(r['listener'], r['seconds']) for r in left} != {(r['listener'], r['seconds']) for r in right}:
            raise ValueError('Unmatched listener intervals')
        a, b = measure(left), measure(right)
        yield dict(baseline=baseline, candidate=candidate, arm=arm, offered=rate,
                   **{label + '_' + k: round(v, 4) for label, group in [('before', a), ('after', b),
                                                                         ('change', changes(a, b))]
                      for k, v in group.items()})


if __name__ == '__main__':
    with Path(__file__).with_name('listener_service.csv').open(encoding='utf8') as f:
        entries = list(csv.DictReader(f))
    out = None
    for pair in sys.argv[1:]:
        for row in series(entries, *pair.split('=')):
            if not out:
                out = csv.DictWriter(sys.stdout, fieldnames=row, lineterminator='\n')
                out.writeheader()
            out.writerow(row)
