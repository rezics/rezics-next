"""Price repeat disclosure before funding any writer-side changes.

Rebuild with one SERIES=LOG for each of the three native comparisons.
The replacement reads only compare projections on one repeatable snapshot.
Neither a matching value nor a cheap operation can certify withdrawal.
"""
import csv
from itertools import groupby
import json
from math import isfinite
from pathlib import Path
import sys

HERE = Path(__file__).parent
LIMITS = ('full', 'source', 'published', 'rank', 'stock', 'minimum')
PRICES = ('full', 'witness', 'positive', 'dynamic', 'witnessUpper', 'dynamicFree', 'source', 'published')
RUNS = {'proofPriceC': (LIMITS, 20), 'proofPriceA': (LIMITS, 20), 'witnessC': (PRICES, 60)}


def validate(label, blocks):
    modes, n = RUNS[label]
    expected = [(i, m, n) for i in range(4) for m in (modes if i in (0, 3) else reversed(modes))]
    if [(int(x['order']), x['mode'], int(x['pages'])) for x in blocks] != expected:
        raise ValueError('Missing page or order comparison')
    for x in blocks:
        for key in ('pg_us', 'total_us', 'elapsed_ms'):
            v = float(x[key])
            if not isfinite(v) or v <= 0:
                raise ValueError('Missing charge')


def observations(label, path):
    lines = Path(path).read_text().splitlines()
    if (lines.count('Proof comparison complete') != 1
            or sum(s.startswith('test/search/book-word-filter-http.test.ts: PASS;') for s in lines) != 1):
        raise ValueError('Missing private comparison or closure')
    prefix = 'Proof interval '
    rows = []
    for line in lines:
        if line.startswith(prefix):
            x = json.loads(line[len(prefix):])
            rows.append(dict(series=label, order=x['order'], mode=x['mode'], pages=x['pages'],
                             pg_us=x['pg'], total_us=x['total'], elapsed_ms=round(x['ms'], 4)))
    validate(label, rows)
    return rows


def allowance(full, residual, rate=1):
    """Available PG ms after paying for the operations that must remain.

    Charge the number of closed groups per offered member. Shrinking a
    group raises the savings required even at the same offer.

    >>> allowance(8, 3), allowance(8, 3, 2)
    (1.0, -1.0)
    >>> allowance(8, 3, 0)
    Traceback (most recent call last):
        ...
    ValueError: Invalid price or rate
    """
    if not all(isfinite(v) and v > 0 for v in (full, residual, rate)):
        raise ValueError('Invalid price or rate')
    return .5 * full / rate - residual


def report():
    with (HERE / 'cohort_service.csv').open() as f:
        costs = {(r['series'], int(r['arm'])): r for r in csv.DictReader(f)}
    for i in range(1, 5):
        r = costs['cohortCostA', i]
        billed = float(r['renewal_cpu_ms'])
        print('A', i, 'groups/members/completed/interrupted',
              *(r[k] for k in ('rank_groups', 'rank_members', 'renewals', 'search_lost')),
              'PG cores, ms/close', round(billed / float(r['seconds']) / 1000, 4),
              round(billed / int(r['renewals']), 4))

    def per_member(key):
        r = costs[key]
        return int(r['renewals']) / int(r['rank_members'])

    with (HERE / 'renewal.csv').open() as f:
        results = [(key, list(rows)) for key, rows in groupby(csv.DictReader(f), key=lambda x: x['series'])]
    if [k for k, _ in results] != list(RUNS):
        raise ValueError('Missing or repeated series')
    for name, blocks in results:
        validate(name, blocks)
        metrics = {}
        for mode in RUNS[name][0]:
            cells = [x for x in blocks if x['mode'] == mode]
            pages = sum(int(x['pages']) for x in cells)
            price = [int(x['pg_us']) / 1000 / int(x['pages']) for x in cells]
            fraction = [1 - n / d for n, d in zip(price, metrics.get('full', price), strict=True)]
            metrics[mode] = price
            print(name, mode, 'elapsed/PG ms, PG savings pooled/min/max',
                  *(round(v, 4) for v in (sum(float(x['elapsed_ms']) for x in cells) / pages,
                                         sum(price) / 4, 1 - sum(price) / sum(metrics['full']),
                                         min(fraction), max(fraction))))
        for key in [('cohortCostA', 4), ('cohortCostB', 4), ('cohortCostC', 2)]:
            rate = per_member(key) / per_member(('cohortCostA', 4))
            room = allowance(sum(metrics['full']) / 4, sum(metrics['published']) / 4, rate)
            print(key[0][-1], key[1], 'groups factor, room ms, reduction required',
                  round(rate, 4), round(room, 4), round(1 - .5 / rate, 4))


if __name__ == '__main__':
    if not sys.argv[1:]:
        report()
    else:
        logs = dict(s.split('=', 1) for s in sys.argv[1:])
        if len(logs) != len(sys.argv) - 1 or logs.keys() != RUNS.keys():
            raise ValueError('Expected one log per series')
        rows = [r for k in RUNS for r in observations(k, logs[k])]
        writer = csv.DictWriter(sys.stdout, rows[0].keys(), lineterminator='\n')
        writer.writeheader()
        writer.writerows(rows)
