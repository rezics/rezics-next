"""Charge a matched offer for the work added by signed creation.

Keep both orders. Reading gets no credit for successful operations that
disappeared under load. The differences include that displacement, failed
attempts, worker debt through drain and different population ages.
"""
import csv
import sys
from pathlib import Path

from capacity_service import interval, service
from creation_cycles import increments
from creation_frontier import reference
from window_service import read, score


SHARED = ('seconds', 'listeners', 'sessions', 'pool_policy', 'worker_sessions',
          'relation_sessions', 'writers', 'buffers', 'statements')
COUNTERS = ('xact_commit', 'xact_rollback', 'blks_hit', 'blks_read',
            'tup_inserted', 'tup_updated', 'tup_deleted', 'cluster_wal_bytes')


def alignment(arms):
    """Keep the full 15/3/2 cycle on the mixed side and 15/3 on the other.

    >>> r, m = 'book-reads', 'book-journey'
    >>> alignment(['create-only', m, r, r, m])
    [(1, 2), (4, 3)]
    >>> alignment(['create-only', r, m, m, r])
    [(2, 1), (3, 4)]
    >>> alignment(['create-only', r, m, r, m])
    Traceback (most recent call last):
        ...
    ValueError: Expected two opposite-order pairs
    """
    r, m = 'book-reads', 'book-journey'
    if arms == ['create-only', m, r, r, m]:
        return [(1, 2), (4, 3)]
    if arms == ['create-only', r, m, m, r]:
        return [(2, 1), (3, 4)]
    raise ValueError('Expected two opposite-order pairs')


def paid(start, arm, path):
    if arm['wrong'] or not arm['drained'] or not arm['stable']:
        raise ValueError('Require a reconciled drain and correct answers')
    end = start + arm['seconds'] * 1000
    rows = read(path / 'samples.json')
    lo, hi, errors = interval(rows, start, end)
    _, offer, usage = service(rows, start, end)
    _, elapsed, full = service(rows, start, rows[-1]['time'])
    engine = [row['engine'] for row in rows[lo:]]
    counts = read(path / 'report.json')['operations']
    return dict(start_error=errors[0], end_error=errors[1], offer_ms=offer,
                through_ms=elapsed, cores=round(usage['total'] / (1000 * offer), 4),
                cpu_us=full, sql={key: increments(engine, key) for key in COUNTERS},
                reads={k: counts[k]['successfulInWindow'] for k in ('subject', 'search')},
                tick=reference(rows[lo:hi + 1])['cpu_median_ms'])


def paired(name, left, right, i, j):
    a, b = left[1], right[1]
    if (any(a[key] != b[key] for key in SHARED) or a['rate'] * 9 != b['rate'] * 10
            or (a['seconds'] * a['rate']) % 20):
        raise ValueError('Inconsistent read demand or placement')
    n = a['births']
    if n <= 0 or b['births'] or a['profile'] != 'book-journey' or b['profile'] != 'book-reads':
        raise ValueError('Require real mixed births and a read-only control')
    x, y = paid(*left), paid(*right)
    out = dict(series=name, mixed=i, read=j, rate=a['rate'], seconds=a['seconds'],
               births=n, timely=a['durable_acks'], both=a['both_15'],
               missed=a['missed'], read_missed=b['missed'], failed=a['failed'],
               read_failed=b['failed'], late=a['late'], read_late=b['late'])
    for label, row in (('mixed', x), ('read', y)):
        for key in ('start_error', 'end_error', 'offer_ms', 'through_ms', 'cores', 'tick'):
            out[f'{label}_{key}'] = row[key]
    for op in x['reads']:
        out[f'{op}_change'] = x['reads'][op] - y['reads'][op]
    for key in x['cpu_us']:
        out[f'{key}_ms'] = round((x['cpu_us'][key] - y['cpu_us'][key]) / (1000 * n), 5)
    for key in COUNTERS:
        out[key] = round((x['sql'][key] - y['sql'][key]) / n, 4)
    return out


def measure(name, root):
    arms = sorted((*score(name, f.parent), f.parent) for f in root.glob('book-*/proof.json'))
    for i, j in alignment([a['profile'] for _, a, _ in arms]):
        yield paired(name, arms[i], arms[j], i, j)


if __name__ == '__main__':
    writer = None
    seen = set()
    for arg in sys.argv[1:]:
        name, directory = arg.split('=', 1)
        if not name or name in seen:
            raise ValueError('Supply distinct named offers')
        seen.add(name)
        for row in measure(name, Path(directory)):
            if writer is None:
                writer = csv.DictWriter(sys.stdout, row, lineterminator='\n')
                writer.writeheader()
            writer.writerow(row)
