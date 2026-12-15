"""Reduce closed signed command trials or open relay occupancy, keeping each clock explicit."""
import csv
import json
import math
import sys
from collections import Counter
from pathlib import Path

from publication_work import publisher, snapshots
from window_service import read, score

WIDTHS = (1, 2, 4, 8)
MODES = ('expanded', 'envelope')
STATES = ('active', 'page', 'transport', 'ready', 'visibility', 'readmit')


def command_trials(series, records):
    """Reject a partial reversal, mixed populations or unsupported charge boundaries."""
    expected = [(i, w, m) for i, widths in enumerate((WIDTHS, WIDTHS[::-1]))
                for w in widths for m in (MODES[::-1] if i else MODES)]
    if [(r['round'], r['width'], r['mode']) for r in records] != expected:
        raise ValueError('Missing, duplicate or misordered trial')
    if len({(r['count'], r.get('background', 0), 'cpuUs' in r) for r in records}) != 1:
        raise ValueError('Unequal trial controls')
    for r in records:
        n = r['committed']
        service = r.get('cpuUs', {})
        if (n <= 0 or n + r['failed'] != r['count'] or r['elapsedMs'] <= 0
                or any(r[k] < 0 for k in ('retries', 'failed', 'wal', 'p50', 'p95'))
                or r['p95'] < r['p50'] or ('cpuUs' in r and set(service) != {'total', 'application', 'postgres'})
                or any(v < 0 or not math.isfinite(v) for v in (*service.values(), *r['phaseMs'].values()))):
            raise ValueError('Invalid command measurements')
        row = dict(series=series, background=r.get('background', 0), mode=r['mode'], width=r['width'],
                   order=r['round'], attempted=r['count'], committed=n, failed=r['failed'], retries=r['retries'],
                   elapsed_ms=round(r['elapsedMs'], 3), committed_s=round(1000 * n / r['elapsedMs'], 3),
                   p50=round(r['p50'], 3), p95=round(r['p95'], 3), wal=r['wal'])
        for metric in ('total', 'application', 'postgres'):
            row[metric + '_cpu_ms'] = round(service[metric] / 1000, 3) if service else ''
        row.update({k + '_ms': round(v, 3) for k, v in r['phaseMs'].items()})
        yield row


def command(series, path):
    with path.open(encoding='utf-8') as raw:
        lines = list(raw)
    if not any(l.startswith('test/performance/creation-model.test.ts: PASS') for l in lines):
        raise ValueError('Unconfirmed native trial')
    prefix = 'Creation model '
    yield from command_trials(series, [json.loads(l[len(prefix):]) for l in lines if l.startswith(prefix)])


def occupied(points, start, end):
    """Each sample integrates the preceding interval, including unfinished waits."""
    a, b = [min(range(len(points)), key=lambda i: abs(points[i]['time'] - t)) for t in (start, end)]
    left, right = points[a]['time'], points[b]['time']
    if a >= b or max(abs(left - start), abs(right - end)) > 2100:
        raise ValueError('Unobserved relay interval')
    totals = Counter()
    for before, sample in zip(points[a:b], points[a+1:b+1]):
        duration = sample['time'] - before['time']
        values = sample['grants']
        if duration <= 0 or before['grants'].keys() - values.keys():
            raise ValueError('Lost relay interval')
        for key, row in values.items():
            owner, state = key.split('/')
            if owner not in ('subject', 'discovery', 'semantic_links', 'semantic_subject_page_publication'):
                owner = 'other'
            k = owner, state
            prev = before['grants'].get(key, {}).get('count', 0)
            if (state not in STATES or row['ms'] < 0 or not math.isfinite(row['ms'])
                    or not 0 <= row['count'] <= row['peak'] or not 0 <= prev <= row['peak']
                    or row['entered'] < 0 or row['peak'] > prev + row['entered']):
                raise ValueError('Invalid relay state transition')
            totals[k] += row['ms']
    if not totals:
        raise ValueError('No relay observations')
    for owner in sorted({owner for owner, _ in totals}):
        row = dict(owner=owner, start_error_ms=left-start, end_error_ms=right-end, span_ms=right-left)
        row.update({state: round(totals[owner, state] / (right - left), 5) for state in STATES})
        yield row


def relay(series, path):
    points = snapshots(path / 'publisher.ndjson')
    arms = sorted((score(series, p.parent), p.parent) for p in path.glob('book-*/proof.json'))
    if not arms:
        raise ValueError('No native arms')
    for number, ((start, arm), directory) in enumerate(arms):
        if arm['relation_sessions']:
            raise ValueError('Incomplete grant coverage for a separate relation executor')
        close = start + arm['seconds'] * 1000
        last = read(directory / 'samples.json')[-1]['time']
        for period, stop in (('offer', close), ('through', last)):
            for row in occupied(points, start, stop):
                yield dict(series=series, arm=number, rate=arm['rate'], profile=arm['profile'], period=period, **row)


def grant_bill(arm, rows, worker_ms):
    """Gross worker demand per committed original, including failed attempts.

    The two slot estimates assume unchanged service times at 100/s. Retain
    costs for incomplete arms but refuse to extrapolate their censored work.
    """
    births = arm['births']
    if arm['profile'] != 'create-only' or births <= 0 or arm['relation_sessions']:
        raise ValueError('Require positive isolated writes with complete worker scope')
    owners = {r['owner'] for r in rows}
    if (len(owners) != len(rows) or len({r['span_ms'] for r in rows}) != 1 or
            not {'subject', 'discovery', 'semantic_links', 'semantic_subject_page_publication'} <= owners):
        raise ValueError('Incomplete or duplicated worker charges')
    costs = {r['owner']: (r['active'] + r['page']) * r['span_ms'] / births for r in rows}
    if not all(math.isfinite(x) and x >= 0 for x in [*costs.values(), worker_ms]):
        raise ValueError('Invalid worker demand')
    all_ms = sum(costs.values())
    pair = costs['semantic_links'] + costs['semantic_subject_page_publication']
    complete = bool(arm['drained'] and arm['stable'])
    return dict(births=births, complete=int(complete), sampled_ms=rows[0]['span_ms'],
                grant_ms=round(all_ms, 3), subject_ms=round(costs['subject'], 3),
                discovery_ms=round(costs['discovery'], 3), pair_ms=round(pair, 3),
                worker_cpu_ms=round(worker_ms / births, 3),
                grants_100=round(all_ms / 10, 3) if complete else '',
                pair_100=round(pair / 10, 3) if complete else '')


def budgets(series, path):
    points = snapshots(path / 'publisher.ndjson')
    arms = sorted((score(series, p.parent), p.parent) for p in path.glob('book-*/proof.json'))
    if not arms:
        raise ValueError('No native arms')
    for number, ((start, arm), directory) in enumerate(arms):
        if arm['profile'] != 'create-only':
            continue
        last = read(directory / 'samples.json')[-1]['time']
        charges = list(occupied(points, start, last))
        worker = publisher(points, start, last)
        yield dict(series=series, arm=number, rate=arm['rate'], worker_sessions=arm['worker_sessions'],
                   **grant_bill(arm, charges, worker['worker_cpu_ms']))


def access_counts(snapshot, name):
    """Never interpret an absent or ambiguous counter as zero accesses."""
    table, = [t for t in snapshot['tables'] if t['schemaname'] + '.' + t['relname'] == name]
    return {k: int(table[k]) for k in ('seq_scan', 'seq_tup_read', 'idx_scan', 'idx_tup_fetch')}


def probes(series, path):
    arms = sorted((score(series, p.parent), p.parent) for p in path.glob('book-*/proof.json'))
    if not arms:
        raise ValueError('No native arms')
    for number, ((_, arm), directory) in enumerate(arms):
        opening, closing = [read(directory / ('tables-' + phase + '.json')) for phase in ('before', 'drained')]
        for name in ('semantic.subject', 'search.discovery_copy', 'core.partition', 'core.consumer_checkpoint'):
            a, b = (access_counts(s, name) for s in (opening, closing))
            if any(a[k] < 0 or b[k] < a[k] for k in a):
                raise ValueError('Table counters reset')
            yield dict(series=series, arm=number, rate=arm['rate'], profile=arm['profile'],
                       births=arm['births'], drained=arm['drained'], relation=name,
                       **{k: b[k] - a[k] for k in a})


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
                if 'rankRoster' in trace['fields']:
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
            clock = r.get('rankClock')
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
                       **record, **{k: round(costs[k], 3) if 'rankRoster' in trace['fields'] else ''
                                    for k in ('reuse_checks', 'single_checks', 'weighted_groups')})
            continue
        pg_state, pg = 'unmeasured', None
        if arm['statements'] and 'rankClock' in trace['fields']:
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
                   **{k: round(costs[k], 3) if 'rankClock' in trace['fields'] else ''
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
    reduce = {'commands': command, 'relays': relay, 'budgets': budgets, 'probes': probes, 'schedulers': schedulers,
              'handoffs': lambda s, p: rank_prices(s, p, controls),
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
