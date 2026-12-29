"""Price one check's cgroup, including its issuer, native workers and engines.

Use the nearest whole samples. Show boundary error instead of extrapolating
the counters. Only a single-action control can supply a unit price. Failed
attempts and fixed work remain in its numerator. This is an observed price,
not an estimate of marginal cost or a qualification result.

--budget READ_CORES WRITER_SLOTS TARGET_CREATES prices a hypothetical mixed offer
using the measured cost of the same reads alone and a fixed writer budget.
--wal compares full-page images, other bytes and checkpoints through drain.
--read-controls TARGET_CREATES derives both inputs from the same Book installation.
Keep the assumptions, interrupted offers and cold starts in the comparison.
"""
import csv
import math
import sys
from decimal import Decimal
from itertools import accumulate
from pathlib import Path
from typing import NamedTuple

from window_service import read, score

COMPONENTS = ('total', 'application', 'postgres')
LANES = {'book-detail': 'subject', 'book-ranking': 'search', 'create-only': 'create'}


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
    # Optional block charges for a single accounting row. Keep the entire
    # group unknown on old captures, ambiguity, missing samples or reset.
    io = ('rbytes', 'wbytes', 'rios', 'wios')
    try:
        charges = {k: delta('postgresIo', k) for k in io}
    except ValueError:
        charges = {}
    row.update({'postgres_io_' + k: charges.get(k, '') for k in io})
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


WAL_WINDOW_COUNTERS = ('wal_bytes', 'image_bytes', 'insert_bytes', 'checkpoint_num_done')


def wal_counters(samples):
    """Count the cluster work between two clocks, checking all intervening observations."""
    engine = [row['engine'] for row in samples]
    wal = [e['cluster_wal'] for e in engine]
    checkpoints = [e['cluster_checkpoints'] for e in engine]
    for view in (wal, checkpoints):
        reset = view[0].get('stats_reset')
        if not isinstance(reset, str) or not reset or any(r.get('stats_reset') != reset for r in view):
            raise ValueError('WAL or checkpoint statistics reset')
    total = difference(wal, 'wal_bytes')
    images = difference(wal, 'wal_fpi_bytes')
    if images > total or total != difference(engine, 'cluster_wal_bytes'):
        raise ValueError('Inconsistent WAL observations')
    # Unpublished statistics can lag the insertion point. The latter also
    # includes page headers. Neither counter identifies a table or transaction.
    result = dict(wal_bytes=total, image_bytes=images, insert_bytes=difference(engine, 'wal_insert_bytes'),
                  images=difference(wal, 'wal_fpi'), buffer_full=difference(wal, 'wal_buffers_full'))
    for key in ('num_timed', 'num_requested', 'num_done', 'buffers_written'):
        result['checkpoint_' + key] = difference(checkpoints, key)
    return result


def wal_service(settings, arm, samples, start, close):
    """Price from the first pre-offer sample through drain, including probes."""
    if (settings.get('wal_compression') not in ('off', 'lz4')
            or settings.get('max_wal_size') not in ('256MB', '1GB')
            or settings.get('shared_buffers') != '256MB'
            or any(settings.get(k) != 'on' for k in ('fsync', 'full_page_writes', 'synchronous_commit'))):
        raise ValueError('Expected a durable WAL comparison')
    lo, hi, offsets = interval(samples, start, close)
    if samples[0]['time'] > start or samples[-1]['time'] < close:
        raise ValueError('Incomplete WAL window')
    result = {key: settings[key] for key in ('wal_compression', 'max_wal_size', 'wal_level', 'wal_buffers',
                                              'checkpoint_timeout', 'checkpoint_completion_target')}
    result.update(start_offset_ms=samples[0]['time'] - start, end_offset_ms=samples[-1]['time'] - close,
                  **wal_counters(samples))
    result.update(open_offset_ms=offsets[0], close_offset_ms=offsets[1])
    # Use the nearest samples. A missing observation after close does not prove a free drain.
    nearest = wal_counters([samples[lo], samples[hi]])
    drain = wal_counters([samples[hi], samples[-1]]) if hi < len(samples) - 1 else {}
    for key in WAL_WINDOW_COUNTERS:
        result['nearest_' + key] = nearest[key]
        result['drain_' + key] = drain.get(key, '')
    births = arm['births']
    if samples[-1]['publication']['total'] != births:
        raise ValueError('Births changed at the final sample')
    total, images = result['wal_bytes'], result['image_bytes']
    for key, count in (('wal', total), ('images', images), ('other', total - images), ('insert', result['insert_bytes'])):
        result[key + '_kib_per_birth'] = (round(count / (1024 * births), 4)
                                          if births and arm['drained'] and arm['stable'] else '')
    return result


def wal_series(name, paths):
    """Reconcile consecutive arms of one deployment, counting the gaps separately."""
    windows = []
    settings = None
    for path in paths:
        current = read(path / 'proof.json')['settings']
        if settings is not None and current != settings:
            raise ValueError('WAL settings changed within ' + name)
        settings = current
        start, arm = score(name, path)
        samples = read(path / 'samples.json')
        cost = wal_service(current, arm, samples, start, start + 1000 * arm['seconds'])
        windows.append((samples[0], samples[-1], {**arm_inputs(arm), **cost}))
    previous = None
    windows.sort(key=lambda window: window[0]['time'])
    for first, last, cost in windows:
        gap = {}
        if previous:
            if previous['time'] >= first['time']:
                raise ValueError('Overlapping WAL observations in ' + name)
            gap = wal_counters([previous, first])
        cost['prior_gap_ms'] = first['time'] - previous['time'] if previous else ''
        for key in WAL_WINDOW_COUNTERS:
            cost['prior_gap_' + key] = gap.get(key, '')
        previous = last
    return [row for _, _, row in windows]


def creation_budget(arm, cost, reads, slots, target):
    """What has to get cheaper if the host supplies the same CPU through drain?

    The numerator includes the drain. The denominator is the offer, even when
    recovery runs long. Use acknowledged originals, not physical births or the
    number of writing accounts. Assigning all added CPU to PG is optimistic.

    >>> case = dict(profile='book-journey', seconds=10, durable_acks=800, drained=1, stable=1, wrong=0)
    >>> cpu = dict(total=90_000_000, postgres=40_000_000)
    >>> bill = creation_budget(case, cpu, 5, 6, 100)
    >>> bill['writer_limit_ms'], bill['save_cpu_ms_per_target'], bill['pg_cut_min_pct'], bill['save_cpu_s_at_current']
    (60.0, 10.0, 20.0, 8.0)
    >>> creation_budget(dict(case, drained=0), cpu, 5, 6, 100)['save_cpu_ms_per_target']
    ''
    """
    if arm['profile'] != 'book-journey':
        raise ValueError('Expected a mixed Book offer')
    if (not math.isfinite(reads) or reads <= 0 or type(slots) is not int or slots <= 0
            or not math.isfinite(target) or target <= 0):
        raise ValueError('Provide positive read cores, active writer slots and target creates/s')
    seconds = arm['seconds']
    total, pg = (cost[key] / (seconds * 1_000_000) for key in ('total', 'postgres'))
    timely = arm['durable_acks'] / seconds
    row = dict(read_cores=reads, writer_slots=slots, target_creates_s=target, timely_creates_s=round(timely, 3),
               paid_cores=round(total, 4), paid_pg_cores=round(pg, 4), writer_limit_ms=round(slots * 1000 / target, 3),
               save_cpu_ms_per_target='', save_cpu_s_at_current='', pg_cut_min_pct='', unpriced='')
    if not arm['drained'] or not arm['stable'] or arm['wrong']:
        row['unpriced'] = 'incomplete drain, unstable or incorrect result'
    elif timely <= 0:
        row['unpriced'] = 'no timely acknowledgements'
    elif total < reads:
        row['unpriced'] = 'read control exceeds mixed cost'
    else:
        gap = (total - reads) * max(0, target / timely - 1)
        row['save_cpu_ms_per_target'] = round(1000 * gap / target, 3)
        row['save_cpu_s_at_current'] = round(gap * arm['durable_acks'] / target, 3)
        row['pg_cut_min_pct'] = round(100 * gap / (pg + gap), 2) if gap else 0
    return row


def arm_inputs(arm):
    return {k: arm[k] for k in ('series', 'profile', 'listeners', 'sessions', 'pool_policy', 'worker_sessions',
                                  'relation_sessions', 'writers', 'buffers', 'statements',
                                  'rate', 'seconds', 'on_time', 'missed', 'failed', 'late',
                                  'births', 'both_15', 'drained', 'stable')}


def reduce_arm(name, path, resource_report=False, role_report=False, budget=None):
    start, arm = score(name, path)
    usage = read(path / 'samples.json')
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
    row = arm_inputs(arm)
    row['units'] = units or ''
    for period, stop in (('offer', close), ('through', usage[-1]['time'])):
        errors, elapsed, delta = service(usage, start, stop)
        row['start_error_ms'] = errors[0]
        row[period + '_error_ms'] = errors[1]
        row[period + '_ms'] = elapsed
        if budget:
            if period == 'through':
                row.update(creation_budget(arm, delta, *budget))
            continue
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


def required_creates(seconds, target):
    return math.ceil(Decimal(str(target)) * seconds)


def create_window(lane, steps, seconds, target):
    """How soon did completed failures alone rule out the requested rate?

    A finish at 1,000 ms belongs to the next interval. Until close, even a
    known late success is still a possible on-time response in this bound.

    >>> def buckets(*numbers):
    ...     bins = {str(n): dict(finished=numbers.count(n)) for n in numbers}
    ...     return dict(count=len(numbers), intervals100ms=bins)
    >>> lane = dict(successful=2, failed=2, successfulInWindow=1, successfulAfterWindow=1)
    >>> steps = {'create/201//true': buckets(3, 10), 'create/503/overloaded/false': buckets(5, 8)}
    >>> create_window(lane, steps, 1, 5)['create_target_lost_by_ms']
    0
    >>> create_window(lane, steps, 1, 3)
    {'create_failed_before_close': 2, 'create_target_lost_by_ms': 900}
    >>> create_window(lane, steps, 1, 2)['create_target_lost_by_ms']
    1000
    >>> create_window(lane, steps, 1, 1)['create_target_lost_by_ms']
    ''
    >>> create_window(lane, {**steps, 'create/201//true': buckets(3, 9)}, 1, 3)
    Traceback (most recent call last):
        ...
    ValueError: Create completions disagree with the issuer
    """
    failures = {}
    timely = late = 0
    for key, group in steps.items():
        if not key.startswith('create/'):
            continue
        correct = key == 'create/201//true'
        if not correct and not key.endswith('/false'):
            raise ValueError('Unknown Create outcome')
        finished = 0
        for bucket, row in group['intervals100ms'].items():
            i, count = int(bucket), row['finished']
            if i < 0 or str(i) != bucket or type(count) is not int or count < 0:
                raise ValueError('Invalid Create interval')
            finished += count
            if not correct:
                failures[i] = failures.get(i, 0) + count
            elif i < seconds * 10:
                timely += count
            else:
                late += count
        if type(group['count']) is not int or finished != group['count']:
            raise ValueError('Incomplete Create intervals')
    failed = sum(failures.values())
    if (timely != lane['successfulInWindow'] or late != lane['successfulAfterWindow']
            or timely + late != lane['successful'] or failed != lane['failed']):
        raise ValueError('Create completions disagree with the issuer')

    required = required_creates(seconds, target)
    possible = timely + late + failed
    lost = 0 if possible < required else ''
    closed = 0
    for i, count in sorted(failures.items()):
        if i >= seconds * 10:
            break
        closed += count
        if lost == '' and possible - closed < required:
            lost = (i + 1) * 100
    if lost == '' and timely < required:
        lost = seconds * 1000
    return dict(create_failed_before_close=closed, create_target_lost_by_ms=lost)


def birth_bounds(samples, start, proof, finishes):
    """Map each native query to safe issuer edges with 1 ms guards."""
    bins = len(finishes) - 1
    extra = proof['allBooks'] - proof['fresh']
    lower = [0] * (bins + 1)
    upper = None
    total, previous = 0, samples[0]['time']
    fields = ('started', 'read', 'through', 'born', 'total')
    if previous > start or samples[0].get('publication'):
        return None
    for sample in samples[1:]:
        p = sample.get('publication') or {}
        if any(p.get(k) is None for k in fields):
            return None
        if (any(type(p[k]) is not int for k in fields)
                or not previous <= sample['time'] <= p['started'] <= p['read'] <= p['through']
                or (sample.get('cost') is not None and p['through'] > sample['time'] + sample['cost'])
                or p['born'] < 0 or total + p['born'] != p['total']):
            raise ValueError('Inconsistent birth observations')
        total, previous = p['total'], p['through']
        before = min(bins, max(0, (p['started'] - start - 1) // 100))
        if total < finishes[before]:
            raise ValueError('Fewer births than completed Creates')
        if before == bins and upper is None:
            upper = total
        after = max(0, (p['read'] - start) // 100 + 1)
        if after <= bins:
            lower[after] = max(0, total - extra)
    if upper is None:
        return None
    if total != proof['allBooks']:
        raise ValueError('Birth observations disagree with the census')
    return lower, upper


def create_suffix(lane, steps, proof, samples, start, target):
    """Bound commits of scheduled 201s in [edge, close) after create_window checks finishes.

    Count commits at native visibility. Suppose an earlier query saw six
    births with up to two extras and five 201s had finished by the edge.
    At least max(6 - 2, 5) had committed. If a query after close sees eight
    births, allow up to three more commits even with only two more timely
    replies. A late 201 can have committed before close.

    If service in every suffix can grow at most by 1/(1-f), unchanged
    issuer starts require f >= 1 - upper/need wherever need is positive.
    At 100% no finite multiplier suffices. This cannot price moved starts.
    """
    seconds = proof['seconds']
    required = required_creates(seconds, target)
    if proof.get('fresh') is None:
        return {}
    if (type(start) is not int or type(seconds) is not int or not 0 < seconds <= 120 or required <= 0
            or type(proof['fresh']) is not int or proof['fresh'] != lane['successful']
            or type(proof['allBooks']) is not int or proof['allBooks'] < proof['fresh']):
        raise ValueError('Invalid Create window or birth counts')
    bins = seconds * 10
    starts, winners, finishes = ([0] * bins for _ in range(3))
    for key, group in steps.items():
        if not key.startswith('create/'):
            continue
        issued = done = 0
        intervals = group['intervals100ms']
        for bucket in sorted(intervals, key=int):
            i, row = int(bucket), intervals[bucket]
            if row.get('started') is None:
                return {}
            if type(row['started']) is not int or row['started'] < 0 or start + 100 * i > samples[-1]['time']:
                raise ValueError('Invalid Create start interval')
            issued += row['started']
            done += row['finished']
            if done > issued:
                raise ValueError('Create finished before issuance')
            if i < bins:
                starts[i] += row['started']
                if key == 'create/201//true':
                    winners[i] += row['started']
                    finishes[i] += row['finished']
        if issued != group['count']:
            raise ValueError('Incomplete Create starts')
    starts, winners, finishes = (list(accumulate(col, initial=0)) for col in (starts, winners, finishes))
    if required > starts[bins]:
        return {}  # Even instantaneous service could not meet this target.
    bounds = birth_bounds(samples, start, proof, finishes)
    if bounds is None:
        return {}
    lower, census = bounds
    upper = min(winners[bins], census)

    # Count every earlier start as a possible success. Compare exact ratios
    # before rounding, keeping the earliest edge on a tie.
    edge, need, available = 0, required, upper
    prior = 0
    for i in range(bins + 1):
        prior = max(prior, finishes[i], lower[i])
        if prior > min(winners[i], upper):
            raise ValueError('Create starts and birth observations disagree')
        n, u = required - starts[i], upper - prior
        if n > 0 and u * need < available * n:
            edge, need, available = i, n, u
    return dict(create_suffix_start_ms=edge * 100, create_suffix_required_commits=need,
                create_suffix_commit_upper=available,
                create_suffix_min_compression_pct=round(100 * max(0, need - available) / need, 6))


class Offer(NamedTuple):
    start: int
    finish: int
    incarnation: int
    arm: dict
    cpu: dict
    seats: int
    placement: str
    settings: tuple
    reads: tuple
    issue: str
    window: dict


def measured_offer(name, path, target):
    start, arm = score(name, path)
    proof, report = read(path / 'proof.json'), read(path / 'report.json')
    usage = read(path / 'samples.json')
    finish = usage[-1]['time']
    _, _, cpu = service(usage, start, finish)
    placements = {(p['mode'], p['primary'], p['publisher'], p['hz']) if p else None
                  for p in (sample.get('placement') for sample in usage)}
    if len(placements) != 1:
        raise ValueError('Changing or incomplete CPU placement')
    placement = placements.pop()
    if placement:
        role_service(usage, start, finish, cpu)
    if proof['placement'] != 'subjects':
        raise ValueError('Read controls require a separate Create executor')
    lane = next(x for x in proof['admission'] if x['placement'] == 'create')
    seats = lane['permits']
    if proof['poolPolicy'] == 'separate':
        # httpWriteSessions caps active originals at the local write pool.
        seats = min(seats, lane['connections'] // 4)
    if not proof.get('run') or proof['run'] != report.get('runIncarnation'):
        raise ValueError('Unmatched issuer run')

    # A late read still consumes CPU. Require the same completed work by lane,
    # including both pages and the linked Detail in each Search visit.
    mixed = arm['profile'] == 'book-journey'
    mix = dict(subject=15, search=3)
    if mixed:
        mix['create'] = 2
    reference = proof.get('referenceSha256')
    detail = report['bookJourney'].get('standaloneDetailReferenceSha256')
    settings = (placement, reference, detail, report['actorAndSubjectSha256'], report['accounts'],
                'cost' in usage[0],
                *(proof[k] for k in ('seconds', 'admission', 'settings', 'poolPolicy',
                                      'statements', 'workerSessions', 'relationSessions')))
    reads = tuple(report['operations'][lane]['successful'] for lane in ('subject', 'search'))
    issue = ''
    if not reference or not detail or reference != report['bookJourney']['fixtureSha256'] or not all(
            report[k] for k in ('detailBodyChecked', 'searchOrderChecked', 'searchExhaustionChecked')):
        issue = 'unverified reference'
    elif report['mixPer20Arrivals'] != mix:
        issue = 'different read mix'
    elif arm['wrong'] or arm['missed'] or report['unfinished'] or not arm['drained'] or not arm['stable']:
        issue = 'incomplete offer or drain'
    elif any(report['operations'][lane]['failed'] for lane in ('subject', 'search')):
        issue = 'failed reads'
    elif not mixed and (arm['births'] or proof['status'] != 0):
        issue = 'invalid read control'
    # Keep older captures priceable without inventing missing clocks.
    window = dict(create_failed_before_close='', create_target_lost_by_ms='', create_suffix_start_ms='',
                  create_suffix_required_commits='', create_suffix_commit_upper='', create_suffix_min_compression_pct='')
    if mixed and not issue and (path / 'steps.json').is_file():
        lane, steps = report['operations']['create'], read(path / 'steps.json')
        window.update(create_window(lane, steps, arm['seconds'], target))
        window.update(create_suffix(lane, steps, proof, usage, start, target))
    return Offer(start, finish, int(proof['run'], 16), arm, cpu, seats,
                 placement[0] if placement else 'unknown', settings, reads, issue, window)


def controlled_budgets(name, paths, target):
    """Keep both flanking estimates. Cold starts and earlier writes can move the read price."""
    if not math.isfinite(target) or target <= 0:
        raise ValueError('Provide a positive target creates/s')
    offers = sorted((measured_offer(name, path, target) for path in paths), key=lambda p: p.start)
    if len(offers) < 3 or [p.arm['profile'] for p in offers] != (
            ['book-reads'] + ['book-journey'] * (len(offers) - 2) + ['book-reads']):
        raise ValueError('Expected a read control before and after the mixed offers')
    if any(a.finish >= b.start for a, b in zip(offers, offers[1:])):
        raise ValueError('Overlapping controls or offers')
    if any(b.incarnation != a.incarnation + 1 for a, b in zip(offers, offers[1:])):
        raise ValueError('Missing or reordered offers')
    for number, mixed in enumerate(offers[1:-1], 1):
        for index in (0, len(offers) - 1):
            control = offers[index]
            reason = mixed.issue or control.issue
            if not reason and (mixed.settings != control.settings or mixed.reads != control.reads
                               or control.arm['rate'] * 10 != mixed.arm['rate'] * 9):
                reason = 'different inputs, admission or completed reads'
            cores = control.cpu['total'] / (control.arm['seconds'] * 1_000_000)
            price = creation_budget(mixed.arm, mixed.cpu, cores, mixed.seats, target)
            if reason:
                price.update(save_cpu_ms_per_target='', save_cpu_s_at_current='', pg_cut_min_pct='', unpriced=reason)
            yield number, dict(series=name, control=index, placement=mixed.placement,
                               control_late=control.arm['late'], failed=mixed.arm['failed'],
                               late=mixed.arm['late'], **mixed.window, **price)


def main(inputs):
    writer = None
    budget = None
    target = None
    if inputs[:1] == ['--read-controls']:
        if len(inputs) < 3:
            raise ValueError('Expected --read-controls TARGET_CREATES series=PATH')
        target, inputs = float(inputs[1]), inputs[2:]
    elif inputs[:1] == ['--budget']:
        if len(inputs) < 5:
            raise ValueError('Expected --budget READ_CORES WRITER_SLOTS TARGET_CREATES series=PATH')
        budget = float(inputs[1]), int(inputs[2]), float(inputs[3])
        inputs = inputs[4:]
    resources = inputs[:1] == ['--pressure']
    placement = inputs[:1] == ['--placement']
    wal = inputs[:1] == ['--wal']
    if (budget or target is not None) and (resources or placement or wal):
        raise ValueError('Choose one cost report')
    if wal and len(inputs) < 2:
        raise ValueError('Expected --wal series=PATH')
    for arg in inputs[int(resources or placement or wal):]:
        name, directory = arg.split('=', 1)
        paths = [p.parent for p in Path(directory).glob('book-*/proof.json')]
        if not paths:
            raise ValueError('No finished arms in ' + name)
        if target is not None:
            rows = controlled_budgets(name, paths, target)
        elif wal:
            rows = enumerate(wal_series(name, paths))
        else:
            arms = sorted(reduce_arm(name, path, resources, placement, budget) for path in paths)
            rows = ((number, costs) for number, (_, costs) in enumerate(arms))
        for number, costs in rows:
            row = dict(arm=number, **costs)
            if writer is None:
                writer = csv.DictWriter(sys.stdout, row.keys(), lineterminator='\n')
                writer.writeheader()
            writer.writerow(row)


if __name__ == '__main__':
    main(sys.argv[1:])
