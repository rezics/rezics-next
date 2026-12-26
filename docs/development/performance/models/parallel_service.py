"""Measure signed command costs, conflicts and rank reuse from current listener observations."""
import csv
import math
import sys
from collections import Counter
from pathlib import Path

from window_service import read, score


def writer_intervals(trace, listeners, start, seconds, sites=None):
    """Charge complete visits starting in this window, including returned failures and tail work."""
    count = Counter()
    output = {i: Counter() for i in range(1, listeners + 1)}
    if len(set(trace['fields'])) != len(trace['fields']):
        raise ValueError('Duplicate visit field')
    if sites is not None and 'conflicts' not in trace['fields']:
        raise ValueError('Missing foreground conflict evidence')
    for values in trace['rows']:
        row = dict(zip(trace['fields'], values, strict=True))
        listener = row['listener']
        if listener not in output:
            raise ValueError('Unidentified writer listener')
        count[listener] += 1
        if not start <= row['at'] < start + seconds * 1000:
            continue
        costs = output[listener]
        if row['kind'] != 'birth':
            if row['kind'] in ('detail', 'linked'):
                costs['detail'] += row['data']
            elif row['kind'] in ('first', 'next', 'rank', 'probe'):
                costs['search'] += row['data']
            else:
                costs['unassigned'] += row['data']
            continue
        command = row.get('command')
        if not command:
            raise ValueError('Missing command price')
        phases = command['phases_ms']
        if (not all(math.isfinite(ms) and ms >= 0 for ms in phases.values()) or
                not math.isclose(sum(phases.values()), command['elapsed_ms'], abs_tol=0.01)):
            raise ValueError('Unbalanced writer phases')
        costs['visits'] += 1
        costs['retries'] += row['retries']
        costs['data'] += row['data']
        costs['normal'] += row['normal']
        costs['bearer'] += row['bearer']
        if sites is not None:
            count_sites = 0
            occupied_ms = 0
            for key, charge in (row['conflicts'] or {}).items():
                reason, site = key.split('/')
                ms, n = charge['data'], charge['count']
                if (reason not in ('concurrent', 'dependency', 'unknown') or
                        site not in ('freshness', 'access', 'identity', 'sources', 'semantic', 'commit',
                                     'opening', 'facts', 'roles', 'fence', 'other') or
                        not math.isfinite(ms) or ms < 0 or type(n) is not int or n <= 0):
                    raise ValueError('Invalid writer conflict evidence')
                count_sites += n
                occupied_ms += ms
                tag = row['status'], reason, site
                sites[tag, 'count'] += n
                sites[tag, 'data'] += ms
            if count_sites != row['retries'] or occupied_ms > row['data'] + 0.001 * (1 + count_sites):
                raise ValueError('Unreconciled writer conflict count or price')
        if row['status'] == 201:
            costs['created'] += 1
            kind = 'retried' if row['retries'] else 'clean'
            costs[kind] += 1
            costs[kind + '_data'] += row['data']
            costs['paid'] += row['data']
            costs['elapsed'] += row['elapsed']
            costs['queued'] += row['queued']
            costs['sql'] += row['sqlBusy']
            costs.update(phases)
        elif row.get('rejection'):
            costs['refused'] += 1
        else:
            costs['other'] += 1
    expected = [dict(listener=i, rows=count[i]) for i in output]
    if expected != [{k: s[k] for k in ('listener', 'rows')} for s in trace['listeners']]:
        raise ValueError('Incomplete listener group')
    return output


def scheduler_interval(points, start, stop):
    if not points or stop <= start:
        raise ValueError('Missing serving thread samples')
    for i, row in enumerate(points):
        if (len(row) != 4 or any(type(n) is not int or n < 0 for n in row)
                or (i and any(value < previous for value, previous in zip(row, points[i-1])))):
            raise ValueError('Reset or malformed serving thread counters')
    a, b = [min(points, key=lambda p: abs(p[0] - boundary)) for boundary in (start, stop)]
    span = b[0] - a[0]
    if span <= 0 or max(abs(a[0] - start), abs(b[0] - stop)) > 1500:
        raise ValueError('Missing serving thread interval')
    cpu, wait = [(b[i] - a[i]) / 1e6 for i in (1, 2)]
    if cpu > span + 10:
        raise ValueError('More CPU than a single serving thread')
    return dict(start_error=a[0] - start, end_error=b[0] - stop, span_ms=span, cpu_ms=round(cpu, 3),
                busy=round(cpu / span, 5), runqueue_ms=round(wait, 3) if wait else '', slices=b[3] - a[3])


def schedulers(series, path):
    trace = read(path / 'visits.json')
    arms = sorted(score(series, p.parent) for p in path.glob('book-*/proof.json'))
    timeline = {l['listener']: l['scheduler'] for l in trace['listeners']}
    if not arms or len(timeline) != len(trace['listeners']):
        raise ValueError('Missing offers or duplicate schedulers')
    for number, (start, arm) in enumerate(arms):
        if set(timeline) != set(range(1, arm['listeners'] + 1)):
            raise ValueError('Incomplete serving thread inventory')
        stop = start + arm['seconds'] * 1000
        roles = {listener: Counter() for listener in timeline}
        for values in trace['rows']:
            r = dict(zip(trace['fields'], values, strict=True))
            if start <= r['at'] < stop:
                roles[r['listener']][r['kind']] += 1
        for listener, points in timeline.items():
            counts = roles[listener]
            columns = {k: counts[k] for k in ('detail', 'linked', 'first', 'next', 'rank', 'probe', 'birth')}
            yield dict(series=series, arm=number, rate=arm['rate'], seconds=arm['seconds'], listener=listener,
                       **columns, other=sum(counts.values()) - sum(columns.values()),
                       **scheduler_interval(points, start, stop))


def listeners(series, path, conflicts=False):
    trace = read(path / 'visits.json')
    arms = sorted(score(series, p.parent) for p in path.glob('book-*/proof.json'))
    if not arms:
        raise ValueError('No native arms')
    for number, (start, arm) in enumerate(arms):
        seconds = arm['seconds']
        sites = Counter() if conflicts else None
        observations = writer_intervals(trace, arm['listeners'], start, seconds, sites)
        if sites is not None:
            for tag in sorted({key[0] for key in sites}):
                status, reason, site = tag
                yield dict(series=series, arm=number, rate=arm['rate'], births=arm['births'], status=status,
                           reason=reason, site=site, count=sites[tag, 'count'], data_ms=round(sites[tag, 'data'], 3))
            continue
        for listener, costs in observations.items():
            yield dict(series=series, arm=number, rate=arm['rate'], seconds=seconds, listener=listener,
                       **{key: costs[key] for key in ('visits', 'created', 'refused', 'other', 'retries')},
                       **{key: costs[key] for key in ('clean', 'retried')},
                       **{key + '_ms': round(costs[key + '_data'] / costs[key], 3) if costs[key] else None
                          for key in ('clean', 'retried')},
                       **{key + '_slots': round(costs[key] / (1000 * seconds), 4)
                          for key in ('data', 'detail', 'search', 'unassigned', 'normal', 'bearer')},
                       **{key + '_ms': round(costs[key] / costs['created'], 3) if costs['created'] else None
                          for key in ('elapsed', 'queued', 'sql', 'paid', 'before_command', 'gate_wait',
                                      'transaction_pool_wait', 'access_prepare', 'time_mint', 'transaction_body',
                                      'commit', 'contention_pause', 'retry_admission')})


def rank_statements(before, after):
    """PostgreSQL service for the complete read-only disclosure statement."""
    if before['info'] != after['info'] or after['info']['stats_reset'] is None:
        raise ValueError('Evicted or reset statement prices')
    totals = Counter()
    for side, sign in ((before, -1), (after, 1)):
        for q in side['queries']:
            if q.get('operation') == 'book-rank' and q['toplevel']:
                for key in ('calls', 'planning', 'execution', 'hits', 'custom', 'generic'):
                    totals[key] += sign * q[key]
    if any(not math.isfinite(n) or n < 0 for n in totals.values()):
        raise ValueError('Invalid statement delta')
    return totals


def price_rank_interval(before, after):
    """An eviction invalidates the PG bill, not the independent listener clock."""
    start, stop = before['info'], after['info']
    if (start['stats_reset'] == stop['stats_reset'] and start['stats_reset'] is not None and
            int(stop['dealloc']) > int(start['dealloc'])):
        return 'evicted', None
    return 'complete', rank_statements(before, after)


def handoff(demand, service_ms, max_wait=20, width=8):
    """Replay an optimistic common slot per listener at the frozen paid mean.

    No access, replacement, abandonment or queue eligibility can be inferred
    from timestamps. An idle slot starts at once. Busy demand may meet only
    before its own dispatch. The newest grant may overlap a slow predecessor.
    """
    if not math.isfinite(service_ms) or service_ms <= 0 or max_wait < 0 or width < 1:
        raise ValueError('Invalid handoff budget')
    count, waits = 0, []
    for lane in demand.values():
        times = sorted(lane)
        first, free = 0, 0
        while first < len(times):
            start = times[first]
            close = max(start, min(start + max_wait, free))
            stop = first + 1
            while stop < min(len(times), first + width) and times[stop] <= close:
                stop += 1
            if stop - first == width:
                close = times[stop - 1]
            count += 1
            waits.extend(close - t for t in times[first:stop])
            first, free = stop, close + service_ms
    if not waits:
        raise ValueError('Missing handoff demand')
    return count, sum(waits) / len(waits), sorted(waits)[math.ceil(0.95 * len(waits)) - 1]


def rank_prices(series, path, controls=None):
    trace = read(path / 'visits.json')
    if len(set(trace['fields'])) != len(trace['fields']):
        raise ValueError('Duplicate visit field')
    rows = [dict(zip(trace['fields'], values, strict=True)) for values in trace['rows']]
    arms = sorted((score(series, p.parent), p.parent) for p in path.glob('book-*/proof.json'))
    for ordinal, ((start, arm), directory) in enumerate(arms):
        costs = Counter()
        demand = {}
        stop = start + arm['seconds'] * 1000
        for r in rows:
            if not start <= r['at'] < stop or r['kind'] not in ('first', 'next', 'rank', 'probe'):
                continue
            reused = any(step.endswith('/session_reused') for step in (r['decisions'] or []))
            lane = 'warm' if reused else 'remaining'
            if reused:
                demand.setdefault(r['listener'], []).append(r['at'])
                sizes = r['rankRoster'] or []
                if not sizes or any(type(n) is not int or not 1 <= n <= 8 for n in sizes):
                    raise ValueError('Missing or invalid size of reused rank group')
                costs['reuse_checks'] += len(sizes)
                costs['weighted_groups'] += sum(1 / n for n in sizes)
                costs['single_checks'] += sizes.count(1)
            costs[lane] += 1
            costs[lane + '_paid'] += int(r['data'] > 0)
            costs[lane + '_data'] += r['data']
            costs[lane + '_calls'] += r['calls']
            costs[lane + '_normal'] += r['normal']
            costs[lane + '_grants'] += sum(n for key, n in (r['grants'] or {}).items() if key.startswith('normal/'))
            for decision in r['decisions'] or ():
                if decision == 'book_rank/first/pit_opened':
                    costs['opened'] += 1
                if decision == 'book_rank/next/session_sealed':
                    costs['sealed'] += 1
            clock = r['rankClock']
            if clock:
                if (not 0 < clock['calls'] <= r['calls'] or clock['elapsed'] < 0
                        or clock['elapsed'] > r['sqlSum'] + 0.001 * (1 + clock['calls'])):
                    raise ValueError('Rank charge outside observed statements')
                costs.update(clock)
        if not costs['warm']:
            continue
        if controls is not None:
            if not costs['warm_paid']:
                raise ValueError('Missing warm payment')
            price = costs['warm_data'] / costs['warm_paid']
            reference = controls.setdefault((arm['rate'], arm['seconds'], arm['listeners']),
                                            (series, demand, price))
            if reference[0] == series and reference[1] is not demand:
                raise ValueError('Ambiguous baseline at this offer')
            record = cross_handoff(demand, price, reference[1], reference[2])
            yield dict(series=series, arm=ordinal, rate=arm['rate'], seconds=arm['seconds'],
                       baseline=reference[0], warm=costs['warm'], paid=costs['warm_paid'],
                       **record, **{k: round(costs[k], 3)
                                    for k in ('reuse_checks', 'single_checks', 'weighted_groups')})
            continue
        pg_state, pg = 'unmeasured', None
        if arm['statements']:
            pg_state, pg = price_rank_interval(*(read(directory / ('tables-' + name + '.json'))['statements']
                                                 for name in ('before', 'drained')))
        forecast = None
        if costs['warm_paid']:
            forecast = handoff(demand, costs['warm_data'] / costs['warm_paid'])
        yield dict(series=series, arm=ordinal, rate=arm['rate'], seconds=arm['seconds'],
                   **{k: costs[k] for k in ('warm', 'warm_paid', 'warm_calls', 'remaining', 'remaining_paid',
                                            'remaining_calls')},
                   **{k + '_slots': round(costs[k + '_data'] / (1000 * arm['seconds']), 5)
                      for k in ('warm', 'remaining')},
                   **{k + '_permits': round(costs[k + '_normal'] / (1000 * arm['seconds']), 5)
                      for k in ('warm', 'remaining')},
                   **{k: costs[k] for k in ('warm_grants', 'remaining_grants', 'opened', 'sealed')},
                   **{k: round(costs[k], 3)
                      for k in ('calls', 'elapsed', 'afterSample')},
                   **{k: round(forecast[i], 3) if forecast else ''
                      for i, k in enumerate(('model_groups', 'model_wait_ms', 'model_p95_ms'))},
                   pg_state=pg_state, **{'pg_' + k: round(pg[k], 3) if pg else ''
                      for k in ('calls', 'planning', 'execution', 'hits', 'custom', 'generic')})


def cross_handoff(demand, price, earlier, previous):
    if set(earlier) != set(demand):
        raise ValueError('Different listener placements')
    def groups(arrivals, duration):
        return handoff(arrivals, duration)[0]
    return dict(previous_ms=round(previous, 4), current_ms=round(price, 4),
                earlier_previous=groups(earlier, previous), current_previous=groups(demand, previous),
                earlier_current=groups(earlier, price), current_current=groups(demand, price))


def main(mode, inputs):
    controls = {}
    reduce = {'schedulers': schedulers, 'handoffs': lambda s, p: rank_prices(s, p, controls),
              'listeners': listeners, 'conflicts': lambda s, p: listeners(s, p, True), 'ranks': rank_prices}[mode]
    writer = None
    for arg in inputs:
        series, path = arg.split('=', 1)
        for row in reduce(series, Path(path)):
            if writer is None:
                writer = csv.DictWriter(sys.stdout, row.keys(), lineterminator='\n')
                writer.writeheader()
            writer.writerow(row)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2:])
