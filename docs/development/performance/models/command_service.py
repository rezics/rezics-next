"""Charge observed PostgreSQL service and all creator permits through stable drain.

Use label=directory for each ordinary or instrumented build with private client
observations. Keep raw millisecond totals so a paired read arm is subtracted
before dividing by the number of physical originals. Never add these nested
charges to the machine totals.
"""
import csv
import json
import math
import sys
from collections import Counter
from pathlib import Path

from window_service import read, score


def family(role, name):
    """One price per uninterrupted group, including concurrent submissions.

    >>> family('create', 'local/set|access.resource_initialization+semantic.revision|other')
    'install'
    >>> key = 'core.receipt+semantic.subject+semantic.account_agent_subject+semantic.identity_epoch_mapping'
    >>> family('create', 'local/' + key + '|semantic.subject+semantic.revision+semantic.record_source_set')
    'opening'
    >>> family('create', 'local/' + key)
    'writer'
    >>> family('rel', 'subject/search.subject_birth_launch')
    'subject'
    >>> family('pub', 'local/other')
    'shared'
    """
    lane, key = name.split('/', 1)
    if role == 'create':
        if key.startswith('set|access.resource_initialization+semantic.revision'):
            return 'install'
        # Adding core.* to the four-name observer displaces the function
        # name. Require the paired Source installation in that encoding.
        if 'semantic.create_subject_and_revision' in key or key.startswith(
            'core.receipt+semantic.subject+semantic.account_agent_subject+semantic.identity_epoch_mapping'
            '|semantic.subject+semantic.revision+semantic.record_source_set'
        ):
            return 'opening'
        return 'writer'
    if role in ('entry', 'search'):
        return role
    if role in ('rel', 'pub'):
        return lane if lane in ('subject', 'discovery') else 'shared'
    raise ValueError('Unknown listener')


def writer_counter(name, cpu, wait, elapsed):
    """Keep account checks separate even when their raw counter looks plausible.

    The first account call on a previously idle connection can absorb a
    runnable increment longer than its entire observation. Do not clip it
    or charge it to the command. Preserve the raw bill and its support.

    >>> writer_counter('local/access.account', 420000, 128000000000, 3.4)
    'account'
    >>> writer_counter('local/access.account', 420000, 150000, 3.4)
    'account'
    >>> writer_counter('local/set', 420000, 3000000, 3.4)
    Traceback (most recent call last):
        ...
    ValueError: Unpriced writer scheduling interval
    """
    if cpu > elapsed * 1e6:
        raise ValueError('Unpriced writer CPU interval')
    if name == 'local/access.account':
        return 'account'
    if cpu + wait > elapsed * 1e6:
        raise ValueError('Unpriced writer scheduling interval')
    return 'writer'


def permits(observations, births):
    """Use the quiet interval between offers to include setup births.

    >>> permits([dict(opened=3,closed=3,fresh=2,permitMs=32,aborts=1)], 2)
    (3, 1, 32)
    >>> permits([dict(opened=3,closed=2,fresh=2,permitMs=32,aborts=1)], 2)
    Traceback (most recent call last):
        ...
    ValueError: Writer permits do not reconcile
    """
    c = Counter()
    for row in observations:
        c.update(row)
    if (c['opened'] != c['closed'] or c['closed'] < births or c['fresh'] != births or
            not 0 <= c['permitMs'] < math.inf):
        raise ValueError('Writer permits do not reconcile')
    return c['opened'], c['aborts'], round(c['permitMs'], 3)


def pressure(samples, start, seconds):
    """Pressure covers adjacent in-offer snapshots, separately from drain."""
    window = [s for s in samples if start <= s['time'] < start + seconds * 1000]
    if len(window) < 2:
        raise ValueError('Missing in-offer interval')
    first, last = window[0], window[-1]

    def difference(*keys):
        a, b = first, last
        for k in keys:
            a, b = a[k], b[k]
        if b < a:
            raise ValueError('Resource counter reset')
        return b - a

    dt = difference('time') * 1000
    if not 0 < dt <= seconds * 1e6:
        raise ValueError('Invalid sample times')
    return dict(inside_ms=int(dt / 1000), inside_cores=round(difference('cpuUs', 'total') / dt, 4),
                **{k + '_pressure': round(100 * difference('resources', 'stallUs', k, 'some') / dt, 3)
                   for k in ('cpu', 'memory', 'io')},
                throttle=difference('resources', 'scheduling', 'nr_throttled'),
                major_faults=difference('resources', 'total', 'pgmajfault'),
                refaults=difference('resources', 'total', 'workingset_refault_file'))


def measure(label, root):
    arms = sorted((*score(label, p.parent), p.parent) for p in root.glob('book-*/proof.json'))
    bins = [row for f in sorted(root.glob('cost-*.ndjson'))
            for row in map(json.loads, f.read_text(encoding='utf-8').splitlines())]
    if (not arms or any('setup' in b for b in bins) or
            {b['role'] for b in bins} != {'entry', 'create', 'search', 'pub', 'rel'}):
        raise ValueError('Missing cost observations')
    last = 0
    for i, (start, arm, path) in enumerate(arms):
        samples = read(path / 'samples.json')
        first = min(samples, key=lambda s: abs(s['time'] - start))
        lo, hi = first['time'], samples[-1]['time']
        if not last < lo < hi or not arm['stable'] or not arm['drained']:
            raise ValueError('Overlapping or incomplete observations')
        opened, aborts, held = permits(
            (b['counts'] for b in bins if b['role'] == 'create' and last < b['time'] <= hi),
            arm['births'])
        last = hi
        bill, counts = Counter(), Counter()
        for b in bins:
            if not lo < b['time'] <= hi:
                continue
            counts.update(b['counts'])
            for name, (groups, sends, cpu, wait, _, elapsed) in b['rows']:
                if not (sends >= groups > 0 and min(cpu, wait, elapsed) >= 0):
                    raise ValueError('Invalid query group')
                category = family(b['role'], name)
                bill[category] += cpu
                bill['groups'] += groups
                bill['sends'] += sends
                if b['role'] == 'create':
                    kind = writer_counter(name, cpu, wait, elapsed)
                    bill[kind + '_wait'] += wait
                    if kind == 'account':
                        bill['account_elapsed'] += elapsed
                        bill['account_overruns'] += int(cpu + wait > elapsed * 1e6)
                    bill['flight_ms'] += elapsed
        if any(counts[k] for k in ('extra', 'lost', 'unmatched', 'missed')):
            raise ValueError('Missing backend or invalid observation')
        # A socket can close before the final ReadyForQuery. Keep its service
        # in the machine counters. Never supply a complete phase split for it.
        interrupted = Counter()
        for b in bins:
            if lo < b['time'] <= hi and b['counts'].get('gone'):
                interrupted[b['role']] += b['counts']['gone']
        missing = set()
        for role in interrupted:
            if role == 'create':
                missing.update(('writer', 'install', 'opening'))
            elif role in ('pub', 'rel'):
                missing.update(('shared', 'discovery', 'subject'))
            else:
                missing.add(role)
        def charge(key):
            return round((samples[-1]['cpuUs'][key] - first['cpuUs'][key]) / 1000, 3)
        categories = ['install', 'opening', 'writer', 'entry', 'search', 'subject', 'discovery', 'shared']
        yield dict(series=label, arm=i, profile=arm['profile'], seconds=arm['seconds'],
                   start_error=lo-start, drain_ms=hi-start-arm['seconds']*1000,
                   births=arm['births'], both=arm['both_15'], timely=arm['create_rps'],
                   failed=arm['failed'], missed=arm['missed'], opened=opened, aborts=aborts,
                   held_ms=held, completed_groups=bill['groups'], sends_in_groups=bill['sends'],
                   interrupted=sum(interrupted.values()), partial=' '.join(sorted(interrupted)),
                   total_ms=charge('total'), app_ms=charge('application'), pg_ms=charge('postgres'),
                   outside_ms=round(counts['outsideNs']/1e6, 3),
                   **{k+'_ms': '' if k in missing else round(bill[k]/1e6, 3) for k in categories},
                   writer_wait_ms='' if 'writer' in missing else round(bill['writer_wait']/1e6, 3),
                   account_raw_wait_ms='' if 'writer' in missing else round(bill['account_wait']/1e6, 3),
                   account_elapsed_ms='' if 'writer' in missing else round(bill['account_elapsed'], 3),
                   account_overruns=bill['account_overruns'],
                   flight_ms='' if 'writer' in missing else round(bill['flight_ms'], 3),
                   **pressure(samples, start, arm['seconds']))


if __name__ == '__main__':
    output = None
    for arg in sys.argv[1:]:
        label, source = arg.split('=', 1)
        for row in measure(label, Path(source)):
            if output is None:
                output = csv.DictWriter(sys.stdout, row, lineterminator='\n')
                output.writeheader()
            output.writerow(row)
