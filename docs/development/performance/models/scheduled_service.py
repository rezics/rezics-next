"""Keep periodic background work on the same clock as foreground service."""
import csv
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

from publication_work import publisher, snapshots
from repair_routing import check_order
from window_service import read, score


COUNTERS = {
    'installed': ('content.review_census_installation', 'n_tup_ins'),
    'workflows': ('dbos.workflow_status', 'n_tup_ins'),
    'steps': ('dbos.operation_outputs', 'n_tup_ins'),
    'fences': ('dbos.workflow_writer_fences', 'n_tup_upd'),
}


def native(snapshot):
    """Whole-table statistics can include earlier work reported late."""
    rows = {r['schemaname'] + '.' + r['relname']: r for r in snapshot['tables']}
    # native-capacity.mjs omits tables with zero scans AND zero DML.
    # Workflow activity must be visible in these live worker captures.
    if len(rows) != len(snapshot['tables']) or any(k not in rows for k, _ in COUNTERS.values()
                                                  if k.startswith('dbos.')):
        raise ValueError('Missing or duplicate workflow table')
    return {key: int(rows[k][v]) if k in rows else 0 for key, (k, v) in COUNTERS.items()}


def changes(before, after):
    result = {k: after[k] - before[k] for k in COUNTERS}
    if any(v < 0 for v in result.values()):
        raise ValueError('Native counter reset')
    return result


def clock(ms):
    return datetime.fromtimestamp(ms / 1000, timezone.utc).isoformat(timespec='milliseconds')


def arm_rows(label, root):
    arms = sorted((score(label, f.parent), f.parent) for f in root.glob('book-*/proof.json'))
    if not arms:
        raise ValueError('Missing arm')
    rows = [{**r, 'proof': read(d / 'proof.json').get('repairTrial')} for (_, r), d in arms]
    if any(r['proof'] for r in rows):
        check_order(rows, (rows[0]['proof'] or {}).get('order'))
    for n, ((start, arm), directory) in enumerate(arms):
        before, closed, drained = (native(read(directory / ('tables-' + phase + '.json')))
                                   for phase in ('before', 'closed', 'drained'))
        width = (rows[n]['proof'] or {}).get('width') or ''
        yield dict(series=label, arm=n, width=width, start=clock(start), seconds=arm['seconds'],
                   rate=arm['rate'], on_time=arm['on_time'], detail=arm['subject_rps'], search=arm['search_rps'],
                   create=arm['create_rps'], failed=arm['failed'], late=arm['late'], missed=arm['missed'],
                   wrong=arm['wrong'], commits=arm['births'], subject_15=arm['subject_15'],
                   discovery_15=arm['discovery_15'], both_15=arm['both_15'], max_ms=arm['last_upper_ms'],
                   installed_before=before['installed'], **changes(before, closed),
                   **{'later_' + k: v for k, v in changes(closed, drained).items()})


def heads(sample, first):
    if first and 'publication' not in sample:
        return [0, 0, 0]
    p = sample['publication']
    counts = [p['total'], *(p['lanes'][key]['confirmed'] for key in ('subject', 'discovery'))]
    if any(not 0 <= n <= counts[0] for n in counts):
        raise ValueError('Impossible publication count')
    return counts


def flow(label, root):
    points = snapshots(root / 'publisher.ndjson')
    arms = sorted((score(label, f.parent), f.parent) for f in root.glob('book-*/proof.json'))
    for n, ((start, arm), directory) in enumerate(arms):
        if arm['relation_sessions'] or arm['seconds'] % 10:
            raise ValueError('Need complete worker and 10 second intervals')
        samples = read(directory / 'samples.json')
        for offset in range(0, arm['seconds'], 10):
            bounds = [start + 1000 * t for t in (offset, offset + 10)]
            lo, hi = [min(samples, key=lambda s: abs(s['time'] - t)) for t in bounds]
            span = hi['time'] - lo['time']
            if span <= 0 or max(abs(t - s['time']) for t, s in zip(bounds, [lo, hi])) > 1500:
                raise ValueError('Missing publication sample')
            deltas = [b - a for a, b in zip(heads(lo, offset == 0), heads(hi, False))]
            if min(deltas) < 0:
                raise ValueError('Publication reset')
            costs = Counter()
            worker = publisher(points, *bounds, parts=costs)
            yield dict(series=label, arm=n, offset=offset, sample_ms=span, worker_s=worker['sampled_s'],
                       births=deltas[0], subject=deltas[1], discovery=deltas[2],
                       worker_calls=worker['sql'], worker_ms=worker['sql_ms'], worker_cpu_ms=worker['worker_cpu_ms'],
                       other_begins=costs['other', 'begin', 'calls'],
                       other_statements=costs['other', 'sql', 'calls'],
                       other_ms=round(sum(v for (lane, _, key), v in costs.items()
                                          if lane == 'other' and key == 'ms'), 2))


def main(mode, inputs):
    reduce = {'sweeps': arm_rows, 'flow': flow}[mode]
    out = None
    for arg in inputs:
        label, path = arg.split('=', 1)
        for row in reduce(label, Path(path)):
            if out is None:
                out = csv.DictWriter(sys.stdout, fieldnames=row, lineterminator='\n')
                out.writeheader()
            out.writerow(row)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2:])
