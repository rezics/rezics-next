"""Account for the enclosing check bandwidth separately from this offer.

Give one series=capacity_directory per run. Missing local support stays
blank. Parent and child accounting are separate reads. Their signed
residual can be slightly negative. It does not price interference.
"""
import csv
from pathlib import Path
import sys

from capacity_service import best_rate, interval, pressure, service
from window_service import read, score


def change(points, field, optional=False):
    """Keep unknown kernel measurements separate from actual zero.

    >>> change([{'x': 10}, {'x': 42}], 'x')
    32
    >>> change([{'x': None}, {'x': None}], 'x', True) is None
    True
    >>> change([{'x': 5}, {'x': None}], 'x', True)
    Traceback (most recent call last):
        ...
    ValueError: Missing or reset x
    """
    values = [p.get(field) for p in points]
    if optional and all(x is None for x in values):
        return None
    if (len(values) < 2 or any(type(x) is not int or x < 0 for x in values)
            or any(a > b for a, b in zip(values, values[1:]))):
        raise ValueError('Missing or reset ' + field)
    return values[-1] - values[0]


def charge(trace, start, end):
    lo, hi, _ = interval(trace, start, end)
    rows = trace[lo:hi + 1]
    errors, duration, cpu = service(trace, start, end)
    if any('sharedCpu' not in row.get('resources', {}) for row in rows):
        raise ValueError('Missing enclosing CPU accounting')
    shared = [r['resources']['sharedCpu'] for r in rows]
    controls = {(s['quotaUs'], s['periodUs']) for s in shared}
    if len(controls) != 1:
        raise ValueError('Bandwidth changed during offer')
    quota, period = controls.pop()
    if not (period > 0 and (quota is None or quota > 0)):
        raise ValueError('Invalid CPU bandwidth')
    parent = [s['parent'] for s in shared]
    local = [s['localThrottledUs'] for s in shared]
    child = [r['resources']['scheduling'] for r in rows]
    runs = change(parent, 'usage_usec')
    periods = change(parent, 'nr_periods')
    limited = change(parent, 'nr_throttled')
    if limited > periods:
        raise ValueError('Inconsistent bandwidth counters')
    used = cpu['total']
    wait = pressure(trace, start, end)
    return dict(sample_ms=duration, first_error_ms=errors[0], last_error_ms=errors[1],
                shared_quota_us=quota, period_us=period, periods=periods, limited_periods=limited,
                shared_throttled_us=change(parent, 'throttled_usec'),
                run_limited_periods=change(child, 'nr_throttled'),
                app_local_us=change(local, 'application', True),
                pg_local_us=change(local, 'postgres', True),
                run_cores=round(used / 1000 / duration, 5),
                residual_cores=round((runs - used) / 1000 / duration, 5),
                best_15_cores=round(best_rate(rows, 15), 5),
                cpu_some_pct=wait['cpu_some_pct'], cpu_full_pct=wait['cpu_full_pct'])


def measure(label, root):
    offers = sorted((*score(label, f.parent), f.parent) for f in root.glob('book-*/proof.json'))
    if not offers:
        raise ValueError('No completed offers for ' + label)
    for i, (start, result, path) in enumerate(offers):
        trace = read(path / 'samples.json')
        stop = start + result['seconds'] * 1000
        for phase, end in [('offer', stop), ('through', trace[-1]['time'])]:
            yield dict(series=label, arm=i, phase=phase, rate=result['rate'], seconds=result['seconds'],
                       births=result['births'], timely=result['durable_acks'], **charge(trace, start, end))


if __name__ == '__main__':
    out = None
    for arg in sys.argv[1:]:
        name, directory = arg.split('=', 1)
        for row in measure(name, Path(directory)):
            if out is None:
                out = csv.DictWriter(sys.stdout, row.keys(), lineterminator='\n')
                out.writeheader()
            out.writerow(row)
