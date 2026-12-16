"""Price one check's cgroup, including its issuer, native workers and engines.

Use the nearest whole samples. Show boundary error instead of extrapolating
the counters. Only a single-action control can supply a unit price. Failed
attempts and fixed work remain in its numerator. This is an observed price,
not an estimate of marginal cost or a qualification result.
"""
import csv
import json
import sys
from pathlib import Path

from window_service import read, score

COMPONENTS = ('total', 'application', 'postgres')
LANES = {'book-detail': 'subject', 'book-ranking': 'search', 'create-only': 'create'}


def samples(directory, arm):
    # First instrument-free run used an independent collector on the same
    # isolated check slice. Never fill a hole in one clock from the other.
    if any('cpuUs' in s for s in arm):
        return arm, 'inline'
    with (directory.parent / 'usage.ndjson').open('rb') as src:
        rows = [json.loads(line) for line in src if line.endswith(b'\n')]
    return [
        dict(time=r['at'], cpuUs=dict(total=r['root'][0], application=r['app'][0], postgres=r['pg'][0]))
        for r in rows
    ], 'external'


def interval(rows, start, end):
    if len(rows) < 2 or any(a['time'] >= b['time'] for a, b in zip(rows, rows[1:])):
        raise ValueError('Missing or unordered check clock')
    lo, hi = [min(range(len(rows)), key=lambda i: abs(rows[i]['time'] - t)) for t in (start, end)]
    a, b = rows[lo], rows[hi]
    errors = a['time'] - start, b['time'] - end
    if lo >= hi or max(map(abs, errors)) > 1500:
        raise ValueError('Check does not cover this interval')
    return lo, hi, errors


def service(rows, start, end):
    lo, hi, errors = interval(rows, start, end)
    a, b = rows[lo], rows[hi]
    for i in range(lo, hi + 1):
        current = rows[i].get('cpuUs') or {}
        if any(type(current.get(k)) is not int or current[k] < 0 or
               (i != lo and current[k] < rows[i - 1]['cpuUs'][k]) for k in COMPONENTS):
            raise ValueError('Missing or reset CPU counter')
    delta = {k: b['cpuUs'][k] - a['cpuUs'][k] for k in COMPONENTS}
    # The check slice also includes OpenSearch and possibly other children.
    delta['remaining'] = delta['total'] - delta['application'] - delta['postgres']
    if delta['remaining'] < 0:
        raise ValueError('Children exceed the charge to their parent')
    return errors, b['time'] - a['time'], delta


def best_rate(rows, seconds):
    """Highest observed CPU rate over the first full span from each sample.

    The overlapping spans describe the same offer, including other work.

    >>> best_rate([dict(time=t, cpuUs=dict(total=x)) for t,x in
    ...            [(0,0), (600,1500000), (1000,2000000), (1800,2400000)]], 1)
    2.0
    """
    rates = []
    j = 0
    for i, a in enumerate(rows):
        while j < len(rows) and rows[j]['time'] - a['time'] < seconds * 1000:
            j += 1
        if j == len(rows):
            break
        b = rows[j]
        if j <= i or a['cpuUs']['total'] > b['cpuUs']['total']:
            raise ValueError('Invalid service observation')
        rates.append((b['cpuUs']['total'] - a['cpuUs']['total']) / (b['time'] - a['time']) / 1000)
    if not rates:
        raise ValueError('No complete span')
    return max(rates)


def pressure(rows, start, end):
    """Separate sampled residency from reclaim and time actually stalled."""
    lo, hi, _ = interval(rows, start, end)
    points = [r.get('resources') or {} for r in rows[lo:hi + 1]]
    elapsed = (rows[hi]['time'] - rows[lo]['time']) * 1000

    def values(*keys):
        for point in points:
            v = point
            for k in keys:
                v = v.get(k) if isinstance(v, dict) else None
            if type(v) is not int or v < 0:
                raise ValueError('Missing resource sample ' + '.'.join(keys))
            yield v

    def delta(*keys):
        data = list(values(*keys))
        if any(a > b for a, b in zip(data, data[1:])):
            raise ValueError('Reset pressure counter ' + '.'.join(keys))
        return data[-1] - data[0]

    row = dict(peak_mib=round(max(values('current')) / 2**20, 2))
    for unit in COMPONENTS:
        for kind in ('anon', 'file', 'kernel'):
            row[unit + '_' + kind + '_mib'] = round(max(values(unit, kind)) / 2**20, 2)
        for event in ('pgscan', 'pgmajfault', 'workingset_refault_file'):
            row[unit + '_' + event] = delta(unit, event)
    for kind in ('cpu', 'memory', 'io'):
        for level in ('some', 'full'):
            row[kind + '_' + level + '_pct'] = round(100 * delta('stallUs', kind, level) / elapsed, 4)
    return row


def role_service(rows, start, end, cost):
    """Separate measured service without adding a worker to its enclosing scope twice."""
    lo, hi, _ = interval(rows, start, end)
    observed = [r.get('placement') for r in rows[lo:hi + 1]]
    if not all(observed):
        raise ValueError('Missing role placement')
    first, last = observed[0], observed[-1]
    for current in observed:
        if any(current[k] != first[k] for k in ('mode', 'primary', 'publisher', 'hz')):
            raise ValueError('Role placement changed during the interval')
    primary, publisher = (set(map(int, first[k].split(','))) for k in ('primary', 'publisher'))
    if first['mode'] == 'split' and primary.isdisjoint(publisher):
        cores = len(primary) + len(publisher)
    elif first['mode'] == 'shared' and primary == publisher:
        cores = len(primary)
    else:
        raise ValueError('Ambiguous role assignment')
    for a, b in zip(observed, observed[1:]):
        if any(not (0 <= a[k] <= b[k]) for k in ('workerTicks', 'engineUs')):
            raise ValueError('Publisher counter reset')
    hz = first['hz']
    if type(hz) is not int or hz <= 0:
        raise ValueError('Unknown tick frequency')
    api = difference(rows[lo:hi + 1], 'ticks') * 1_000_000 / hz
    worker = (last['workerTicks'] - first['workerTicks']) * 1_000_000 / hz
    engine = last['engineUs'] - first['engineUs']
    if worker + api > cost['application'] or worker + engine > cost['total']:
        raise ValueError('Role costs exceed the enclosing check')
    # Cgroup clocks are read consecutively. The signed reconciliation can be
    # slightly negative. Do not clamp or assign the difference to the engine.
    return dict(cpu_count=cores, primary_count=len(primary), publisher_count=len(publisher),
                primary_mask=first['primary'], publisher_mask=first['publisher'],
                worker=worker, engine=engine, primary=cost['total'] - worker - engine,
                postgres=cost['postgres'], total=cost['total'], residual=cost['remaining'] - engine,
                api=api, other_app=cost['application'] - worker - api)


def difference(samples, counter):
    """The engine returns decimal strings. Do not interpolate over a counter reset.

    >>> difference([{'n': '15'}, {'n': 20}], 'n')
    5
    >>> difference([{'n': 1}, {'n': '0'}, {'n': 2}], 'n')
    Traceback (most recent call last):
        ...
    ValueError: Missing or reset counter n
    """
    values = []
    for sample in samples:
        value = sample.get(counter)
        if isinstance(value, str) and value.isascii() and value.isdecimal():
            value = int(value)
        if type(value) is not int or value < 0 or (values and value < values[-1]):
            raise ValueError('Missing or reset counter ' + counter)
        values.append(value)
    if len(values) < 2:
        raise ValueError('Incomplete series for ' + counter)
    return values[-1] - values[0]


def reduce_arm(name, path, resource_report=False, role_report=False):
    start, arm = score(name, path)
    trace = read(path / 'samples.json')
    usage, collector = samples(path.parent, trace)
    close = start + arm['seconds'] * 1000
    operations = read(path / 'report.json')['operations']
    lane = LANES.get(arm['profile'])
    if lane and set(operations) != {lane}:
        raise ValueError('Mixed traffic in a single-lane control')
    # A signed original may survive even if the issuer did not see a timely
    # response. A ranked read includes its second page and selected Detail.
    units = None
    if arm['drained'] and arm['stable'] and lane:
        units = arm['births'] if lane == 'create' else operations[lane]['successful']
    row = {k: arm[k] for k in ('series', 'profile', 'listeners', 'sessions', 'pool_policy', 'worker_sessions',
                                'relation_sessions', 'writers', 'buffers', 'statements',
                                'rate', 'seconds', 'on_time', 'missed', 'failed', 'late',
                                'births', 'both_15', 'drained', 'stable')}
    row.update(collector=collector, units=units or '')
    for period, stop in (('offer', close), ('through', trace[-1]['time'])):
        errors, elapsed, delta = service(usage, start, stop)
        row['start_error_ms'] = errors[0]
        row[period + '_error_ms'] = errors[1]
        row[period + '_ms'] = elapsed
        if resource_report:
            row.update({period + '_' + k: v for k, v in pressure(usage, start, stop).items()})
            continue
        if role_report:
            # Price the tail over the original offer. Spreading it over idle
            # seconds would make a slower recovery appear cheaper.
            divisor = elapsed if period == 'offer' else 1000 * arm['seconds']
            for key, value in role_service(usage, start, stop, delta).items():
                if key.endswith(('_count', '_mask')):
                    row[key] = value
                else:
                    row[period + '_' + key + '_cores'] = round(value / (1000 * divisor), 4)
            if period == 'offer':
                # All sessions, including reads and probes. Compare the CPU
                # charge with these counts only on the same sampled interval.
                lo, hi, _ = interval(usage, start, stop)
                database = [s['engine'] for s in usage[lo:hi + 1]]
                for key in ('xact_commit', 'xact_rollback', 'blks_hit', 'blks_read',
                            'tup_inserted', 'tup_updated', 'tup_deleted'):
                    row['offer_' + key] = difference(database, key)
            continue
        for key, cost in delta.items():
            row[period + '_' + key + '_cores'] = round(cost / (1000 * elapsed), 4)
            if period == 'through':
                row[key + '_cpu_ms'] = round(cost / 1000, 3)
                row[key + '_ms_per_unit'] = round(cost / (1000 * units), 4) if units else ''
    return start, row


def write_screen(first, second):
    """Two-point sensitivity, including issuance, retries and the complete drain.

    Fitting service against *offered* rates prices requests the service never
    completed. Counting only timely responses misses committed, late originals.
    """
    for key in ('series', 'listeners', 'sessions', 'pool_policy', 'worker_sessions', 'relation_sessions', 'writers',
                'buffers', 'statements', 'seconds', 'collector'):
        if first[key] != second[key]:
            raise ValueError('Unmatched write controls')
    for r in (first, second):
        if (r['profile'] != 'create-only' or int(r['drained']) != 1 or int(r['stable']) != 1
                or int(r['births']) <= 0 or int(r['units']) != int(r['births']) or int(r['through_ms']) <= 0):
            raise ValueError('Missing or incomplete write control')
    x, y = [1000 * int(r['births']) / int(r['through_ms']) for r in (first, second)]
    if x >= y or int(first['rate']) >= int(second['rate']):
        raise ValueError('No positive response to a larger offer')
    for component in (*COMPONENTS, 'remaining'):
        a, b = [float(r[component + '_cpu_ms']) / int(r['through_ms']) for r in (first, second)]
        price = (b - a) / (y - x)
        constant = a - price * x
        yield dict(series=first['series'], component=component,
                   low_per_s=round(x, 4), high_per_s=round(y, 4),
                   cpu_ms_per_birth=round(price * 1000, 4), constant_cores=round(constant, 4),
                   cores_at_100=round(constant + 100 * price, 4))


def screens(names):
    with Path(__file__).with_suffix('.csv').open() as stream:
        rows = list(csv.DictReader(stream))
    for name in names:
        pair = [r for r in rows if r['profile'] == 'create-only' and r['series'] == name]
        if len(pair) != 2:
            raise ValueError('Expected two write controls for ' + name)
        yield from write_screen(*sorted(pair, key=lambda r: int(r['rate'])))


def main(inputs):
    writer = None
    if inputs[:1] == ['--writes']:
        for row in screens(inputs[1:]):
            if writer is None:
                writer = csv.DictWriter(sys.stdout, row.keys(), lineterminator='\n')
                writer.writeheader()
            writer.writerow(row)
        return
    resources = inputs[:1] == ['--pressure']
    placement = inputs[:1] == ['--placement']
    for arg in inputs[int(resources or placement):]:
        name, directory = arg.split('=', 1)
        arms = sorted(reduce_arm(name, p.parent, resources, placement) for p in Path(directory).glob('book-*/proof.json'))
        if not arms:
            raise ValueError('No finished arms in ' + name)
        for _, row in arms:
            if writer is None:
                writer = csv.DictWriter(sys.stdout, row.keys(), lineterminator='\n')
                writer.writeheader()
            writer.writerow(row)


if __name__ == '__main__':
    main(sys.argv[1:])
