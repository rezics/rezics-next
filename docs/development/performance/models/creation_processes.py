"""Disaggregate application CPU for one signed offer and its complete drain.

Keep group accounting authoritative. A server includes every listener, its
other threads and control work. The worker child includes both publishers.
The issuer's final independent lifetime counter survives process exit.
"""
import argparse
import csv
import math
import sys
from pathlib import Path

from capacity_service import interval, service
from creation_increment import alignment, paired, schedule
from creation_schedule import difference
from creation_stages import actual
from window_service import read, score


def count(n):
    if type(n) is not int or n < 0 or n >= 2**53:
        raise ValueError('Expected a nonnegative exact counter')
    return n


def clock(samples):
    """Reject an interior reset even if the total appears plausible.

    >>> def at(n, birth=1):
    ...     return dict(begin=birth, user=n, sys=1, threads=3)
    >>> clock([at(1), at(3)])
    (2, 4)
    >>> clock([at(2), at(1), at(4)])
    Traceback (most recent call last):
        ...
    ValueError: Changed process or reset counter
    >>> clock([at(2), at(4, 2)])
    Traceback (most recent call last):
        ...
    ValueError: Changed process or reset counter
    """
    born = count(samples[0]['begin'])
    user = system = 0
    for s in samples:
        if (count(s['begin']) != born or not count(s['threads'])
                or count(s['user']) < user or count(s['sys']) < system):
            raise ValueError('Changed process or reset counter')
        user, system = s['user'], s['sys']
    return samples[0]['user'] + samples[0]['sys'], user + system


def processes(points):
    hz = count(points[0]['ticksPerSecond'])
    if not hz or any(count(p['ticksPerSecond']) != hz for p in points):
        raise ValueError('Changed clock units')
    result = {}
    for role in ('worker', 'server', 'probe'):
        lo, hi = clock([p[role] for p in points])
        result[role] = (hi - lo) * 1000 / hz
    active = [i for i, p in enumerate(points) if 'k6' in p]
    if (not active or active != list(range(active[0], active[-1] + 1))
            or any('paid' in p for p in points[:active[-1] + 1])):
        raise ValueError('Missing or interrupted issuer')
    lo, hi = clock([points[i]['k6'] for i in active])
    paid = points[-1]['paid']
    total = count(paid['total'])
    if (total != count(paid['user']) + count(paid['system'])
            or total < hi * 1e6 / hz - 2e6 / hz
            or any(p['paid'] != paid for p in points if 'paid' in p)):
        raise ValueError('Inconsistent issuer exit')
    # If it started after the first observation, its entire lifetime falls
    # in the interval. Otherwise charge the remaining lifetime only.
    result['issuer'] = total / 1000 - (0 if active[0] else lo * 1000 / hz)
    return hz, result


def frontier(cores, seconds, read_cpu, additional, births, timely):
    """Keep the full read offer and scale physical originals at the observed timely fraction.

    CPU times are in ms through final drain. The allowance uses 100 timely replies/s.
    A negative margin means excess work. The projection leaves displaced reads unpriced.

    >>> frontier(11, 60, 270000, 70, 5000, 4750)
    {'read_cores': 4.5, 'target_cores': 11.86842, 'cpu_room_ms': -8.25}
    >>> frontier(None, 60, 270000, 60, 6000, 6000)['cpu_room_ms'] is None
    True
    >>> frontier(11, 60, 270000, 60, 5000, 0)
    Traceback (most recent call last):
        ...
    ValueError: Unpriced or incomplete cohort
    """
    if not (0 < timely <= births and seconds > 0 and 0 < read_cpu < math.inf and
            0 < additional < math.inf and (cores is None or 0 < cores < math.inf)):
        raise ValueError('Unpriced or incomplete cohort')
    share = timely / births
    base = read_cpu / (seconds * 1000)
    return dict(read_cores=round(base, 5), target_cores=round(base + additional / (10 * share), 5),
                cpu_room_ms=None if cores is None else round((cores - base) * 10 * share - additional, 5))


def process_bill(arm):
    start, _, path = arm
    samples = read(path / 'samples.json')
    end = samples[-1]['time']
    low, _, _ = interval(samples, start, end)
    _, _, cpu = service(samples, start, end)
    hz, app = processes([s['processes'] for s in samples[low:]])
    app['app_rest'] = cpu['application'] / 1000 - sum(app.values())
    return cpu['total'] / 1000, hz, app


def measure(name, root, *, cores=None):
    arms = sorted((*score(name, f.parent), f.parent) for f in root.glob('book-*/proof.json'))
    pairs = alignment([a['profile'] for _, a, _ in arms])
    stages = {a['arm']: a for a in actual(name, root, matched=True)}
    for i, j in pairs:
        mixed, control = arms[i], arms[j]
        row = paired(name, mixed, control, i, j)
        n = row['births']
        if row['missed'] or row['read_missed'] or row['both'] != n:
            raise ValueError('Incomplete matched offer')
        m, hz, app = process_bill(mixed)
        r, hz_read, base = process_bill(control)
        if hz != hz_read:
            raise ValueError('Different process ticks')
        role = schedule(mixed, control, 'drained', n)
        writer = read(mixed[2] / 'writer-width.json')
        cpu, wait, _ = difference(writer['scheduled'], writer['scheduledEnd'])
        yield dict(series=name, mixed=i, read=j, rate=row['rate'], seconds=row['seconds'],
                   births=n, timely=row['timely'], both=row['both'], hz=hz, cores=cores,
                   mixed_cpu_ms=m, read_cpu_ms=r, total_ms=row['total_ms'],
                   **frontier(cores, row['seconds'], r, (m - r) / n, n, row['timely']),
                   **{k: stages[i][k] for k in ('outer', 'inner', 'request_ms', 'body_ms',
                                               'outer_room_ms', 'inner_room_ms', 'conflicts')},
                   **{k + '_ms': round((app[k] - base[k]) / n, 5) for k in app},
                   **{'pg_' + k + '_ms': role[k] for k in ('create_cpu', 'entry_cpu', 'search_cpu',
                                                            'workers_cpu', 'residual', 'create_wait',
                                                            'workers_wait')},
                   remaining_ms=row['remaining_ms'], writer_cpu_ms=round(cpu / (1e6 * n), 5),
                   writer_wait_ms=round(wait / (1e6 * n), 5))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cores', type=float, help='CPU ceiling on the measured host')
    parser.add_argument('series', nargs='+', metavar='NAME=DIRECTORY')
    args = parser.parse_args()
    writer = None
    seen = set()
    for arg in args.series:
        name, root = arg.split('=', 1)
        if not name or name in seen:
            raise ValueError('Supply distinct series')
        seen.add(name)
        for row in measure(name, Path(root), cores=args.cores):
            if writer is None:
                writer = csv.DictWriter(sys.stdout, row, lineterminator='\n')
                writer.writeheader()
            writer.writerow(row)
