"""Aggregate completed paired M1 and F2 ledgers without exporting keys, bodies or viewer details."""
from __future__ import annotations

import argparse
import csv
import json
import math
import sys
from collections import Counter
from pathlib import Path

from journey_stages import distribution


ORDER = (('reference', 'forward'), ('candidate', 'forward'), ('candidate', 'reverse'), ('reference', 'reverse'))


def load(path):
    rows = [json.loads(line) for line in path.read_text().splitlines()]
    counts = Counter(r['event'] for r in rows)
    if counts['begin'] != 1 or counts['passed'] != 1 or counts['malformedAggregate'] or counts['drainFailed']:
        raise ValueError('An incomplete run needs its own denominator table')
    return rows


def prices(rows):
    released = [r for r in rows if r['dispatchedMs'] is not None]
    done = [r for r in released if r['completedMs'] is not None]
    correct = [r for r in done if not r['failed']]
    costs = sorted(r['completedMs'] - r['dueMs'] for r in correct)
    late = sum(r['completedMs'] - r['dueMs'] > r['budgetMs'] for r in correct)
    calls = [h for r in rows for h in r.get('http') or []]
    return dict(offered=len(rows), unissued=len(rows)-len(released), unfinished=len(released)-len(done),
                failed=len(done)-len(correct), late=late, timely=len(correct)-late,
                **{f'p{p}': round(costs[rank-1], 3) if 0 < rank <= len(costs) else None
                   for p in (50, 95, 99) for rank in [math.ceil(len(rows)*p/100)]},
                http=len(calls), sql=sum(h['sql'] for h in calls),
                command_sql=sum(h['sql'] for h in calls if h['method'] != 'GET'),
                **distribution('call_ms', [h['kernelMs'] for h in calls if h['kernelMs'] is not None]))


def mounted(directory, table):
    profiles = {}
    for i, (arm, direction) in enumerate(ORDER, 1):
        rows = load(directory / f'm1-{i}-{arm}-{direction}.jsonl')
        announced = rows[0]
        plans = [r for r in rows if r['event'] == 'plan']
        phases = [r for r in rows if r['event'] == 'phase']
        workers = [r for r in rows if r['event'] == 'aggregate']
        tests = [r for r in rows if r['event'] == 'convergence']
        if (announced['arm'], announced['direction'], announced['offered']) != (arm, direction, 294):
            raise ValueError('Different arm or offer')
        if len(phases) != 10 or len({p['name'] for p in phases}) != 10 or len(tests) != 7:
            raise ValueError('Incomplete phase or convergence records')
        schedule = {p['name']: sorted(p['plan']) for p in plans}
        if schedule != profiles.setdefault('schedule', schedule):
            raise ValueError('Changed phase plan')
        burst = 0
        for plan, phase in zip(plans, phases, strict=True):
            attempts = phase['attempts']
            if plan['name'] != phase['name'] or schedule[phase['name']] != sorted(
                [a['name'], a['dueMs'], a['budgetMs']] for a in attempts
            ):
                raise ValueError('Changed timed arrivals')
            cost = prices(attempts)
            if table == 'bursts' and phase['name'].endswith(' release'):
                burst += 1
                if burst > 2 or len(attempts) != 51:
                    raise ValueError('Different burst schedule')
                for tick in range(0, 3000, 250):
                    cohort = [a for a in attempts if a['budgetMs'] == 250 and a['dueMs'] == tick]
                    if len(cohort) != 4:
                        raise ValueError('Expected all four ordinary actions at each tick')
                    yield dict(arm=arm, direction=direction, phase=phase['name'], burst=burst, offset=tick-750,
                               **prices(cohort), votes_late=sum(
                                   a['name'] == 'vote' and a['completedMs'] is not None
                                   and a['completedMs']-tick > 250 for a in cohort))
            if table == 'phases':
                cpu = phase['processCpuUs']
                yield dict(arm=arm, direction=direction, phase=phase['name'], **cost,
                           residual=phase['statementsDuringVisits']-cost['sql'],
                           cpu_ms=round((cpu['user']+cpu['system'])/1000, 3),
                           elapsed_ms=round(phase['elapsedMs'], 3), drain_ms=round(phase['drainMs'], 3),
                           pending_before=phase['maintenancePending'][0], pending_after=phase['maintenancePending'][1],
                           partition_steps=phase['partitionAdvance'], workflow_delta=phase['workflowRowsDelta'],
                           **{k+edge: round(phase['lag'][k+edge], 3) if k+edge in phase['lag'] else None
                              for k in ('publication', 'reply', 'correction') for edge in ('Ack', 'Readback')})
        originals = [a for p in phases for a in p['attempts']]
        if len(originals) != 294 or sum(a['name'] == 'vote' for a in originals) != 84:
            raise ValueError('Changed offers')
        profiles.setdefault(arm, []).extend(originals)
        if table == 'votes':
            steps = [s for p in phases for s in p['voteSteps']]
            reads = [h for a in originals if a['name'] == 'vote' for h in a['http'] if h['method'] == 'GET']
            yield dict(arm=arm, direction=direction, **prices([a for a in originals if a['name'] == 'vote']),
                       steps=len(steps), read_sql=sum(h['sql'] for h in reads),
                       **{key: value for k in ('queuedMs', 'ackMs', 'readbackMs')
                          for key, value in distribution(k, [s[k] for s in steps]).items()},
                       transactions=len(workers), committed=sum(w['committed'] for w in workers),
                       wrong_arm=sum(w['arm'] != arm for w in workers), kinds=sum(w['kinds'] for w in workers),
                       aggregate_sql=sum(w['sql'] for w in workers),
                       aggregate_ms=round(sum(w['ms'] for w in workers), 3),
                       **distribution('aggregate', [w['ms'] for w in workers]),
                       compared=sum(t['checks'] for t in tests), current=sum(t['current'] for t in tests),
                       unknown=sum(t['unknown'] for t in tests), rejections=sum(t['rejected'] for t in tests),
                       verify_sql=sum(t['statements'] for t in tests))
    if table == 'actions':
        for arm in ('reference', 'candidate'):
            rows = profiles[arm]
            for key in ['all', *sorted(set(r['name'] for r in rows))]:
                yield dict(arm=arm, action=key, **prices([r for r in rows if key == 'all' or r['name'] == key]))


def pages(directory):
    rows = load(directory / 'm1-05-f2.jsonl')
    traces = [r for r in rows if r['event'] == 'sql']
    times = [r for r in rows if r['event'] == 'timing']
    if len(traces) != 10 or len(times) != 72 or any(not r['correct'] for r in traces + times):
        raise ValueError('Incomplete F2 evidence')
    for r in traces:
        a, s = r['arm'], r['shape']
        hits = [t for t in times if (t['arm'], t['shape']) == (a, s)]
        n = 12 if s in ('member', 'guest', 'return') else 0
        if len(hits) != n or {t['round'] for t in hits} != set(range(n)):
            raise ValueError('Missing or repeated page')
        yield dict(arm=a, shape=s, traced_calls=r['statements'], buyers=r['buyerReads'],
                   openings=r['openingReads'], bodies=r['exactBodyReads'], timed=n,
                   correct=sum(t['correct'] for t in hits), over250=sum(t['elapsedMs'] > 250 for t in hits),
                   **{key: value for k in ('elapsedMs', 'cpuMs', 'bytes')
                      for key, value in distribution(k, [t[k] for t in hits]).items()})


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    parser.add_argument('table', choices=('actions', 'phases', 'votes', 'pages', 'bursts'))
    args = parser.parse_args()
    result = list(pages(args.directory) if args.table == 'pages' else mounted(args.directory, args.table))
    output = csv.DictWriter(sys.stdout, fieldnames=list(result[0]), lineterminator='\n')
    output.writeheader()
    output.writerows(result)
