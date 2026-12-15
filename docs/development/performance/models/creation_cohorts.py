"""Account for actual attempts, visitors and terminal checkpoints separately.

For a five-arm study, join by issuer start, listener acknowledgement and
physical originals. A statement dispatch is neither a commit nor CPU time.
"""
import csv
import json
import math
import sys
from collections import Counter
from pathlib import Path

from capacity_service import interval, service
from creation_schedule import difference, tracked
from creation_stages import actual
from origin_work import fanout
from window_service import read, score


def counts(*values):
    if any(type(n) is not int or not 0 <= n < 2**53 for n in values):
        raise ValueError('Missing or invalid physical count')


def initial(w):
    """Eligibility is recorded even for the control and includes retries.

    >>> initial(dict(entries=3, selected=1, eligible=2, adopted=2, nFact=6))
    {'selected': 1, 'attempts': 3, 'eligible': 2, 'adopted': 2, 'facts': 6}
    >>> initial(dict(entries=3, selected=0, eligible=2, adopted=2, nFact=6))
    Traceback (most recent call last):
        ...
    ValueError: Incomplete or crossed installation
    """
    out = dict(selected=w['selected'], attempts=w['entries'], eligible=w['eligible'],
               adopted=w['adopted'], facts=w['nFact'])
    counts(*out.values())
    if (w['selected'] > 1 or w['eligible'] > w['entries'] or
            w['adopted'] != w['selected'] * w['eligible'] or
            not w['adopted'] <= w['nFact'] <= 6 * w['adopted']):
        raise ValueError('Incomplete or crossed installation')
    return out


def visitors(w):
    readers = w['readers']
    if [r['role'] for r in readers] != ['entry', 'entry', 'search']:
        raise ValueError('Missing read executor')
    out = dict(selected=readers[0]['selected'])
    for slot, r in enumerate(readers):
        if (r['slot'] != slot or r['index'] != w['index'] or r['selected'] != out['selected']
                or r['selected'] not in (0, 1)):
            raise ValueError('Different visitor cohort')
        kinds = ('first', 'next', 'plain', 'linked')
        admission = ('joined', 'hot', 'cold', 'normal')
        counts(*(r[k] for k in kinds + admission))
        n = sum(r[k] for k in kinds)
        foreign = kinds[:2] if slot < 2 else kinds[2:]
        if n != sum(r[k] for k in admission) or any(r[k] for k in foreign):
            raise ValueError('Inconsistent visitor counts')
        prefix = r['role'] + '_'
        def add(key, value):
            out[prefix + key] = out.get(prefix + key, 0) + value
        for key in (kinds[2:] if slot < 2 else kinds[:2]) + admission:
            add(key, r[key])
        for key in ('entered', 'ready'):
            widths = r[key]
            counts(*widths)
            members = sum(i * k for i, k in enumerate(widths))
            if len(widths) != 17 or widths[0] or members > n:
                raise ValueError('Unreconciled visitor groups')
            if key == 'ready' and slot < 2:
                if members:
                    raise ValueError('Unexpected rank group on Detail listener')
                continue
            add(key, sum(widths))
            add(key + '_members', members)
            add(key + '_singles', widths[1])
        cpu, wait, _ = difference(r['cpu'], r['end'])
        add('cpu_ns', cpu)
        add('wait_ns', wait)
    return out


def statements(snapshot, relations):
    matches = [r for r in snapshot['queries']
               if r['toplevel'] and r['verb'] == 'WITH' and not r['procedures']
               and tuple(r['relations']) == relations]
    if len(matches) > 1:
        raise ValueError('Non-unique checkpoint statement')
    return {k: sum(r[k] for r in matches) for k in ('calls', 'rows', 'plans', 'planning', 'execution', 'hits', 'wal')}


def checkpoint(path, start, finish, births, selected, points):
    before, after = [read(path / f'tables-{tag}.json') for tag in ('before', 'drained')]
    f = fanout(before, after, births)
    if f['consumers'] != 7 or f['partial'] or before['statements']['info'] != after['statements']['info']:
        raise ValueError('Incomplete consumer advances or invalidated statement counters')
    out = dict(selected=int(selected), positions=f['positions'], advances=f['advances'])
    for key, tables in [
        ('ordinary', ('core.consumer_checkpoint', 'core.outbox', 'core.partition')),
        ('group', ('core.partition', 'search.freshness_home', 'core.consumer_checkpoint')),
    ]:
        prior, final = [statements(s['statements'], tables) for s in (before, after)]
        for k, v in final.items():
            delta = v - prior[k]
            if not math.isfinite(delta) or delta < 0:
                raise ValueError('Statement clock reset')
            out[key + '_' + k] = round(delta, 5)
    left, right = [min(range(len(points)), key=lambda i: abs(points[i][0] - target)) for target in (start, finish)]
    out.update(start_error=points[left][0] - start, end_error=points[right][0] - finish)
    if left >= right or max(abs(out[k]) for k in ('start_error', 'end_error')) > 2100:
        raise ValueError('Incomplete publisher clock')
    bill = Counter()
    for _, delta in points[left + 1:right + 1]:
        bill.update(delta)
    for k in 'offered unpaired sameShard groups members advanced busy stale ceiling tail errors'.split():
        out[k] = bill[k]
    counts(*(amount for k, amount in bill.items() if k != 'elapsed'))
    widths = range(2, 9)
    if (bill['groups'] != sum(bill[f'width{i}'] for i in widths) or
            bill['members'] != sum(i * bill[f'width{i}'] for i in widths) or
            bill['offered'] != bill['unpaired'] + bill['sameShard'] + bill['members'] or
            bill['members'] != sum(bill[k] for k in ('advanced', 'busy', 'stale', 'ceiling', 'tail')) or
            bill['groups'] != out['group_calls'] or bill['members'] != out['group_rows'] or
            bill['errors'] or not out['ordinary_calls'] or bool(bill['offered']) != bool(selected)):
        raise ValueError('Publisher evidence and database counts disagree')
    out['net_calls'] = bill['advanced'] - bill['groups']
    return out


def measure(name, root, mode):
    arms = sorted((*score(name, f.parent), f.parent) for f in root.glob('book-*/proof.json'))
    # Retain failed offers. The stage reducer still requires reconciled receipts,
    # complete drain, no wrong results and every listener to be idle at the end.
    stages = list(actual(name, root, diagnostic=True))
    points = []
    if mode == 'checkpoint':
        with (root / 'publisher.ndjson').open() as stream:
            for line in stream:
                row = json.loads(line)
                if 'terminal' in row:
                    points.append((row['time'], row['terminal']))
        if not points or any(a[0] >= b[0] for a, b in zip(points, points[1:])):
            raise ValueError('Invalid publisher chronology')
    for i, (start, arm, path) in enumerate(arms):
        w = read(path / 'writer-width.json')
        n = arm['births']
        if stages[i]['births'] != n or not n:
            raise ValueError('Different original cohort')
        samples = read(path / 'samples.json')
        finish = samples[-1]['time']
        low, _, _ = interval(samples, start, finish)
        _, elapsed, cpu = service(samples, start, finish)
        roles = tracked([s['backend'] for s in samples[low:]])
        out = dict(series=name, arm=i, seconds=arm['seconds'], births=n, timely=arm['durable_acks'],
                   both=arm['both_15'], missed=arm['missed'], through_ms=elapsed,
                   total_ms=round(cpu['total'] / 1000, 3), postgres_ms=round(cpu['postgres'] / 1000, 3))
        for role, bill in roles.items():
            for k in ('cpu', 'wait'):
                out[role + '_' + k + '_ms'] = round(bill[k] / 1e6, 5)
        if mode == 'checkpoint':
            out.update(checkpoint(path, start, finish, n, w['terminalArm'], points))
        elif mode == 'initial':
            out.update(initial(w))
        elif mode == 'visitors':
            out.update(visitors(w))
        else:
            raise ValueError('Expected initial, visitors or checkpoint')
        yield out


if __name__ == '__main__':
    writer = None
    for arg in sys.argv[2:]:
        label, path = arg.split('=', 1)
        for record in measure(label, Path(path), sys.argv[1]):
            if writer is None:
                writer = csv.DictWriter(sys.stdout, record.keys(), lineterminator='\n')
                writer.writeheader()
            writer.writerow(record)
