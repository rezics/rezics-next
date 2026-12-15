"""Price signed writer phases against checked-out service and concurrent background demand."""
import csv
import math
import re
import sys
from pathlib import Path

from capacity_service import interval, pressure, service
from listener_overlap import visits
from window_service import read, score

PHASES = ('time_mint', 'access_prepare', 'transaction_body', 'commit')
SHAPES = {
    ('WITH', ('semantic.create_subject_and_revision',),
     ('core.receipt', 'semantic.subject', 'semantic.account_agent_subject', 'semantic.identity_epoch_mapping')): 'open',
    ('WITH', (), ('access.resource_initialization', 'access.resource_role_grant')): 'grants',
    ('SELECT', ('semantic.initialize_identity_birth',), ()): 'identity',
    ('SELECT', ('semantic.write_initial_book_body',), ()): 'facts',
    ('WITH', (), ('semantic.subject_page_publication', 'semantic.subject_page_change',
                  'semantic.subject_page_component', 'semantic.subject_page_dependency')): 'page',
    ('WITH', (), ('core.record_history_source_set', 'semantic.record_source_set',
                  'core.record_history_source_set_copy', 'core.history_locator')): 'sources',
    ('SET', (), ()): 'set',
}


def statement_family(q):
    return SHAPES.get((q['verb'], tuple(q['procedures']), tuple(q['relations'])))


def statements(start, end, classify=statement_family):
    """Combine matching shapes only after differencing each top-level counter.

    >>> statements({'info': {'dealloc': 0}}, {'info': {'dealloc': 1}})
    ('changed', {})
    >>> head = dict(info={'stats_reset': 2}, queries=[])
    >>> item = dict(toplevel=True, verb='SET', procedures=[], relations=[], userid=0,
    ...             calls=3, planning=0, execution=7)
    >>> tail = dict(head, queries=[dict(item, id=n) for n in range(2)])
    >>> statements(head, tail)[1]['set']
    (6, 14)
    >>> statements(tail, head)
    Traceback (most recent call last):
        ...
    ValueError: Lost top-level counter
    """
    if start['info'] != end['info'] or end['info']['stats_reset'] is None:
        return 'changed', {}

    def counters(snapshot):
        rows = {}
        for q in snapshot['queries']:
            if q['toplevel']:
                key = q['id'], q['userid']
                if key in rows:
                    raise ValueError('Duplicate top-level counter')
                rows[key] = q
        return rows

    before, after = counters(start), counters(end)
    if before.keys() - after.keys():
        raise ValueError('Lost top-level counter')
    charges = {}
    for key, q in after.items():
        family = classify(q)
        if family is None:
            continue
        previous = before.get(key, {})
        delta = [q[k] - previous.get(k, 0) for k in ('calls', 'planning', 'execution')]
        if any(n < 0 or not math.isfinite(n) for n in delta):
            raise ValueError('Counter went backwards')
        calls, cost = charges.get(family, (0, 0))
        charges[family] = calls + delta[0], cost + delta[1] + delta[2]
    return 'stable', charges


def clean(v):
    """A committed retry can have a successful final SQL wave.

    >>> v = dict(status=201, retries=0, deadlocks=0, command={'contention_retries': 0})
    >>> clean(v), clean(dict(v, status=503)), clean(dict(v, command={'contention_retries': 1}))
    (True, False, False)
    """
    return v['status'] == 201 and v['retries'] == v['deadlocks'] == v['command']['contention_retries'] == 0


def birth(v):
    c = v['command']
    if (any(type(n) is not int or n < 0 for n in
            (v['retries'], v['deadlocks'], v['unsettled'], c['contention_retries'])) or
            any(not math.isfinite(n) or n < 0 for n in
                (v['sqlBusy'], v['sqlSum'], c['elapsed_ms'], *c['phases_ms'].values())) or
            abs(c['elapsed_ms'] - sum(c['phases_ms'].values())) > .001 or
            clean(v) and (v['unsettled'] or v['sqlBusy'] > min(v['data'], v['sqlSum']) + .001)):
        raise ValueError('Incomplete writer timing')
    return v


def observe(series, root):
    if not re.fullmatch('[A-Za-z][A-Za-z0-9_-]*', series):
        raise ValueError('Use an anonymous series label')
    arms = sorted((*score(series, p.parent), p.parent) for p in root.glob('book-*/proof.json'))
    if len({a['listeners'] for _, a, _ in arms}) != 1:
        raise ValueError('Require one listener group')
    trace = read(root / 'visits.json')
    visits(trace, arms[0][1]['listeners'])
    rows = [birth(dict(zip(trace['fields'], r, strict=True))) for r in trace['rows']
            if r[trace['fields'].index('kind')] == 'birth']
    for arm, (start, a, path) in enumerate(arms):
        if arm and arms[arm - 1][0] + 1000 * arms[arm - 1][1]['seconds'] > start:
            raise ValueError('Overlapping offers')
        if a['profile'] not in ('create-only', 'book-journey'):
            continue
        if a['seconds'] < 8 or a['seconds'] % 4 or not a['durable_acks']:
            raise ValueError('Need four equal intervals and timely acknowledgements')
        samples = read(path / 'samples.json')
        width = a['seconds'] // 4
        for offset, seconds in [(0, a['seconds']), (0, width), (3 * width, width)]:
            full = seconds == a['seconds']
            begin = start + offset * 1000
            close = begin + seconds * 1000
            writers = [v for v in rows if begin <= v['at'] < close]
            new = [v for v in writers if clean(v)]
            if not new:
                raise ValueError('No unretried successes')
            lo, hi, _ = interval(samples, begin, close)
            errors, span, cpu = service(samples, begin, close)
            status, pg = ('off' if full else 'interval'), {}
            if full and a['statements']:
                status, pg = statements(*(read(path / f'tables-{t}.json')['statements']
                                          for t in ('before', 'drained')))
            out = dict(series=series, arm=arm, rate=a['rate'], offset=offset, seconds=seconds,
                       visits=len(writers), created=sum(v['status'] == 201 for v in writers),
                       unfinished=sum(v['unsettled'] > 0 for v in writers), clean=len(new),
                       clean24=sum(v['calls'] == 24 for v in new),
                       timely=a['durable_acks'] if full else '', joined=a['ack_both_lower'] if full else '')
            for key in ('data', 'sqlBusy', 'sqlSum', *PHASES):
                def value(v):
                    return v['command']['phases_ms'][key] if key in PHASES else v[key]
                out['clean_' + key] = round(sum(map(value, new)) / len(new), 3)
                # QueryIntervals clips the union at response and omits
                # individual unfinished awaits from the summed durations.
                complete = full and (key != 'sqlSum' or not out['unfinished'])
                out['per_ack_' + key] = round(sum(map(value, writers)) / a['durable_acks'], 3) if complete else ''
            pending = []
            for point in samples[lo:hi + 1]:
                lanes = ('links', 'page', 'effects', 'subject', 'discovery')
                queues = [q for q in point['queues'] if q['lane'] in lanes]
                if (len(queues) != len(lanes) or len({q['lane'] for q in queues}) != len(lanes) or
                        any(type(q['pending']) is not int or q['pending'] < 0 for q in queues)):
                    raise ValueError('Missing relay pressure')
                pending.append(sum(q['pending'] for q in queues))
            out.update(start_error_ms=errors[0], end_error_ms=errors[1],
                       listener_cores=round(10 * (samples[hi]['ticks'] - samples[lo]['ticks']) / span, 3),
                       pg_cores=round(cpu['postgres'] / (1000 * span), 3),
                       total_cores=round(cpu['total'] / (1000 * span), 3),
                       cpu_some_pct=pressure(samples, begin, close)['cpu_some_pct'],
                       dispatch_pending=max(pending), statements=status)
            for key in SHAPES.values():
                pair = pg.get(key)
                out[key + '_calls'] = pair[0] if pair else ''
                out[key + '_ms'] = round(pair[1], 3) if pair else ''
            yield out


if __name__ == '__main__':
    result = []
    for arg in sys.argv[1:]:
        label, directory = arg.split('=', 1)
        result.extend(observe(label, Path(directory)))
    if not result or len({(r['series'], r['arm'], r['offset'], r['seconds']) for r in result}) != len(result):
        raise ValueError('Supply distinct label=directory arguments')
    writer = csv.DictWriter(sys.stdout, result[0], lineterminator='\n')
    writer.writeheader()
    writer.writerows(result)
