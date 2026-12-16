"""What must disappear per new contribution at unchanged total CPU?

Read only the checked-in capacity, public observation, grant and paid flight
ledgers. A receipt, a physical original and a complete offer are distinct.
Price actual first use separately. This sensitivity cannot pass an offer.
"""
import csv
from math import isfinite
import sys

from mixed_floors import offers, qualified, read


def budget(row, places, target):
    """Retain the whole bill, including late work, retries and both workers.

    At five timely originals for six requested, moving work between the writer
    and a receiver cannot make up the missing CPU at the original price.

    >>> r = dict(seconds=1, timely=5, births=6, held_ms=600, total_cpu_ms=1000,
    ...          create_pg_ms=150, pub_pg_ms=50, rel_pg_ms=40, install_cpu_ms=80,
    ...          install_wait_ms=40, install_elapsed_ms=125)
    >>> b = budget(r, 1, 6)
    >>> b['paid_gap'], b['cpu_gap'], b['cpu_room']
    (0, 8.0, 40.0)
    >>> budget(dict(r, pub_pg_ms=70, create_pg_ms=130), 1, 6)['cpu_gap']
    8.0
    >>> budget(dict(r, timely=7), 1, 6)
    Traceback (most recent call last):
        ...
    ValueError: Inconsistent work or service
    """
    seconds, replies, physical = row['seconds'], row['timely'], row['births']
    work = row['create_pg_ms'] + row['pub_pg_ms'] + row['rel_pg_ms']
    held, total = row['held_ms'], row['total_cpu_ms']
    install, wait, elapsed = (row['install_' + k + '_ms'] for k in ('cpu', 'wait', 'elapsed'))
    if not (0 < replies <= physical and 0 < seconds and 0 < places and 0 < target
            and 0 < install <= row['create_pg_ms'] <= work <= total
            and wait >= 0 and install + wait <= elapsed <= held):
        raise ValueError('Inconsistent work or service')
    required = seconds * target
    paid_gap = max(0, held / replies - 1000 * places / target)
    # Freeze the rest at its observed total. Also show the cost of charging
    # the entire remainder per timely receipt, including unchanged reads.
    return dict(
        writer_per_birth=row['create_pg_ms'] / physical,
        receiver_per_birth=(work - row['create_pg_ms']) / physical,
        cpu_price=work / replies, cpu_room=work / required, cpu_gap=max(0, work / replies - work / required),
        all_scaled_gap=max(0, total / replies - total / required), remainder_cores=(total - work) / seconds / 1000,
        paid=held / replies, paid_room=1000 * places / target, paid_gap=paid_gap,
        install_price=install / replies, install_span=elapsed / replies,
        # Different assumptions about what remains when installation shrinks.
        fraction_cpu=paid_gap * replies / install,
        fraction_half_wait=paid_gap * replies / (install + wait / 2),
        fraction_span=paid_gap * replies / elapsed,
    )


def replacement(row, prices, *, coverage=.9, recovery=.5, attempts=1.03):
    """Maximum PG CPU per attempt for the combined opening and installation.

    Keep every interrupted opening in the bill. Do not count a wait recovered
    as CPU saved. A replacement that cannot fit even for free has negative room.

    >>> r = dict(births=10, timely=8, openings=13, installs=12, writer_cpu_ms=160,
    ...          opening_cpu_ms=20, install_cpu_ms=100, opening_wait_ms=40,
    ...          install_wait_ms=80)
    >>> p = dict(paid_gap=9, cpu_gap=5)
    >>> b = replacement(r, p, coverage=1, attempts=1)
    >>> b['required'], b['limit'], b['same_retries']
    (6.0, 7.2, 6.0)
    >>> replacement(r, p, coverage=.25)['limit'] < 0
    True
    >>> replacement(r, p, coverage=1, recovery=1)['required']
    5
    >>> replacement(r, p, attempts=.9)
    Traceback (most recent call last):
        ...
    ValueError: Invalid replacement assumptions
    """
    if not (0 < coverage <= 1 and 0 <= recovery <= 1 and 1 <= attempts < float('inf')):
        raise ValueError('Invalid replacement assumptions')
    b, t = row['births'], row['timely']
    n = row['installs']
    p = row['opening_cpu_ms'] + row['install_cpu_ms']
    q = row['opening_wait_ms'] + row['install_wait_ms']
    if not (0 < t <= b <= n <= row['openings'] and 0 < p <= row['writer_cpu_ms'] and q >= 0):
        raise ValueError('Inconsistent opening and installation')
    required = max(prices['cpu_gap'], prices['paid_gap'] / (1 + recovery * q / p))
    available = p - required * t / coverage
    return dict(install_equivalent=p / n, affected_per_reply=p / t, ready_per_reply=q / t,
                required=required, per_birth=available / b, same_retries=available / n,
                limit=available / (attempts * b))


def by_offer(rows):
    result = {}
    for row in rows:
        key = row['series'], int(row['arm'])
        if key in result:
            raise ValueError(f'Duplicate charge for {key}')
        result[key] = row
    return result


def report():
    costs = by_offer(read('cohort_service'))
    grants = by_offer(read('writer_grants'))
    for host, key, visit, probe in offers(read('window_service'), read('public_discovery')):
        if key not in costs:
            continue
        charge = costs.pop(key)
        plan = grants[key]
        if (not probe or visit['rate'] != '1010' or plan['width'] != plan['funded']
                or any(visit[k] != charge[k] for k in ('births', 'both_15', 'failed', 'missed', 'seconds', 'late'))
                or visit['durable_acks'] != charge['timely']
                or any(probe[k] != charge[k] for k in ('probe_acks', 'both_found', 'rejected'))
                or any(plan[k] != charge[k] for k in ('timely', 'grants', 'held_ms', 'births', 'conflicts'))):
            raise ValueError(f'Mismatched charges for {key}')
        cost = {k: float(v) for k, v in charge.items() if k != 'series'}
        if not all(isfinite(x) and x >= 0 for k, x in cost.items() if k != 'start_error_ms'):
            raise ValueError(f'Invalid counters for {key}')
        interrupted = sum(int(charge[k + '_lost']) for k in ('create', 'rel', 'pub'))
        yield host, key, visit, probe, cost, interrupted, int(plan['funded'])
    if costs:
        raise ValueError(f'Unmatched costs for {list(costs)}')


if __name__ == '__main__':
    table = None
    for host, (label, arm), window, probe, row, lost, places in report():
        for rate in (100, 101):
            prices = budget(row, places, rate)
            bounds = dict.fromkeys(('install_equivalent', 'affected_per_reply', 'ready_per_reply',
                                   'required', 'per_birth', 'same_retries', 'limit'))
            if not lost:
                bounds = replacement(row, prices)
            line = dict(series=label, arm=arm, first=int(arm == 0), interrupted=lost,
                        passed=int(qualified(window, probe)), births=window['births'],
                        timely=window['durable_acks'], target=rate,
                        **{k: round(v, 4) if v is not None else None for k, v in (prices | bounds).items()})
            if table is None:
                table = csv.DictWriter(sys.stdout, line, lineterminator='\n')
                table.writeheader()
            table.writerow(line)
