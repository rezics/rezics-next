"""Join per-role scheduler charge to complete signed offers.

Each database client slot identifies one backend lifetime in the run's own
database scope. Account only for intervals where it occurs at both ends.
Always keep the full database bill, including all backend gaps. Neither
scheduler wait nor occupied permit time should be added to CPU time.
"""
import csv
import math
import sys
from pathlib import Path

from capacity_service import interval, service
from creation_frontier import reference
from window_service import read, score

ROLES = ('create', 'entry', 'search', 'workers')


def counters(vector):
    if (len(vector) != 3 or
            any(type(n) is not int or n < 0 or n >= 2**53 for n in vector)):
        raise ValueError('Expected CPU, queue and timeslice totals')
    return vector


def difference(x, y):
    return counters(tuple(b - a for a, b in zip(counters(x), counters(y))))


def tracked(points):
    """A replacement backend starts its own clock and never inherits CPU.

    >>> def snap(k, n):
    ...     row = dict(slot=k, role='create', usage=[n,0,n])
    ...     return dict(result=[row], matched=1, opened=1, denied=0, incomplete=0)
    >>> r = tracked([snap(1, 5), snap(1, 7), snap(2, 12), snap(2, 13)])
    >>> r['create']
    {'changes': 2, 'paired': 2, 'cpu': 3, 'wait': 0, 'slices': 3}
    >>> tracked([snap(1, 10), snap(1, 6)])
    Traceback (most recent call last):
        ...
    ValueError: Expected CPU, queue and timeslice totals
    >>> tracked([snap(1, 5), snap(2, 7), snap(1, 10)])
    Traceback (most recent call last):
        ...
    ValueError: Recycled observation
    """
    totals = {role: dict(changes=0, paired=0, cpu=0, wait=0, slices=0) for role in ROLES}
    prior, seen = {}, set()
    for i, point in enumerate(points):
        clients = point['result']
        if (point['denied'] or point['incomplete'] or point['matched'] != len(clients) or
                not 0 < point['matched'] <= point['opened']):
            raise ValueError('Insufficient scope accounting')
        now = {}
        for client in clients:
            slot, role, usage = client['slot'], client['role'], counters(client['usage'])
            if (type(slot) is not int or slot <= 0 or slot in now or role not in totals or
                    (slot in seen and (slot not in prior or prior[slot][0] != role))):
                raise ValueError('Recycled observation')
            now[slot] = (role, usage)
            seen.add(slot)
            if slot in prior:
                charge = totals[role]
                charge['paired'] += 1
                for key, amount in zip(('cpu', 'wait', 'slices'), difference(prior[slot][1], usage)):
                    charge[key] += amount
            elif i:
                totals[role]['changes'] += 1
        for slot, (role, _) in prior.items():
            if slot not in now:
                totals[role]['changes'] += 1
        prior = now
    return totals


def measure(name, root, *, diagnostic=False):
    arms = sorted((*score(name, f.parent), f.parent) for f in root.glob('book-*/proof.json'))
    if len(arms) != 5:
        raise ValueError('Require all five offers')
    for i, (start, arm, path) in enumerate(arms):
        seconds = arm['seconds']
        w = read(path / 'writer-width.json')
        if (arm['profile'] != ('book-journey' if i else 'create-only') or w['arm'] != i or
                (arm['missed'] and not diagnostic) or arm['wrong'] or not arm['drained'] or not arm['stable']):
            raise ValueError('Invalid observation cohort')
        n = arm['births']
        listener = difference(w['scheduled'], w['scheduledEnd'])
        rows = read(path / 'samples.json')
        end = start + 1000 * seconds
        low, high, errors = interval(rows, start, end)
        active = rows[low:high + 1]
        _, elapsed, usage = service(rows, start, end)
        clock = reference(active)
        points = [row['backend'] for row in active]
        tally = tracked(points)
        if not n or not tally['create']['paired'] or not clock['n']:
            raise ValueError('Missing creation or clock readings')
        def per_ns(value):
            return round(value / (1e6 * n), 5)
        billed = sum(t['cpu'] for t in tally.values())
        missing = sum(point['opened'] - point['matched'] for point in points)
        if not all(0 <= p['cost'] < math.inf for p in points):
            raise ValueError('Invalid observer charge')
        out = dict(series=name, arm=i, outer=w['width'], inner=w['body'], births=n,
                   timely=arm['durable_acks'], both=arm['both_15'], missed=arm['missed'], seconds=seconds,
                   start_error=errors[0], end_error=errors[1], elapsed=elapsed,
                   intervals=len(active) - 1, missed_slots=missing,
                   mean_census_ms=round(sum(p['cost'] for p in points) / len(points), 4),
                   tick_ms=clock['cpu_median_ms'], tick_wait_ms=clock['wait_mean_ms'],
                   listener_cpu=per_ns(listener[0]), listener_wait=per_ns(listener[1]),
                   listener_slices=round(listener[2] / n, 5),
                   cores=round(usage['total'] / elapsed / 1000, 5),
                   pg_ms=per_ns(usage['postgres'] * 1000), residual_ms=per_ns(usage['postgres'] * 1000 - billed))
        for role, t in tally.items():
            out.update({role + '_changed': t['changes'], role + '_paired': t['paired'],
                        role + '_cpu': per_ns(t['cpu']), role + '_wait': per_ns(t['wait']),
                        role + '_slices': round(t['slices'] / n, 5)})
        yield out


if __name__ == '__main__':
    writer = None
    diagnostic = sys.argv[1:2] == ['--diagnose']
    for arg in sys.argv[2 if diagnostic else 1:]:
        label, path = arg.split('=', 1)
        for record in measure(label, Path(path), diagnostic=diagnostic):
            if writer is None:
                writer = csv.DictWriter(sys.stdout, record.keys(), lineterminator='\n')
                writer.writeheader()
            writer.writerow(record)
