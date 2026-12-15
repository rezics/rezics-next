"""Estimate the state mix of the actual HTTP database sessions using jittered snapshots."""
import csv
import math
import sys
from pathlib import Path

from window_service import read, score

COLUMNS = ('idle', 'opened', 'commitwal', 'commitother', 'locked', 'io', 'wait', 'running', 'other')


def observations(rows, start, seconds, role, seats):
    column = ('entry', 'search', 'create').index(role) + 2
    end = start + 1000 * seconds
    valid = []
    if seconds <= 0 or seats < 1:
        raise ValueError('Invalid capacity or duration')
    latencies = []
    gaps = []
    times = []
    for sample in rows:
        if (len(sample) != 5 or any(type(v) is not int for v in sample[0:2]) or
                sample[1] < sample[0]):
            raise ValueError('Invalid activity clock')
        t = (sample[0] + sample[1]) / 2
        if not start <= t < end:
            continue
        if times and t <= times[-1]:
            raise ValueError('Reversed sample')
        gaps.append(t - (times[-1] if times else start))
        times.append(t)
        latencies.append(sample[1] - sample[0])
        counts = sample[column]
        if counts is None:
            continue
        if (len(counts) != len(COLUMNS) + 1 or any(type(v) is not int or v < 0 for v in counts) or
                sum(counts[1:]) != counts[0] or not counts[0]):
            raise ValueError('Different session population')
        valid.append(counts)
    if not valid:
        raise ValueError('No activity for role')
    gaps.append(end - times[-1])
    # Equal weight per observation. Count missing observations and excess
    # connections while the pool is replacing a retired connection.
    n = len(times)
    measured = dict(samples=n, present=len(valid), above_limit=sum(c[0] > seats for c in valid),
                    max_gap=round(max(gaps), 1), observer_p95=sorted(latencies)[math.ceil(.95*n)-1])
    for i, key in enumerate(('seen', *COLUMNS)):
        measured[key] = round(sum(c[i] for c in valid)/n, 5)
    return measured


def reviewed_predicates(probes, start, seconds):
    # Snapshots identify overlap of reads, not a write, an ordered edge,
    # or a victim. Different snapshots may include the same transaction.
    end = start + 1000 * seconds
    counts = {}
    selected = [row for row in probes if start <= row[0] < end]
    if any(type(n) is not int or n < 0 for _, n, _ in selected):
        raise ValueError('Invalid active population')
    simultaneous = sum(population > 1 for _, population, _ in selected)
    if not selected or not simultaneous:
        raise ValueError('No simultaneous birth snapshots')
    for _, population, locks in selected:
        seen = set()
        for schema, table, level, *numbers in locks:
            key = schema, table, level
            elements, shared, pairs, peak = map(int, numbers)
            most = peak * (peak - 1) // 2
            if (key in seen or level not in ('page', 'relation') or not 1 <= peak <= population or
                    not 0 <= shared <= elements or elements == 0 or level == 'relation' and elements != 1 or
                    not max(most, shared) <= pairs <= shared * most):
                raise ValueError('Inconsistent predicate rollup')
            seen.add(key)
            entry = counts.setdefault(key, dict(observed=0, overlapping=0, pairs=0, peak=0))
            entry['observed'] += 1
            entry['overlapping'] += int(shared > 0)
            entry['pairs'] += pairs
            entry['peak'] = max(entry['peak'], peak)
    for (schema, table, level), row in sorted(counts.items()):
        if schema == 'semantic' and (table.startswith('ordinary_link_delivery') or table.startswith('outbound_link')):
            yield dict(samples=len(selected), simultaneous=simultaneous, schema=schema,
                       relation=table, level=level, **row)


def reduce(name, root, predicates=False):
    arms = sorted((*score(name, f.parent), f.parent) for f in root.glob('book-*/proof.json'))
    if not arms:
        raise ValueError('No completed offers')
    # The offer always opens with the full allocation. Subsequent arms
    # may limit admission without giving a session back to another role.
    created = read(arms[0][2] / 'writer-width.json')['width']
    if created not in (4, 6):
        raise ValueError('Unknown writer layout')
    for i, (start, arm, path) in enumerate(arms):
        width = read(path / 'writer-width.json')
        if (width['arm'] != i or width['index'] != 2*i+1 or width['width'] > created
                or not arm['stable'] or not arm['drained']):
            raise ValueError('Incomplete or mismatched trial')
        trace = read(path / 'states.json')
        if predicates:
            for item in reviewed_predicates(trace['probes'], start, arm['seconds']):
                yield dict(series=name, arm=i, mode=width['mode'], **item)
            continue
        rows = trace['activity']
        for role, seats in [('entry', 12-created), ('search', 4), ('create', created)]:
            yield dict(series=name, arm=i, mode=width['mode'], ceiling=width['width'], seconds=arm['seconds'],
                       births=arm['births'], role=role, seats=seats,
                       **observations(rows, start, arm['seconds'], role, seats))


if __name__ == '__main__':
    out = None
    predicates = sys.argv[1:2] == ['--predicates']
    for arg in sys.argv[2 if predicates else 1:]:
        series, root = arg.split('=', 1)
        for row in reduce(series, Path(root), predicates):
            if not out:
                out = csv.DictWriter(sys.stdout, row.keys(), lineterminator='\n')
                out.writeheader()
            out.writerow(row)
    if not out:
        raise ValueError('No series')
