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
PLAN_ARMS = ('unnamed', 'named')
PLAN_ORDERS = [PLAN_ARMS, PLAN_ARMS[::-1]] * 4
ROOT_ARMS = ('named', 'rows', 'combined')
ROOT_ORDERS = list(itertools.permutations(ROOT_ARMS))
DIRECT_ARMS = ('named', 'direct', 'buyer', 'both')
DIRECT_ORDERS = [tuple(DIRECT_ARMS[(i + j) % 4] for j in (0, 1, 3, 2)) for i in range(4)] * 2
FORUM_ARMS = ('base', 'pair', 'watch', 'both')
FORUM_ORDERS = [tuple(FORUM_ARMS[(i + j) % 4] for j in (0, 1, 3, 2)) for i in range(4)] * 2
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
    if arms == PLAN_ARMS and (raw[0].get('treatment'), raw[0].get('base')) != ('named-chain', 'c6b9768f44a7d'):
        raise ValueError('Unexpected reading page source')
    if arms == ROOT_ARMS and tuple(raw[0].get(k) for k in ('treatment', 'base', 'source')) != (
        'root-metadata', '2632350df9fe9', '13048be98cd6c'
    ):
        raise ValueError('Unexpected discussion root source')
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
    if arms == PLAN_ARMS:
        available = {'chain_v1', 'board_batch_v1', 'thread_batch_v1', 'post_batch_v1', 'revision_batch_v1'}
        for shape in SHAPES:
            before, after = (calls['sql', shape, arm, 0] for arm in arms)
            for key in ('buyerReads', 'openingReads', 'exactBodyReads', 'sampled'):
                if before[key] != after[key]:
                    raise ValueError('Changed native evidence')
            if before['plans'] or set(after['plans']) - available or after['sampled']:
                raise ValueError('Other statements changed')
            active = shape in TIMED
            if active != bool(after['plans'].get('chain_v1')):
                raise ValueError('Unexpected chain call scope')
    if arms == ROOT_ARMS:
        for shape in SHAPES:
            base, rows, combined = (calls['sql', shape, arm, 0] for arm in arms)
            for key in ('buyerReads', 'openingReads', 'exactBodyReads', 'sampled', 'bytes'):
                if not base[key] == rows[key] == combined[key]:
                    raise ValueError(f'Changed {key} for {shape}')
            for arm, item in zip(arms, (base, rows, combined), strict=True):
                plans = item['plans']
                if item['sampled'] or bool(plans) != (shape in TIMED):
                    raise ValueError('Unexpected access clock or statement scope')
                expected = {'member': 8, 'guest': 4, 'return': 8}.get(shape, 0) if arm == 'combined' else 0
                if plans.get('confirm_root_v1', 0) != expected:
                    raise ValueError('Unexpected number of opening confirmations')
    if arms == DIRECT_ARMS:
        if tuple(raw[0].get(k) for k in ('treatment', 'base', 'source', 'buyer')) != (
            'direct-post', '2632350df9fe9', 'a0087548f1a23', 'a8a7fc6964167'
        ):
            raise ValueError('Unexpected permission treatment')
        # A new backend can ask PostgreSQL for array type metadata. Keep its charge in
        # statements and costs. Require the companion trace before attributing any difference.
        by_arm = {}
        for line in path.with_name('f2-costs.jsonl').read_text().splitlines():
            item = json.loads(line)
            shape, arm = item['shape'], item['arm']
            row = calls['sql', shape, arm, 0]
            if (shape, arm) in by_arm or row['statements'] != len(item['times']) or row['elapsedMs'] != item['elapsedMs']:
                raise ValueError('Unmatched direct SQL observations')
            by_arm[shape, arm] = sum(
                not item['tags'][t[0]].startswith('SELECT pg_catalog.pg_attribute,pg_catalog.pg_type ')
                for t in item['times']
            )
        for shape in SHAPES:
            if len({by_arm[shape, arm] for arm in arms}) != 1:
                raise ValueError('Changed application statements')
            base, direct, buyer, both = (calls['sql', shape, arm, 0] for arm in arms)
            for key in ('buyerReads', 'openingReads', 'exactBodyReads', 'sampled', 'bytes', 'plans'):
                if not base[key] == direct[key] == buyer[key] == both[key]:
                    raise ValueError(f'Changed {key} for {shape}')
            if base['directReads'] or buyer['directReads'] or (shape == 'guest' and direct['directReads']):
                raise ValueError('Unexpected direct permission check')
            if base['buyerPlans'] or direct['buyerPlans'] or (shape == 'guest' and buyer['buyerPlans']):
                raise ValueError('Unexpected prepared buyer proof')
            if direct['directReads'] != both['directReads'] or buyer['buyerPlans'] != both['buyerPlans']:
                raise ValueError('Non-independent treatment exposure')
            if shape == 'member' and buyer['buyerPlans'] != 84:
                raise ValueError('Unproved sibling buyer selections')
            if shape == 'member' and not direct['directReads']:
                raise ValueError('No direct permission checks on the member page')
    if arms == FORUM_ARMS:
        if tuple(raw[0].get(k) for k in ('treatment', 'base', 'source', 'watch')) != (
            'forum-interval', '783e7f6b722d2', '6ef27c04333ac', '51db94626def9'
        ):
            raise ValueError('Unexpected forum source')
        for shape in SHAPES:
            base, pair, watch, both = (calls['sql', shape, arm, 0] for arm in arms)
            for key in ('bytes', 'watchReads', 'choices', 'totals'):
                if not base[key] == pair[key] == watch[key] == both[key]:
                    raise ValueError(f'Changed {key} at {shape}')
            for a, b in ((base, pair), (watch, both)):
                if a['openingReads'] != b['openingReads'] or a['exactBodyReads'] != b['exactBodyReads']:
                    raise ValueError('The interval cannot remove standalone Thread evidence')
                if shape == 'member' and (a['buyerReads'], b['buyerReads'], a['buyerPlans'], b['buyerPlans']) != (
                    84, 42, 84, 42
                ):
                    raise ValueError('Expected two complete sets of member probes in the paired interval')
                if shape == 'guest' and any(r['buyerReads'] or r['buyerPlans'] or r['watchReads'] for r in (a, b)):
                    raise ValueError('Private traffic on a guest request')
            for before, after in ((base, watch), (pair, both)):
                if shape in ('member', 'return'):
                    if before['watchReads'] != 2 or before['openingReads'] - after['openingReads'] != 2:
                        raise ValueError('Expected two current watch points and two fewer Thread disclosures')
                elif any(before[k] != after[k] for k in ('openingReads', 'exactBodyReads', 'plans')):
                    raise ValueError('Watch affected an unrelated read')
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


def outcomes(values, base, setup=None, window=None):
    def wins(ref):
        return sum(a < b for a, b in zip(values, ref, strict=True))

    return {
        'planned': len(values), 'correct': len(values), 'late250': sum(v > 250 for v in values),
        'faster_base': wins(base), **({'faster_setup': wins(setup)} if setup is not None else {}),
        **distribution('ms', values),
        **distribution('delta_base_ms', [a - b for a, b in zip(values, base, strict=True)]),
        **(distribution('delta_setup_ms', [a - b for a, b in zip(values, setup, strict=True)])
           if setup is not None else {}),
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
            probes = 42 if arms == FORUM_ARMS and arm in ('pair', 'both') else 84
            if shape in ('guest', 'member') and trace['buyerReads'] != (probes if shape == 'member' else 0):
                raise ValueError('Buyer proof count changed')
            yield {
                'shape': shape, 'arm': arm, 'trace_correct': 1, 'bytes': trace['bytes'],
                **{k: trace[k] for k in ('statements', 'buyerReads', 'openingReads', 'exactBodyReads')},
                **({'inverseClocks': trace['sampled']} if arms == CLOCK_ARMS else {}),
                **(dict(named=sum(trace['plans'].values()), names=len(trace['plans']))
                   if arms in (PLAN_ARMS, ROOT_ARMS, DIRECT_ARMS, FORUM_ARMS) else {}),
                **(dict(direct=trace['directReads'], buyerPlans=trace['buyerPlans']) if arms in (DIRECT_ARMS, FORUM_ARMS) else {}),
                **({k: trace[k] for k in ('watchReads', 'choices', 'totals')} if arms == FORUM_ARMS else {}),
                **(dict(confirmations=trace['plans'].get('confirm_root_v1', 0)) if arms == ROOT_ARMS else {}),
                **outcomes(times(arm), times(arms[0]), times('setup') if 'setup' in arms else None,
                           times('window') if arms == CLOCK_ARMS else None),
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
                       **outcomes(times(arm, shape), times(arms[0], shape),
                                  times('setup', shape) if 'setup' in arms else None,
                                  times('window', shape) if arms == CLOCK_ARMS else None)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('ledger', type=Path)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--plans', action='store_true', help='named versus unnamed page statements')
    mode.add_argument('--roots', action='store_true', help='current metadata and joined opening observations')
    mode.add_argument('--direct', action='store_true', help='two-key discussion point decisions')
    mode.add_argument('--forum', action='store_true', help='two outer disclosures and mounted watch')
    mode.add_argument('--clock', action='store_true', help='solo listing and inverse clock matrix')
    parser.add_argument('--table', choices=['visits', 'simultaneous', 'resources'], default='visits')
    args = parser.parse_args()
    arms, orders = (CLOCK_ARMS, CLOCK_ORDERS) if args.clock else (ARMS, ORDERS)
    if args.plans:
        arms, orders = PLAN_ARMS, PLAN_ORDERS
    if args.roots:
        arms, orders = ROOT_ARMS, ROOT_ORDERS
    if args.direct:
        arms, orders = DIRECT_ARMS, DIRECT_ORDERS
    if args.forum:
        arms, orders = FORUM_ARMS, FORUM_ORDERS
    calls = decode(args.ledger, arms, orders)
    rows = list(sequential(calls, arms) if args.table == 'visits'
                else concurrent(calls, args.table == 'resources', arms, orders))
    writer = csv.DictWriter(sys.stdout, fieldnames=rows[0], lineterminator='\n')
    writer.writeheader()
    writer.writerows(rows)


if __name__ == '__main__':
    main()
