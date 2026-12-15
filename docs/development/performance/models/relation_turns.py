"""Reconcile five-second relation dispatch and backlog windows on the same clock."""
import csv
import sys
from pathlib import Path

from parallel_service import occupied
from publication_work import snapshots
from scheduled_service import heads
from split_workers import allocation
from window_service import read, score

RECEIVERS = {'links': 'semantic_links', 'page': 'semantic_subject_page_publication'}


def nearest(points, t):
    i = min(range(len(points)), key=lambda j: abs(points[j]['time'] - t))
    if abs(points[i]['time'] - t) > 1500:
        raise ValueError('Uncovered boundary')
    return i


def turns(points, lo, hi, width):
    a, b = nearest(points, lo), nearest(points, hi)
    rows = list(occupied(points, lo, hi))
    span = points[b]['time'] - points[a]['time']
    if width < 1 or any(row['span_ms'] != span for row in rows):
        raise ValueError('Missing local interval')
    by_name = {r['owner']: r for r in rows}
    result = dict(worker_start_offset=points[a]['time'] - lo, worker_ms=span)
    busy = 0
    for short, receiver in RECEIVERS.items():
        row = by_name.get(receiver, {})
        for state, key in [('active', 'scalar'), ('page', 'batch')]:
            labels = [sample['grants'].get(receiver + '/' + state) for sample in points[a+1:b+1]]
            entered = [entry['entered'] for entry in labels if entry]
            if any(type(n) is not int or n < 0 for n in entered):
                raise ValueError('Invalid grant entries')
            result[f'{short}_{key}'] = sum(entered)
            result[f'{short}_{key}_busy'] = row.get(state, 0)
            busy += row.get(state, 0)
    # Subject may own a share of this thread. Charge it against the ceiling,
    # but retain only Link and Page occupancy in the two-receiver series.
    shared = sum(r['active'] + r['page'] for r in rows)
    if not 0 <= busy <= shared + 0.0001 or shared > width + 0.03:
        raise ValueError('Observed work exceeds the relation budget')
    result['busy'] = round(busy, 5)
    return result


def reduce(name, source):
    worker = snapshots(source / 'relation.ndjson')
    arms = sorted((*score(name, f.parent), f.parent) for f in source.glob('book-*/proof.json'))
    if not arms:
        raise ValueError('No complete offers')
    for i, (start, arm, path) in enumerate(arms):
        if arm['seconds'] % 5 or not arm['stable'] or not arm['drained']:
            raise ValueError('Expected a settled relation run')
        sample = read(path / 'samples.json')
        trial = read(path / 'release.json')
        width, _ = allocation(arm, trial['mode'])
        if trial['index'] != i:
            raise ValueError('Different order')
        for offset in range(0, arm['seconds'], 5):
            lo = start + offset * 1000
            hi = lo + 5000
            a, b = [sample[nearest(sample, t)] for t in [lo, hi]]
            counts = [last - first for first, last in zip(heads(a, not offset), heads(b, False), strict=True)]
            if min(counts) < 0 or a['time'] >= b['time']:
                raise ValueError('Regressed observation')
            debt = {}
            for side, point in [('from', a), ('to', b)]:
                for lane in RECEIVERS:
                    values = [q['pending'] for q in point['queues'] if q['lane'] == lane]
                    if len(values) != 1 or type(values[0]) is not int or values[0] < 0:
                        raise ValueError('Ambiguous or negative pending positions')
                    debt[lane + '_' + side] = values[0]
            yield dict(series=name, arm=i, rate=arm['rate'], mode=trial['mode'], offset=offset,
                       host_start_offset=a['time']-lo, host_ms=b['time']-a['time'],
                       observed_births=counts[0], subject=counts[1], discovery=counts[2],
                       **debt, **turns(worker, lo, hi, width))


if __name__ == '__main__':
    out = None
    for arg in sys.argv[1:]:
        series, root = arg.split('=', 1)
        for row in reduce(series, Path(root)):
            if not out:
                out = csv.DictWriter(sys.stdout, row.keys(), lineterminator='\n')
                out.writeheader()
            out.writerow(row)
    if not out:
        raise ValueError('No series')
