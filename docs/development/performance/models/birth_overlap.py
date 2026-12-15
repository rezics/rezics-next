"""Join two observations per original pair. Never treat an overlap as a proven SSI edge."""
import csv
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

ORDER = ('any', 'near', 'far', 'far', 'near', 'any')
LABEL = re.compile(r'[a-z_][a-z_0-9]*\.[a-z_][a-z_0-9]*:(page|relation)')


def read(lines):
    prefix = 'Birth overlap '
    rows = [json.loads(line[len(prefix):]) for line in lines if line.startswith(prefix)]
    if not rows or [r['round'] for r in rows] != list(range(len(rows))):
        raise ValueError('Expected every pair once and in order')
    varied = any(r.get('placement', 'any') != 'any' for r in rows)
    if varied and len(rows) % len(ORDER):
        raise ValueError('Partial placement reversal')
    for i, row in enumerate(rows):
        arm = row.get('placement', 'any')
        if varied and arm != ORDER[i % len(ORDER)]:
            raise ValueError('Unexpected placement')
        if 'placement' in row:
            gap = row['gap']
            if (type(gap) is not int or not 0 <= gap < 4096 or (gap > 0) != row['distinct'] or
                    (arm == 'near' and not 0 < gap <= 16) or (arm == 'far' and gap < 1536)):
                raise ValueError('Route control violated')
        if (type(row['retries']) is not int or row['retries'] < 0 or
                type(row['distinct']) is not bool or row['arrived'] not in (0, 1, 2)):
            raise ValueError('Invalid original pair')
        if row['arrived'] != 2:
            if 'changes' in row:
                raise ValueError('Predicate capture without two backends')
            continue
        if row['changes'] not in (0, 1, 2):
            raise ValueError('Unexpected WAL scope')
        for key in ('first', 'second', 'shared'):
            names = row[key]
            if len(set(names)) != len(names) or not all(LABEL.fullmatch(x) for x in names):
                raise ValueError('Invalid relation evidence')
    return rows


def reduce_pairs(series, background, rows, relations=False):
    groups = defaultdict(list)
    for r in rows:
        groups[r.get('placement', 'any'), r['distinct']].append(r)
    for (placement, distinct), pairs in sorted(groups.items()):
        observed = [p for p in pairs if p.get('changes') == 2]
        keys = sorted({key for p in observed for name in ('first', 'second') for key in p[name]})
        for retried in (False, True):
            branch = [p for p in pairs if bool(p['retries']) == retried]
            subset = [p for p in branch if p.get('changes') == 2]
            common = dict(series=series, background=background, placement=placement, distinct=int(distinct),
                          retried=int(retried), pairs=len(branch), retries=sum(p['retries'] for p in branch),
                          observed=len(subset))
            if not relations:
                yield dict(**common, both=sum(bool(p['first'] and p['second']) for p in subset),
                           one=sum(bool(p['first']) != bool(p['second']) for p in subset),
                           neither=sum(not p['first'] and not p['second'] for p in subset),
                           shared_reads=sum(bool(p['shared']) for p in subset))
                continue
            for k in keys:
                # A name can occur in both directions on different pages.
                yield dict(**common, relation=k,
                           shared_reads=sum(k in p['shared'] for p in subset),
                           either=sum(k in p['first'] or k in p['second'] for p in subset),
                           both=sum(k in p['first'] and k in p['second'] for p in subset),
                           sole=sum(set(p['first'] + p['second']) == {k} for p in subset))


def main(inputs):
    by_relation = inputs[0] == '--relations'
    writer = None
    for pair in inputs[int(by_relation):]:
        label, filename = pair.split('=', 1)
        log = Path(filename).read_text().splitlines()
        sizes = [int(line.split()[2]) for line in log if line.startswith('Creation background ')]
        if len(sizes) != 1 or not any(line.startswith('test/performance/creation-model.test.ts: PASS') for line in log):
            raise ValueError('Require one completed native trial with a signed population')
        for row in reduce_pairs(label, sizes[0], read(log), by_relation):
            if not writer:
                writer = csv.DictWriter(sys.stdout, fieldnames=row, lineterminator='\n')
                writer.writeheader()
            writer.writerow(row)
    if not writer:
        raise ValueError('Missing captures')


if __name__ == '__main__':
    main(sys.argv[1:])
