"""Reconcile active writers with the independent physical and issuer clocks.

Pass label=directory for each retained trial with run.log and data/. The
private process counters straddle whole offers including probes. A lost reply
can leave a real physical birth with no fresh return to the writer. Never use
that smaller count for publication coverage or infer the fate of one request.
"""
import csv
import json
import sys
from collections import Counter
from pathlib import Path

from command_service import permits
from window_service import read, score


def limits(proof, plan):
    # More funded writers move two Normal permits from entry. Charge the
    # larger connection ceiling even when the offer parks two of its clients.
    lanes = proof['admission']
    placement = tuple((lane['connections'], lane['permits']) for lane in lanes)
    allowed = {
        ((4, 9), (4, 9), (4, 24), (7, 6)): range(7),
        ((4, 8), (4, 8), (4, 24), (9, 8)): (6, 8),
    }
    if (proof['placement'] != 'subjects' or plan['slots'] not in allowed.get(placement, ())
            or [x['queue'] for x in lanes] != [112, 112, 96, 192]):
        raise ValueError('Unmatched writer or audience budget')
    return lanes[-1]['permits']


def bands(c, kind):
    return [c[f'ran.{kind}.{t}'] for t in (0, 50, 100, 200, 400, 750, 1000, 1500, 99999)]


def measure(label, root):
    source = root / 'data'
    controls = {}
    for line in (root / 'run.log').read_text().splitlines():
        if line.startswith('Capacity paid writers '):
            plan = json.loads(line.removeprefix('Capacity paid writers '))
            if controls.setdefault(plan['index'], plan) != plan:
                raise ValueError('Conflicting assignments')
    arms = sorted((*score(label, p.parent), p.parent) for p in source.glob('book-*/proof.json'))
    if not arms or set(controls) != set(range(len(arms))):
        raise ValueError('A scheduled offer is missing')
    bins = [row for f in sorted(source.glob('cost-*.ndjson')) for row in map(json.loads, f.read_text().splitlines())]
    if any('setup' in b for b in bins) or {b['role'] for b in bins} != {'entry', 'create', 'search', 'pub', 'rel'}:
        raise ValueError('Incomplete observation')
    last = 0
    for i, (start, arm, path) in enumerate(arms):
        plan = controls[i]
        funded = limits(read(path / 'proof.json'), plan)
        samples = read(path / 'samples.json')
        hi = samples[-1]['time']
        if not last < start < hi or not arm['stable'] or not arm['drained']:
            raise ValueError('Need separate, drained observations')
        c = Counter()
        for row in bins:
            if row['role'] == 'create' and last < row['time'] <= hi:
                c.update(row['counts'])
        last = hi
        n, conflicts, held = permits([c], c['fresh'])
        grants = [c[f'grantedBy{t}'] for t in (0, 50, 100, 250, 500, 1000, 1500, 1900, 2000, 9999)]
        if (n != c['grantedCount'] or sum(grants) != n or not 0 <= c['fresh'] <= arm['births']
                or sum(v for k, v in c.items() if k.startswith('width')) != n
                or sum(c[f'width{w}'] for w in range(1, funded + 1)) != n
                or plan['slots'] and c[f'width{plan["slots"]}'] != n):
            raise ValueError('Invalid placement or grant counters')
        ok = bands(c, 'fresh')
        other = bands(c, 'other')
        tracked = bool(sum(ok) + sum(other))
        if tracked and (sum(ok) != c['fresh'] or sum(other) != n - c['fresh']):
            raise ValueError('Incomplete entry age outcomes')
        yield dict(series=label, arm=i, funded=funded, width=plan['slots'] or 'adaptive', reserve=plan.get('reserve', ''),
                   gather=plan.get('collect', ''), seconds=arm['seconds'], grants=n, fresh=c['fresh'],
                   births=arm['births'], both_15=arm['both_15'], timely=arm['durable_acks'],
                   conflicts=conflicts, held_ms=held,
                   ms_per_timely=round(held / arm['durable_acks'], 3) if arm['durable_acks'] else '',
                   left_50=sum(grants[:2]), left_250=sum(grants[:4]), left_500=sum(grants[:5]),
                   started_50=sum(ok[:2] + other[:2]) if tracked else '',
                   fresh_50=sum(ok[:2]) if tracked else '',
                   started_200=sum(ok[:4] + other[:4]) if tracked else '',
                   fresh_200=sum(ok[:4]) if tracked else '',
                   interrupted=c['gone'], attached=c['attached'])


if __name__ == '__main__':
    writer = None
    for arg in sys.argv[1:]:
        label, root = arg.split('=', 1)
        for row in measure(label, Path(root)):
            if writer is None:
                writer = csv.DictWriter(sys.stdout, row, lineterminator='\n')
                writer.writeheader()
            writer.writerow(row)
