"""Categorical observations from native listeners. Group by request start, not completion."""
import csv
import math
import sys
from collections import defaultdict
from pathlib import Path

from listener_overlap import visits, reused, SEARCH
from window_service import read, score


def tails(rows):
    groups = defaultdict(list)
    for v in rows:
        if v.kind not in SEARCH:
            continue
        path = 'reused' if reused(v) else ('other-paid' if v.data else 'other-unpaid')
        groups[v.kind, v.status, path].append(v)
    for (kind, status, path), items in sorted(groups.items()):
        elapsed = sorted(v.elapsed for v in items)
        def pct(p):
            return elapsed[math.ceil(p * len(elapsed) / 100) - 1]
        yield dict(role=kind, status=status, path=path, visits=len(items), p50=pct(50), p95=pct(95), p99=pct(99),
                   over250=sum(t > 250 for t in elapsed), over500=sum(t > 500 for t in elapsed),
                   over1000=sum(t > 1000 for t in elapsed), normal_ms=round(sum(v.normal for v in items), 3),
                   data_ms=round(sum(v.data for v in items), 3))


def placements(records):
    groups = defaultdict(list)
    for visit, decision, errors in records:
        if visit.kind != 'birth':
            if decision is not None:
                raise ValueError('Non-writer placement')
            continue
        if type(errors) is not int or errors < 0:
            raise ValueError('Bad conflict count')
        if not decision:
            if visit.status == 201:
                raise ValueError('Successful write missing admission evidence')
            key = 'unobserved', 0, -1, -1
        else:
            if (not all(type(decision[k]) is bool for k in ('queued', 'nearHead', 'near')) or
                    not all(type(decision[k]) is int for k in ('width', 'skipped', 'passed')) or
                    not 1 <= decision['width'] <= 128 or not 0 <= decision['passed'] <= 2 or
                    not 0 <= decision['skipped'] < 4 or
                    (decision['skipped'] and not decision['nearHead']) or
                    (not decision['queued'] and (decision['passed'] or decision['skipped']))):
                raise ValueError('Invalid placement')
            key = ('queue' if decision['queued'] else 'direct', decision['width'],
                   int(decision['nearHead']), int(decision['near']))
        groups[key].append((visit, decision or {}, errors))
    for (mode, width, head, near), items in sorted(groups.items()):
        clean = [v for v, _, m in items if v.status == 201 and m == 0]
        retried = [v for v, _, m in items if v.status == 201 and m]
        yield dict(mode=mode, width=width, head_near=head, near=near, visits=len(items),
                   skipped=sum(bool(d.get('skipped')) for _, d, _ in items),
                   passed_twice=sum(d.get('passed') == 2 for _, d, _ in items),
                   committed=len(clean) + len(retried), retried=len(retried),
                   conflicts=sum(m for _, _, m in items),
                   clean_ms=round(sum(v.data for v in clean), 3),
                   retried_ms=round(sum(v.data for v in retried), 3),
                   total_ms=round(sum(v.data for v, _, _ in items), 3))


def aggregate(label, root, mode):
    trace = read(root / 'visits.json')
    rows = visits(trace, len(trace['listeners']))
    if mode == 'placement':
        i = trace['fields'].index('placement')
        j = trace['fields'].index('retries')
        records = [(v, r[i], r[j]) for v, r in zip(rows, trace['rows'], strict=True)]
    arms = sorted(score(label, p.parent) for p in root.glob('book-*/proof.json'))
    for n, (start, arm) in enumerate(arms):
        if arm['listeners'] != len(trace['listeners']):
            raise ValueError('Listener mismatch')
        end = start + arm['seconds'] * 1000
        raw = (tails(v for v in rows if start <= v.at < end) if mode == 'tails'
               else placements(r for r in records if start <= r[0].at < end))
        for row in raw:
            yield dict(series=label, arm=n, rate=arm['rate'], seconds=arm['seconds'], **row)


if __name__ == '__main__':
    mode = sys.argv[1]
    if mode not in ('tails', 'placement'):
        raise ValueError('Expected tails or placement')
    writer = None
    for pair in sys.argv[2:]:
        label, root = pair.split('=', 1)
        for row in aggregate(label, Path(root), mode):
            if not writer:
                writer = csv.DictWriter(sys.stdout, fieldnames=row, lineterminator='\n')
                writer.writeheader()
            writer.writerow(row)
    if not writer:
        raise ValueError('Missing observation')
