"""Extract aggregate prices from a private first-revision differential.

Run with label=log arguments to reproduce initial_revision.csv. With no
arguments, report both orders against the sustained A budgets. A price
for an incomplete first revision cannot establish release capacity.
"""
import csv
import json
from math import isfinite
from pathlib import Path
import sys

from contribution import budget, replacement, report


def observations(label, path):
    """Retain one complete matched run. Never pool repeated attempts at a run."""
    lines = path.read_text().splitlines()

    def objects(prefix):
        return [json.loads(s[len(prefix):]) for s in lines if s.startswith(prefix)]

    rows = objects('Creation model ')
    expected = [(order, width, mode)
                for order, widths in enumerate(((1, 6), (6, 1))) for width in widths
                for mode in (('typed', 'expanded') if order else ('expanded', 'typed'))]
    if [(x['round'], x['width'], x['mode']) for x in rows] != expected:
        raise ValueError('Missing or reordered comparison')
    if len({(x['count'], x['background']) for x in rows}) != 1:
        raise ValueError('Unmatched population')
    n = 4 * rows[0]['count']
    if (objects('Typed original proof ') != [dict(n=n, complete=n)]
            or objects('Creation native proof ') != [dict(n=n, complete=n, packets=n, prepared=n)]
            or lines.count('Typed original selection proof stale, change, original-minimized, successor-withdrawn') != 1
            or sum(s.startswith('test/performance/creation-model.test.ts: PASS;') for s in lines) != 1
            or not any('fsync=on synchronous_commit=on full_page_writes=on' in s for s in lines)):
        raise ValueError('Missing durable closure or lifecycle evidence')
    for x in rows:
        if x['failed'] or x['committed'] != x['count']:
            raise ValueError('Incomplete price')
        yield dict(series=label, background=x['background'], width=x['width'], order=x['round'],
                   mode=x['mode'], originals=x['committed'], retries=x['retries'],
                   postgres_us=x['cpuUs']['postgres'], application_us=x['cpuUs']['application'],
                   total_us=x['cpuUs']['total'], wal_bytes=x['wal'], elapsed_ms=round(x['elapsedMs'], 3),
                   p50=round(x['p50'], 3), p95=round(x['p95'], 3))


def per_attempt(row):
    total, retries = int(row['originals']), int(row['retries'])
    cpu = int(row['postgres_us'])
    if total <= 0 or retries < 0 or not 0 < cpu <= int(row['total_us']):
        raise ValueError('Inconsistent attempt bill')
    return cpu / 1000 / (total + retries)


def shared_price(before, after, fraction):
    """Common CPU ms/attempt needed to leave the affected fraction affordable.

    Suppose both commands contain the same untouched charge K each attempt.
    Solve (after - K) <= fraction * (before - K) with 0 <= K < before.
    Leave zero room for the obligations missing from the partial treatment.

    >>> shared_price(12, 8, .5)
    4.0
    >>> shared_price(12, 5, .5)
    0
    >>> shared_price(12, 13, .5) is None
    True
    """
    if not all(map(isfinite, (before, after, fraction))) or min(before, after) <= 0 or not 0 < fraction < 1:
        raise ValueError('Invalid prices')
    if after >= before:
        return None
    return max(0, (after - fraction * before) / (1 - fraction))


def pairs(rows):
    items = iter(rows)
    for x, y in zip(items, items, strict=True):
        if any(x[k] != y[k] for k in ('series', 'width', 'order', 'background', 'originals')):
            raise ValueError('Unmatched pair')
        old, new = (x, y) if x['order'] == '0' else (y, x)
        if old['mode'] != 'expanded' or new['mode'] != 'typed':
            raise ValueError('Invalid order')
        yield old, new


def write(rows):
    out = None
    for row in rows:
        if out is None:
            out = csv.DictWriter(sys.stdout, row, lineterminator='\n')
            out.writeheader()
        out.writerow(row)


def common_credit(row, affected):
    """Exclude HTTP write-rate work absent in both signed command blocks.

    >>> common_credit(dict(create_pg_ms=120, installs=10, rate_cpu_ms=10, rate_checks=9), 8)
    3.0
    >>> common_credit(dict(create_pg_ms=120, installs=10, rate_cpu_ms=10, rate_checks=0), 8)
    Traceback (most recent call last):
        ...
    ValueError: Unpriced HTTP rate checks
    """
    if row['rate_checks'] <= 0 or not 0 < row['rate_cpu_ms'] < row['create_pg_ms']:
        raise ValueError('Unpriced HTTP rate checks')
    return (row['create_pg_ms'] - row['rate_cpu_ms']) / row['installs'] - affected


def comparisons(rows):
    offers = [(i, r, replacement(r, budget(r, places, 101)))
              for _, (name, i), _, _, r, lost, places in report() if name == 'cohortCostA' and i and not lost]
    for old, new in pairs(rows):
        before, after = per_attempt(old), per_attempt(new)
        attempts = 1 + int(new['retries']) / int(new['originals'])
        for arm, r, b in offers:
            fraction = b['limit'] / b['install_equivalent']
            price = shared_price(before, after, fraction)
            # Even this allowance grants both trials every other completed
            # creator operation at the mixed price despite differing retries.
            outside = common_credit(r, b['install_equivalent'])
            if not 0 <= outside < min(before, after):
                raise ValueError('Outside credit exceeds observed block')
            cost = b['install_equivalent'] * (after - outside) / (before - outside)
            yield dict(series=old['series'], width=old['width'], order=old['order'], arm=arm,
                       before=round(before, 4), after=round(after, 4), fraction=round(fraction, 4),
                       common_needed=None if price is None else round(price, 4),
                       rate_excluded=round(r['rate_cpu_ms'] / r['installs'], 4),
                       outside=round(outside, 4), projected=round(cost, 4),
                       room=round(b['limit'] - cost, 4),
                       observed_retry_room=round(b['per_birth'] / attempts - cost, 4))


if __name__ == '__main__':
    if len(sys.argv) > 1:
        write(r for arg in sys.argv[1:] for name, path in [arg.split('=', 1)]
              for r in observations(name, Path(path)))
    else:
        with Path(__file__).with_suffix('.csv').open() as f:
            write(comparisons(csv.DictReader(f)))
