"""Price completed PG flights alongside the whole check, including interrupted work.

Use the same label=directory arguments as writer_grants.py. Charge the
offer and its drain once. A reader group can serve several visitors.
"""
import csv
import json
import sys
from collections import Counter
from pathlib import Path

from capacity_service import best_rate, interval, pressure, service
from command_service import family, writer_counter
from creation_frontier import reference
from public_discovery import visible
from window_service import read, score
from writer_grants import measure as grants

PUBLIC_RANK = ('local/core.partition+semantic.discovery_book_bound_request_parent'
               '+semantic.definition_activation+semantic.public_filter_privacy_head')


def cohort(counts, key, gather):
    """Check the actual group setting against the assignment.

    >>> cohort(Counter({'rank.roots': 2, 'rank.members': 5}), 'rank', 0)
    {'rank_groups': 2, 'rank_members': 5}
    >>> cohort(Counter({'rank.roots': 2, 'rank.members': 5}), 'rank', 1)
    Traceback (most recent call last):
        ...
    ValueError: Inconsistent reader groups
    """
    n, members = counts[key + '.roots'], counts[key + '.members']
    if not 0 < n <= members or counts[key + '.gathered'] != n * gather:
        raise ValueError('Inconsistent reader groups')
    return {key + '_groups': n, key + '_members': members}


def completed(rows, gather):
    counts, bill = Counter(), Counter()
    for b in rows:
        role = b['role']
        counts.update(b['counts'])
        bill[role + '_lost'] += b['counts'].get('gone', 0)
        for name, (n, sends, cpu, wait, _, ms) in b['rows']:
            if not (sends >= n > 0 and min(cpu, wait, ms) >= 0):
                raise ValueError('Invalid PG flight')
            bill[role + '_ms'] += cpu / 1e6
            if role == 'search' and name == PUBLIC_RANK:
                if sends != n:
                    raise ValueError('Multiple submissions in a public rank check')
                bill.update(renewals=n, renewal_cpu=cpu / 1e6, renewal_wait=wait / 1e6)
            if role != 'create' or writer_counter(name, cpu, wait, ms) == 'account':
                continue
            if name == 'local/access.account+access.erasure':
                bill.update(rate_checks=n, rate_cpu=cpu / 1e6)
            bill.update(writer_cpu=cpu / 1e6, writer_wait=wait / 1e6, writer_elapsed=ms)
            part = family(role, name)
            if part == 'opening':
                bill.update(openings=n, opening_cpu=cpu / 1e6, opening_wait=wait / 1e6, opening_elapsed=ms)
            if part == 'install':
                bill.update(installs=n, install_cpu=cpu / 1e6, install_wait=wait / 1e6, install_elapsed=ms)
            if name == 'local/commit':
                bill['commit_elapsed'] += ms
    if any(counts[k] for k in ('extra', 'lost', 'unmatched', 'missed')):
        raise ValueError('Incomplete flight observation')
    out = dict(installs=bill['installs'])
    for role in ('create', 'entry', 'search', 'pub', 'rel'):
        out[role + '_lost'] = bill[role + '_lost']
        out[role + '_pg_ms'] = round(bill[role + '_ms'], 3)
    for key in ('detail', 'rank'):
        out.update(cohort(counts, key, gather))
    for k in ('writer_cpu', 'writer_wait', 'writer_elapsed', 'install_cpu',
              'install_wait', 'install_elapsed', 'commit_elapsed',
              'opening_cpu', 'opening_wait', 'opening_elapsed'):
        out[k + '_ms'] = round(bill[k], 3)
    out['openings'] = bill['openings']
    out.update(renewals=bill['renewals'], renewal_cpu_ms=round(bill['renewal_cpu'], 3),
               renewal_wait_ms=round(bill['renewal_wait'], 3))
    # The roster is counted before opening and member preparation. It can
    # expire before submitting any closing read. Lost contacts include other
    # statements and cannot tell us which groups reached this point.
    if not 0 < out['renewals'] <= out['rank_groups']:
        raise ValueError('Invalid number of completed public rank checks')
    out.update(rate_checks=bill['rate_checks'], rate_cpu_ms=round(bill['rate_cpu'], 3))
    return out


def measure(label, root):
    source = root / 'data'
    arms = sorted((*score(label, f.parent), f.parent) for f in source.glob('book-*/proof.json'))
    bins = [json.loads(line) for f in sorted(source.glob('cost-*.ndjson')) for line in f.read_text().splitlines()]
    funding = list(grants(label, root))
    if [g['gather'] for g in funding] not in ([0, 1, 0, 0, 1], [0, 0, 1, 1, 0]):
        raise ValueError('Missing opening or reversal')
    for g, (start, a, path) in zip(funding, arms, strict=True):
        if (g['width'] != 6 or a['profile'] != 'book-journey' or a['rate'] != 1010 or a['wrong']
                or not 0 < g['timely'] <= g['births']):
            raise ValueError('Unmatched mixed offer')
        trace = read(path / 'samples.json')
        end = start + 1000 * g['seconds']
        lo, hi, _ = interval(trace, start, end)
        finish = trace[-1]['time']
        errors, _, cpu = service(trace, start, finish)
        b = completed((r for r in bins if trace[lo]['time'] < r['time'] <= finish), g['gather'])
        _, duration, active = service(trace, start, end)
        flights = sum(v[2] for r in bins if trace[lo]['time'] < r['time'] <= trace[hi]['time']
                      and r['role'] in ('create', 'pub', 'rel') for _, v in r['rows']) / 1e6
        if not 0 < flights <= active['postgres'] / 1000:
            raise ValueError('Invalid active PG charge')
        b.update(active_ms=duration, active_cpu_ms=round(active['total'] / 1000, 3),
                 active_creation_pg_ms=round(flights, 3), best_15_cores=round(best_rate(trace[lo:hi + 1], 15), 6))
        if b['create_lost'] != g['interrupted'] or finish < end:
            raise ValueError('Different writer or drain interval')
        public = visible(label, path)[1]
        ops = read(path / 'report.json')['operations']
        row = {k: g[k] for k in ('series', 'arm', 'gather', 'seconds', 'grants', 'conflicts', 'fresh',
                                 'births', 'both_15', 'timely', 'held_ms', 'ms_per_timely')}
        row.update({k: a[k] for k in ('failed', 'late', 'missed')})
        row.update({k: public[k] for k in ('probe_acks', 'both_found', 'rejected')})
        row.update({k + '_timely': ops[k]['successfulInWindow'] for k in ('subject', 'search')})
        timely = row['subject_timely'] + row['search_timely'] + g['timely']
        row.update(timely_visits=timely, cpu_ms_per_visit=round(cpu['total'] / 1000 / timely, 4),
                   start_error_ms=errors[0], drain_ms=finish - end,
                   arithmetic_ms=reference(trace[lo:hi + 1])['cpu_median_ms'],
                   cpu_some_pct=pressure(trace, start, end)['cpu_some_pct'])
        row.update({k + '_cpu_ms': v / 1000 for k, v in cpu.items()})
        yield dict(row, **b)


if __name__ == '__main__':
    writer = None
    for arg in sys.argv[1:]:
        label, directory = arg.split('=', 1)
        for row in measure(label, Path(directory)):
            if writer is None:
                writer = csv.DictWriter(sys.stdout, row, lineterminator='\n')
                writer.writeheader()
            writer.writerow(row)
