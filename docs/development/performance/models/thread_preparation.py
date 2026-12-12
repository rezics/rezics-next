"""Compare the same signed and guest thread visits, with separate SQL and simultaneous controls."""
from __future__ import annotations

import argparse
import csv
import itertools
import json
import sys
from collections import Counter
from pathlib import Path

from journey_stages import distribution

ARMS = ('base', 'setup', 'window')
ORDERS = list(itertools.permutations(ARMS))
CLOCK_ARMS = (*ARMS, 'clock')
CLOCK_ORDERS = [tuple(CLOCK_ARMS[(i + j) % 4] for j in (0, 1, 3, 2)) for i in range(4)] * 2
SHAPES = ('point', 'member', 'guest', 'locate', 'return')
TIMED = ('member', 'guest', 'return')
SLOTS = ('member',) * 4 + ('guest',)


def decode(path, arms, orders):
    raw = [json.loads(line) for line in path.read_text().splitlines()]
    if not raw or raw[0]['event'] != 'begin' or raw[-1]['event'] != 'passed':
        raise ValueError('Incomplete run. Account for missing visits before comparing arms.')
    expected = Counter({'begin': 1, 'sql': len(SHAPES)*len(arms), 'timing': 12*len(arms)*len(TIMED),
                        'concurrent': len(orders)*len(arms), 'passed': 1})
    if Counter(row['event'] for row in raw) != expected:
        raise ValueError('Changed schedule')
    calls = {}
    for row in raw[1:-1]:
        event = row['event']
        arm = row['arm']
        shape = row.get('shape')
        number = row['round']
        order = orders[number % len(orders)]
        key = (event, shape, arm, number)
        if key in calls or row['position'] != order.index(arm):
            raise ValueError('Unmatched visit or arm order')
        demand = row['pressure']
        if demand['outstanding'] or demand['peak'] > demand['cap']:
            raise ValueError('Investigate unclosed or cross-window session charge')
        if event == 'concurrent':
            if [(v['slot'], v['shape']) for v in row['visits']] != list(enumerate(SLOTS)):
                raise ValueError('Changed simultaneous release')
            responses = row['visits']
        else:
            responses = [row]
            if not row['issued'] or not row['returned']:
                raise ValueError('Unissued or unfinished page')
        if any(not r['correct'] or r['status'] != 200 for r in responses):
            raise ValueError('Failed visit in a passed ledger')
        calls[key] = row
    return calls


def resource(rows):
    costs = [r['pressure'] for r in rows]
    return {
        'pool': max(r['cap'] for r in costs),
        'peak': max(r['peak'] for r in costs), 'waiting_at_acquire': max(r['waiting'] for r in costs),
        'checkouts': sum(r['arrivals'] for r in costs),
        'session_ms': round(sum(r['heldMs'] for r in costs), 3),
        'cpu_ms': round(sum(r['cpuMs'] for r in rows), 3),
        **{f'groups_{i}': sum(r['width'][i] for r in costs) for i in range(1, 5)},
        **distribution('wall_ms', [r['elapsedMs'] for r in rows]),
        **distribution('cpu_ms', [r['cpuMs'] for r in rows]),
        **distribution('held_ms', [r['heldMs'] for r in costs]),
    }


def outcomes(values, base, setup, window=None):
    def wins(ref):
        return sum(a < b for a, b in zip(values, ref, strict=True))

    return {
        'planned': len(values), 'correct': len(values), 'late250': sum(v > 250 for v in values),
        'faster_base': wins(base), 'faster_setup': wins(setup),
        **distribution('ms', values),
        **distribution('delta_base_ms', [a - b for a, b in zip(values, base, strict=True)]),
        **distribution('delta_setup_ms', [a - b for a, b in zip(values, setup, strict=True)]),
        **(dict(faster_window=wins(window),
                **distribution('delta_window_ms', [a - b for a, b in zip(values, window, strict=True)]))
           if window is not None else {}),
    }


def sequential(calls, arms):
    for shape in SHAPES:
        def samples(arm):
            return [calls['timing', shape, arm, i] for i in range(12)] if shape in TIMED else []

        def times(arm):
            return [r['elapsedMs'] for r in samples(arm)]

        for arm in arms:
            trace = calls['sql', shape, arm, 0]
            if shape in ('guest', 'member') and trace['buyerReads'] != (84 if shape == 'member' else 0):
                raise ValueError('Buyer proof count changed')
            yield {
                'shape': shape, 'arm': arm, 'trace_correct': 1, 'bytes': trace['bytes'],
                **{k: trace[k] for k in ('statements', 'buyerReads', 'openingReads', 'exactBodyReads')},
                **({'inverseClocks': trace['sampled']} if arms == CLOCK_ARMS else {}),
                **outcomes(times(arm), times('base'), times('setup'), times('window') if arms == CLOCK_ARMS else None),
                **(resource(samples(arm)) if shape in TIMED else {k: None for k in resource([trace])}),
            }


def concurrent(calls, resources, arms, orders):
    def waves(arm):
        return [calls['concurrent', None, arm, i] for i in range(len(orders))]

    def times(arm, shape):
        return [v['received'] for g in waves(arm) for v in g['visits'] if v['shape'] == shape]

    for arm in arms:
        if resources:
            batch = waves(arm)
            yield {'arm': arm, 'releases': len(batch),
                   **distribution('dispatch_ms', [v['dispatchMs'] for g in batch for v in g['visits']]),
                   **resource(batch)}
        else:
            for shape in ('member', 'guest'):
                yield {'arm': arm, 'shape': shape,
                       **outcomes(times(arm, shape), times('base', shape), times('setup', shape),
                                  times('window', shape) if arms == CLOCK_ARMS else None)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('ledger', type=Path)
    parser.add_argument('--clock', action='store_true', help='solo listing and inverse clock matrix')
    parser.add_argument('--table', choices=['visits', 'simultaneous', 'resources'], default='visits')
    args = parser.parse_args()
    arms, orders = (CLOCK_ARMS, CLOCK_ORDERS) if args.clock else (ARMS, ORDERS)
    calls = decode(args.ledger, arms, orders)
    rows = list(sequential(calls, arms) if args.table == 'visits'
                else concurrent(calls, args.table == 'resources', arms, orders))
    writer = csv.DictWriter(sys.stdout, fieldnames=rows[0], lineterminator='\n')
    writer.writeheader()
    writer.writerows(rows)


if __name__ == '__main__':
    main()
