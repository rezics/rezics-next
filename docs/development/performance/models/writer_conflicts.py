"""Reconcile the private C1 PG19 evidence after all arms return. Emit only aggregate labels."""
import argparse
from collections import Counter, defaultdict
import csv
import json
import math
from pathlib import Path
import re

from single_a_demand import read_file
from writer_variants import LAYOUT, digest, reduce_matrix, require as must


GROUP = 'victim phase reason routine statement reported_relation tuple_context inner_statement frame trigger peer'.split()
REASONS = {'named-read', 'write', 'doomed-out', 'doomed-in', 'commit', 'prepared', 'old', 'non-predicate'}
PEERS = {'certified-create', 'worker-and-checkpoint', 'worker-sampled', 'http-only', 'subject-checkpoint',
         'discovery-checkpoint', 'both-checkpoints', 'unmatched', 'ambiguous', 'unnamed'}
ROUTINES = {
    'CheckForSerializableConflictOutNeeded', 'CheckForSerializableConflictOut', 'OnConflict_CheckForSerializationFailure',
    'CheckForSerializableConflictIn', 'PreCommit_CheckForSerializationFailure', 'ExecCheckTupleVisible',
    'ExecOnConflictLockRow', 'ExecLockRows', 'ExecUpdate', 'ExecDelete', 'ExecMergeMatched', 'heapam_tuple_lock',
    'table_tuple_lock', 'other',
}
OPS = {'BEGIN', 'SELECT', 'WITH', 'UPDATE', 'INSERT', 'DELETE', 'COMMIT', 'ROLLBACK', 'SET', 'CALL', 'MERGE',
       'PERFORM', 'TRUNCATE', 'OTHER'}


def near(a, b):
    return math.isclose(a, b, rel_tol=1e-7, abs_tol=.001)


def source(run):
    setup, matrix = reduce_matrix(run)
    must(setup['arms'] == LAYOUT, 'wrong experiment')
    must(setup['manifest'] == '7095cb9d63e39055d1de6a666a334717075aed26e6cd6ca964ffe9592b003dce',
         'wrong observation source')
    must(all(r['point_pk'] == r['change_pk'] == 1 and r['pk_bytes'] % r['block'] == 0 for r in matrix),
         'unconfirmed probe plan or index size')
    sizes = [r['pk_bytes'] // r['block'] for r in matrix]
    must(min(sizes[1:3]) > max(sizes[0], sizes[-1]), 'no layout contrast')
    paths = read_file(run, 'inputs')['writerA']['paths']
    must(paths['services/kernel/test/search/final-book-mixed.test.ts'] == setup['fixture'] and
         paths['services/kernel/src/performance-probe.ts'] == setup['probe'] == digest(run / 'probe.ts') and
         paths['services/kernel/test/search/support/outcome-worker.ts'] == setup['worker'], 'wrong tap')
    vocabulary = re.findall(r'^  const names: Record<string, string> = (\{[^\n]+\});$', (run / 'probe.ts').read_text(), re.M)
    must(len(vocabulary) == 1, 'missing pinned symbol set')
    return matrix, {name for group in json.loads(vocabulary[0]).values() for name in group.split()}


def reconcile(arm, work, symbols):
    data = read_file(arm, 'writer-conflicts')
    must(data.get('ok') is True and 190000 <= data['version'] < 200000, arm.name + ' unsupported or incomplete tap')
    must(data['counts']['births'] == work['durable'] and data['counts']['sealed'] <= work['durable'], 'birth count')
    must(data['creates'] == work['http'] and data['createErrors'] == work['serial'] and
         abs(data['normalMs'] - work['held_s'] * 1000) <= .51, 'wrong listener scope')
    start = read_file(arm, 'report')['windowStartMs']
    activity = read_file(arm, 'activity')
    must(all('tap_xids' not in row for sample in activity for row in sample['rows']), 'activity contains join fields')
    traces = read_file(arm, 'request-work')['requests']
    expected, actual, linked, recorded = Counter(), Counter(), Counter(), Counter()
    expected_ms, actual_ms = Counter(), Counter()
    for row in traces:
        offset = row['at'] - start
        phase = 'outside' if offset < 0 or offset >= 20000 else 'opening' if offset < 6000 else 'later'
        victim = row['route'] if row['route'] in ('create', 'search') else 'other-http'
        previous = 0
        for event in row.get('errors', []):
            if event[1] != '40001':
                continue
            _, _, elapsed, cause, routine = event
            signature = (victim, phase, routine if routine in ROUTINES else 'other', cause == 'during read')
            expected[signature] += 1
            if victim == 'create' and phase != 'outside':
                expected_ms[signature] += sum(max(0, min(elapsed, g + h) - max(previous, g))
                                              for lane, _, _, g, h in row['permits'] if lane == 'normal')
            previous = elapsed
    groups = []
    must(len(data['groups']) <= 8192, 'group overflow')
    for group in data['groups']:
        must(len(group) == len(GROUP) + 3, 'malformed axis')
        r = dict(zip(GROUP, group[:-3], strict=True))
        n, truncated, ms = group[-3:]
        actor, phase = r['victim'], r['phase']
        must(actor in {'worker', 'http-unbound', 'create', 'search', 'other-http'} and
             phase in {'opening', 'later', 'outside'} and r['routine'] in ROUTINES and
             r['reason'] in REASONS and r['peer'] in PEERS and (r['peer'] == 'unnamed') == (r['reason'] != 'named-read'),
             'unknown classification')
        must(isinstance(n, int) and 0 < n <= 4096 and isinstance(truncated, int) and 0 <= truncated <= n and
             math.isfinite(ms) and ms >= 0, 'invalid count or duration')
        for key in ('reported_relation', 'tuple_context', 'frame', 'trigger'):
            must(r[key] == '-' or r[key] in symbols, 'unknown server symbol')
        for key in ('statement', 'inner_statement'):
            op, *refs = r[key].split('/')
            must((op in OPS or key == 'inner_statement' and op == '-') and len(refs) <= 2 and
                 all(symbol in symbols for symbol in refs), 'unknown statement')
        role = 'worker' if actor == 'worker' else 'http'
        recorded[role] += n
        recorded[role + '_clipped'] += truncated
        if actor not in ('worker', 'http-unbound'):
            linked[role] += n
            signature = (actor, phase, r['routine'], r['reason'] == 'named-read')
            actual[signature] += n
            actual_ms[signature] += ms
        if actor != 'create' or phase == 'outside':
            must(ms == 0, 'charged outside Create')
        groups.append(dict(arm=arm.name, **r, reports=n, clipped=truncated, segment_ms=ms))
    must(expected == actual and all(near(expected_ms[k], actual_ms[k]) for k in expected),
         'native reports do not reconcile to every listener callback')
    for role in ['http', 'worker']:
        totals = data['roles'][role]
        # Connection readiness alone does not demonstrate a working transactional tap.
        must(totals['ready'] >= totals['begin'] >= totals['serialBegin'] >= 0 and totals['begin'] > 0 and
             (role != 'http' or totals['serialBegin'] > 0), 'missing transaction transitions')
        must(recorded[role] == totals['received'] <= 4096 and linked[role] == totals['linked'] and
             recorded[role + '_clipped'] == totals['clipped'] and totals['ready'] > 0, 'incomplete wire ledger')
        for label in ('ready', 'begin', 'serialBegin', 'received', 'linked', 'clipped', 'classifierMs', 'maxClassifierMs'):
            value = totals[label]
            must(math.isfinite(value) and value >= 0, 'invalid role total')
            work[role + '_' + label] = value
    for label in ('births', 'sealed', 'checkpoints', 'sampledHttp', 'sampledWorker'):
        count = data['counts'][label]
        must(isinstance(count, int) and count >= 0, 'invalid witness total')
        work[label] = count
    included = [r for r in groups if r['victim'] == 'create' and r['phase'] != 'outside']
    work['normal_ms'] = data['normalMs']
    work['segments_ms'] = sum(r['segment_ms'] for r in included)
    work['nonsegment_ms'] = work['normal_ms'] - work['segments_ms']
    must(work['nonsegment_ms'] >= -.001, 'segment double charge')
    for name in sorted(PEERS):
        work[name] = sum(r['reports'] for r in included if r['peer'] == name)
    must(sum(work[k] for k in PEERS) == work['serial'] and work['serial'] - work['unnamed'] == work['during_read'],
         'wrong pivot count')
    return groups


def screen(rows, groups):
    measures = defaultdict(lambda: [0, 0.0])
    treatments = [name for name in rows if not name.endswith('r')]
    for r in groups:
        if r['phase'] == 'outside' or r['victim'] != 'create':
            continue
        peer = r['peer']
        if peer in ('worker-and-checkpoint', 'worker-sampled'):
            peer = 'worker-observed'
        axes = [('reason', r['reason']), ('statement', r['statement']), ('peer', peer)]
        if r['trigger'] != '-':
            axes += [('trigger', r['trigger']), ('peer-trigger', peer + '/' + r['trigger'])]
        if r['inner_statement'] != '-':
            axes += [('inner', r['inner_statement'])]
        if peer != 'unnamed':
            axes += [('peer-statement', peer + '/' + r['statement'])]
        for axis in axes:
            value = measures[(r['arm'], *axis)]
            value[0] += r['reports']
            value[1] += r['segment_ms']
    for treatment in treatments:
        left, right = treatment, treatment + 'r'
        categories = {(dim, label) for name, dim, label in measures if name in (left, right)}
        for dim, label in sorted(categories):
            n, a = measures[(left, dim, label)]
            m, b = measures[(right, dim, label)]
            gross = min(a / rows[left]['normal_ms'], b / rows[right]['normal_ms'])
            yield dict(pair=treatment, axis=dim, label=label, first_n=n, second_n=m, first_ms=round(a, 3),
                       second_ms=round(b, 3), smaller_gross_pct=round(100 * gross, 3),
                       smaller_if_half_pct=round(50 * gross, 3),
                       minimum_capture_pct_for_twenty=round(20 / gross, 3) if gross else '',
                       gross_covers_twenty=int(gross >= .2))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('run', type=Path)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    matrix, symbols = source(args.run)
    groups = []
    rows = {}
    for work in matrix:
        name = work['arm']
        rows[name] = work
        groups.extend(reconcile(args.run / 'artifacts' / name, work, symbols))
    exposed = sorted(screen(rows, groups), key=lambda r: (r['pair'], -r['smaller_gross_pct'], r['axis'], r['label']))
    # Count detections by victim. Worker observations extend beyond the listener offer.
    counts = Counter()
    for r in groups:
        counts[r['arm'], r['victim'], r['phase'], r['reason'], r['trigger']] += r['reports']
    by_trigger = [dict(arm=a, victim=v, phase=p, reason=c, trigger=t, reports=n)
                  for (a, v, p, c, t), n in sorted(counts.items())]
    fields = ['arm', 'density', 'serial', 'timely_durable', 'durable', 'pk_bytes', 'block']
    fields += list(matrix[0])[list(matrix[0]).index('http_ready'):]
    conflicts = [{k: round(r[k], 3) if isinstance(r[k], float) else r[k] for k in fields} for r in matrix]
    args.out.mkdir(parents=True, exist_ok=True)
    for name, data in [('conflicts', conflicts), ('victims', by_trigger), ('exposure', exposed)]:
        with (args.out / f'layout_{name}.csv').open('w', newline='') as f:
            out = csv.DictWriter(f, fieldnames=list(data[0]), lineterminator='\n')
            out.writeheader()
            out.writerows(data)


if __name__ == '__main__':
    main()
