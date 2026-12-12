"""Reduce one C2 native ledger. Print aggregates only, refuse incomplete or reordered offers."""
import csv
import json
from pathlib import Path
import sys

from retirement_projection import paid_turns


SEQUENCE = ['row', 'statement', 'statement', 'row']
RANGE = ['ordered', 'range', 'range', 'ordered']
SHAPES = [('clean', 2500, -1), ('mixed', 300, 149), ('small', 800, -1), ('long', 6400, -1)]
WORK = ('sql', 'sqlFailures', 'sqlMs', 'checkouts', 'checkoutMs', 'gets', 'missing', 'deletes', 'acknowledged',
        'engineMs', 'deleteMs', 'getMs', 'locks', 'heldMs', 'pages', 'selected', 'mixed', 'empty', 'removed', 'single',
        'access', 'pageSqlMs', 'singleSqlMs', 'finalUpdates', 'finalCommits')
DIFF = ('elapsed', 'workerMs', 'idle', 'turns', 'probes', 'sql', 'checkouts', 'gets', 'heldMs', 'longestHoldMs',
        'pageSqlMs', 'singleSqlMs', 'deleteMs', 'walBytes', 'workerAndAuditMs')


def need(ok):
    if not ok:
        raise ValueError('Incomplete, out-of-order or nonconserving C2 ledger. Retain all original records.')


def reduce_trial(r):
    turns = r['turns']
    n = r['rows']
    mixed = int(r['shape'] == 'mixed')
    start, finish = r['before'], r['after']
    need(not r['failure'] and r['closed'] and start['old'] == n and finish['old'] == 0 and r['removed'] == n)
    need(start['state'] == 'retiring' and finish['state'] == 'retired' and start['present'] and not finish['present'])
    need(start['population'] == start['checkpoints'] == 1 and finish['population'] == finish['checkpoints'] == 0)
    need(all(x['durable'] and x['registered'] and x['expected'] and x['siblingPresent']
             and x['live'] == x['matching'] == x['sibling'] == n for x in (start, finish)))
    need(start['floor'] == 0 and start['revisions'] == n and finish['floor'] == 2*n and finish['revisions'] == 2*n+1)
    remaining = n
    for i, t in enumerate(turns):
        remaining -= t['removed']
        last = i == len(turns)-1
        need(t['remaining'] == remaining >= 0 and t['sqlFailures'] == t['engineFailures'] == t['puts'] == 0)
        need(t['pages'] == t['locks'] == t['unlocks'] == t['missing'] and t['gets'] == t['pages'] + (i == 0))
        need(t['deletes'] == t['acknowledged'] == t['found'] == (i == 0))
        need(t['largest'] <= 100 and 1 <= t['pages'] <= 24)
        need(t['finalUpdates'] == t['finalCommits'] == int(last))
        if last:
            need(t['pages'] == t['empty'] == 1 and t['removed'] == 0)
        else:
            need(t['removed'] > 0)
    out = dict(shape=r['shape'], slot=r['slot'], arm=r['arm'], rows=n, elapsed=r['elapsed'], idle=r['idle'],
               workerMs=sum(t['ms'] for t in turns), turns=len(turns), remaining=remaining, walBytes=r['walBytes'])
    out.update({k: sum(t[k] for t in turns) for k in WORK})
    out.update(longestHoldMs=max(t['longestHoldMs'] for t in turns), firstMs=turns[0]['ms'], finalMs=turns[-1]['ms'],
               maxPages=max(t['pages'] for t in turns), maxRemoved=max(t['removed'] for t in turns),
               probes=out['pages'] - n//100 - 1, multiTurns=sum(t['removed'] > 100 for t in turns))
    need(remaining == 0 and out['removed'] == n and out['access'] == mixed)
    need(out['single'] == (mixed*100) and out['finalCommits'] == 1)
    need(0 <= out['probes'] <= (mixed+1))
    need(out['probes'] == out['mixed'] - mixed + out['empty'] - 1)
    # Count actual calls even if the common owner adds more work. Keep unexplained excess visible.
    out['sqlResidual'] = out['sql'] - (len(turns) + 5*out['pages'] + out['single'] + mixed + 5)
    out['checkoutResidual'] = out['checkouts'] - (len(turns) + out['pages'] + out['single'] + mixed + 1)
    out['timingResidualMs'] = out['elapsed'] - out['workerMs'] - out['idle']
    out['workerPer100Ms'] = out['workerMs'] / (n//100)
    # Only complete turns between the first physical DELETE and final metadata transaction.
    middle = turns[1:-1]
    units = sum(t['removed'] for t in middle)//100
    out['middlePages'] = units
    out['middlePer100Ms'] = sum(t['ms'] for t in middle)/units if units else ''
    for label, phases in [('audit', ('beforeAudit', 'afterAudit')), ('fixture', ('setup', 'teardown'))]:
        for key in ('ms', 'sql', 'checkouts', 'gets', 'puts', 'deletes'):
            out[label + key.capitalize()] = sum(r[phase][key] for phase in phases)
    out['workerAndAuditMs'] = out['elapsed'] + out['auditMs']
    out['totalMs'] = out['workerAndAuditMs'] + out['fixtureMs']
    out['totalSql'] = out['sql'] + out['auditSql'] + out['fixtureSql']
    out['totalEngine'] = sum(r[p][k] for p in ('setup', 'beforeAudit', 'afterAudit', 'teardown')
                             for k in ('gets', 'puts', 'deletes')) + out['gets'] + out['deletes']
    return out


def read(path, sequence=SEQUENCE):
    data = [json.loads(line) for line in path.read_text().splitlines()]
    need(len(data) == 2 + len(SHAPES)*len(sequence)*2)
    plan = data[0]
    need(plan['tag'] == 'plan' and plan['version'] == 1 and plan['sequence'] == sequence and plan['waitMs'] == 100)
    need(plan['control'] == 'cdb3143d4867f' and plan['candidate'] == sequence[1])
    need([(s['name'], s['rows'], s['account']) for s in plan['shapes']] == SHAPES)
    need(plan['service'] == 'native-pg-opensearch' and data[-1] == {'tag': 'complete', 'complete': True})
    cases, pairs = [], []
    for shape, rows, _ in SHAPES:
        by_slot = {}
        for slot, arm in enumerate(sequence):
            j = 1 + 2*len(cases)
            begin, trial = data[j:j+2]
            for entry, tag in [(begin, 'start'), (trial, 'trial')]:
                need((entry['tag'], entry['shape'], entry['rows'], entry['slot'], entry['arm']) ==
                     (tag, shape, rows, slot, arm))
            by_slot[slot] = reduce_trial(trial)
            cases.append(by_slot[slot])
        for order, left, right in [('forward',0,1), ('reverse',3,2)]:
            a, z = by_slot[left], by_slot[right]
            pairs.append(dict(shape=shape, order=order, base=a['arm'], treatment=z['arm'],
                              **{k:z[k]-a[k] for k in DIFF}))
    return cases, pairs


def write(path, rows):
    with path.open('x', newline='') as out:
        w = csv.DictWriter(out, fieldnames=list(rows[0]), lineterminator='\n')
        w.writeheader()
        for row in rows:
            w.writerow({k: round(v, 6) if isinstance(v, float) else v for k, v in row.items()})


if __name__ == '__main__':
    if len(sys.argv) != 3:
        raise SystemExit('removal_receipt.py PATH_TO_RETIREMENT_JSONL NEW_OUTPUT_DIRECTORY')
    cases, pairs = read(Path(sys.argv[1]))
    folder = Path(sys.argv[2])
    folder.mkdir(parents=True)
    write(folder/'removal_turns.csv', list(paid_turns(Path(sys.argv[1]))))
    write(folder/'removal_trials.csv', cases)
    write(folder/'removal_pairs.csv', pairs)
