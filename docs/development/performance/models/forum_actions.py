"""Reduce the private advice-policy offer with the repository's ordinary F2 arithmetic."""
import argparse
import csv
import json
import sys
from collections import Counter
from pathlib import Path

from thread_preparation import SHAPES, TIMED, SLOTS, concurrent, decode, outcomes, resource
from thread_sql_cost import price

ARMS = ('base', 'policy', 'advice', 'both')
ORDERS = [tuple(ARMS[(i + j) % 4] for j in (0, 1, 3, 2)) for i in range(4)] * 2


def coverage(raw):
    for arm in ARMS:
        for kind, shapes, n in [('sql', SHAPES, 1), ('timing', TIMED, 12), ('concurrent', ('member', 'guest'), 8)]:
            for shape in shapes:
                expected = {(i, j) for i in range(n) for j, label in enumerate(SLOTS if kind == 'concurrent' else [shape])
                            if label == shape}
                accepted = {}
                extra = 0
                for wave in raw:
                    if wave.get('arm') != arm or wave['event'] != kind:
                        continue
                    for item in wave['visits'] if kind == 'concurrent' else [wave]:
                        if item['shape'] != shape:
                            continue
                        key = wave['round'], item.get('slot', 0)
                        if key in accepted or key not in expected:
                            extra += 1
                        else:
                            accepted[key] = item
                good = [item for item in accepted.values() if item.get('correct') and item.get('status') == 200]
                query = accepted.get((0, 0)) if kind == 'sql' else None
                observed = sum(v.get('status') == 200 for v in accepted.values())
                yield dict(arm=arm, kind=kind, shape=shape, planned=len(expected), recorded=len(accepted),
                           status200=observed, bytes=query and query['bytes'], sql=query and query['statements'],
                           adjacent=query and query['compactReads'], direct=query and query['directReads'],
                           advice=query and query['packetReads'],
                           absent=len(expected) - len(accepted), extra=extra, correct=len(good),
                           failed=len(accepted) - len(good),
                           late250=None if kind == 'sql' else sum(v['received' if kind == 'concurrent' else 'elapsedMs'] > 250
                                                                   for v in good))


def visits(calls):
    for shape in SHAPES:
        def samples(arm):
            return [calls['timing', shape, arm, n] for n in range(12)] if shape in TIMED else []

        def times(arm):
            return [item['elapsedMs'] for item in samples(arm)]

        for arm in ARMS:
            item = calls['sql', shape, arm, 0]
            yield dict(arm=arm, shape=shape, **{k: item[k] for k in (
                'bytes', 'statements', 'buyerReads', 'buyerPlans', 'directReads', 'compactReads', 'packetReads',
                'openingReads', 'exactBodyReads', 'watchReads', 'choices', 'totals')},
                **outcomes(times(arm), times('base')),
                **(resource(samples(arm)) if shape in TIMED else {k: None for k in resource([item])}))


def tables(path, table):
    ledger = path / 'f2-windows.jsonl'
    raw = [json.loads(line) for line in ledger.read_text().splitlines()]
    # The failed first instrument kept the earlier design label. Permit that
    # label for loss accounting only. Its source is bound by the outer patch.
    tag = raw[0].get('base') if raw else None
    legacy = tag == '89003ebb4dd3e' and table == 'coverage'
    if not raw or tuple(raw[0].get(k) for k in ('treatment', 'base', 'paired', 'watch')) != (
        'advice-policy', tag if legacy else 'cdb3143d4867f', True, True
    ):
        raise ValueError('Unexpected treatment or baseline')
    counts = list(coverage(raw))
    if table == 'coverage':
        return counts
    if any(r['absent'] or r['extra'] or r['failed'] for r in counts):
        raise ValueError('Incomplete or unmatched offer. Use coverage.')
    calls = decode(ledger, ARMS, ORDERS)
    for shape in SHAPES:
        control = calls['sql', shape, 'base', 0]
        for arm in ARMS:
            item = calls['sql', shape, arm, 0]
            for k in ('bytes', 'buyerReads', 'buyerPlans', 'watchReads', 'choices', 'totals',
                      'openingReads', 'exactBodyReads', 'plans'):
                if item[k] != control[k]:
                    raise ValueError('Changed native disclosure or envelope')
            if shape == 'member' and (item['buyerReads'], item['buyerPlans'], item['choices'],
                                      item['totals'], item['watchReads']) != (42, 42, 1, 1, 2):
                raise ValueError('Changed current member work')
            if shape == 'member':
                policy, advice = arm in ('policy', 'both'), arm in ('advice', 'both')
                if (bool(item['compactReads']) != policy or item['packetReads'] != 2*int(advice)
                        or (item['directReads'] > control['directReads']) != policy):
                    raise ValueError('Missing activation or changed baseline')
            if shape == 'guest' and any(item[k] for k in ('packetReads', 'buyerPlans', 'directReads', 'compactReads')):
                raise ValueError('Unexpected guest work')
    if table == 'visits':
        return list(visits(calls))
    if table != 'sql':
        return list(concurrent(calls, table == 'resources', ARMS, ORDERS))
    traces = [json.loads(line) for line in (path / 'f2-costs.jsonl').read_text().splitlines()]
    if Counter((r['shape'], r['arm']) for r in traces) != Counter((s, a) for s in SHAPES for a in ARMS):
        raise ValueError('Changed instrumentation')
    rows = []
    for trace in traces:
        # Retain the observer's allowlisted stage name as the first object for the common reducer.
        for i, tag in enumerate(trace['tags']):
            verb, _, digest = tag.split(' ')
            if verb in {'realm', 'binding', 'compact', 'general', 'advice'}:
                trace['tags'][i] = 'SELECT ' + verb + ' ' + digest
        rows.extend(price(trace, calls['sql', trace['shape'], trace['arm'], 0]))
    return rows


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    parser.add_argument('table', choices=['coverage', 'visits', 'simultaneous', 'resources', 'sql'])
    args = parser.parse_args()
    rows = tables(args.directory, args.table)
    writer = csv.DictWriter(sys.stdout, fieldnames=list(dict.fromkeys(k for row in rows for k in row)), lineterminator='\n')
    writer.writeheader()
    writer.writerows(rows)
