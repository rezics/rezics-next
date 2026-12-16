"""Reconcile the mixed capacity and public discovery ledgers by original offer.

Report historical windows meeting all three floors, then the subset with
positive evidence for every gate. Hosts, datasets and versions stay separate.
A successful window says nothing about neighbouring windows in that series.
"""
from collections import Counter
import csv
from pathlib import Path
import re
import sys


def read(table):
    with Path(__file__).with_name(table + '.csv').open(newline='') as f:
        yield from csv.DictReader(f)


def qualified(window, probe):
    """An indexed original can still fail a public lookup.

    >>> row = dict(native_join='1', drained='1', stable='1', failed='0', wrong='0', missed='0',
    ...            unconfirmed='0', both_15='1002', births='1002', mix_lower='1000')
    >>> observation = dict(status='0', rejected='0', probe_acks='1', lost_after_ack='0', both_found='1')
    >>> qualified(row, observation), qualified(row, None)
    (True, False)
    >>> qualified(row, dict(observation, both_found='0', lost_after_ack='1'))
    False
    >>> qualified(dict(row, mix_lower='999.99'), observation)
    False
    """
    return bool(probe and float(window['mix_lower'] or 0) >= 1000
                and all(window[k] == '1' for k in ('native_join', 'drained', 'stable'))
                and all(window[k] == '0' for k in ('failed', 'wrong', 'missed', 'unconfirmed'))
                and window['both_15'] == window['births']
                and all(probe[k] == '0' for k in ('status', 'rejected', 'lost_after_ack'))
                and int(probe['probe_acks']) > 0 and probe['probe_acks'] == probe['both_found'])


def offers(windows, probes):
    by_offer = {}
    for p in probes:
        key = p['series'], int(p['arm'])
        if key in by_offer:
            raise ValueError(f'Duplicate probe ledger for {key}')
        by_offer[key] = p
    sequence = Counter()
    for w in windows:
        name = w['series']
        key = name, sequence[name]
        sequence[name] += 1  # Include flanking write and read controls in the arm index.
        p = by_offer.pop(key, None)
        if p and (w['profile'] != 'book-journey' or w['failed'] != p['scheduled_failures']
                  or any(w[k] != p[k] for k in ('missed', 'births', 'both_15'))):
            raise ValueError(f'Mismatched visit ledger for {key}')
        if w['profile'] != 'book-journey' or int(w['rate']) < 1000:
            continue
        label = re.search(r'([ABC])\d*$', name)
        if not label:
            raise ValueError(f'Unknown host for {name}')
        yield label[1], key, w, p
    if by_offer:
        raise ValueError(f'Orphaned probes for {list(by_offer)}')


def pg_change(a, b):
    """Split the change in database CPU/s into activity and cost per transaction.

    At four transactions/s for two cores, then three per second for three
    cores, fewer transactions account for -0.75 cores. Their higher average
    cost accounts for +1.75. The decomposition includes transaction mix.

    >>> a = dict(offer_ms='1000', offer_xact_commit='3', offer_xact_rollback='1', offer_postgres_cores='2')
    >>> b = dict(a, offer_ms='2000', offer_xact_commit='5', offer_postgres_cores='3')
    >>> pg_change(a, b), pg_change(b, a)
    ((-0.75, 1.75), (0.75, -1.75))
    """
    def price(row):
        rate = (int(row['offer_xact_commit']) + int(row['offer_xact_rollback'])) * 1000 / int(row['offer_ms'])
        return rate, float(row['offer_postgres_cores']) / rate

    q0, p0 = price(a)
    q1, p1 = price(b)
    return (q1 - q0) * (p1 + p0) / 2, (p1 - p0) * (q1 + q0) / 2


def deployment(name):
    """Join a complete live series in offer order, including the opening."""
    windows = read('window_service')
    trials = [(h, k[1], w, p) for h, k, w, p in offers(windows, read('public_discovery')) if k[0] == name]
    costs = [r for r in read('publication_cpu') if r['series'] == name]
    limits = [r for r in read('shared_cpu') if r['series'] == name and r['phase'] == 'offer']
    if len(trials) != 3:
        raise ValueError(f'Expected three live offers for {name}')
    if len({(c['primary_mask'], c['publisher_mask']) for c in costs}) != 1:
        raise ValueError(f'Changed placement within {name}')
    for index, ((host, arm, w, p), c, limit) in enumerate(zip(trials, costs, limits, strict=True)):
        if (arm != index or str(arm) != limit['arm'] or limit['births'] != w['births']
                or any(w[k] != c[k] for k in w.keys() & c.keys())
                or w['seconds'] != '90' or w['rate'] != '1010'):
            raise ValueError(f'Unmatched live placement {name} offer {arm}')
        masks = [frozenset(map(int, c[f'{role}_mask'].split(','))) for role in ('primary', 'publisher')]
        cpus = masks[0] | masks[1]
        if len(cpus) != int(c['cpu_count']) or min(cpus) < 0:
            raise ValueError(f'Inconsistent CPU set in {name}')
        fixed = (host, cpus, limit['shared_quota_us'], limit['period_us'])
        yield fixed, c, w, qualified(w, p)


def compare(first, second):
    """Compare the same logical CPUs and bandwidth on one host.

    The operator must also verify the revision, population and service
    configuration from the deployment records.
    """
    a, b = (list(deployment(n)) for n in (first, second))
    if len({row[0] for row in a + b}) != 1:
        raise ValueError('Changed host, processors or CPU limit')
    for name, rows in ((first, a), (second, b)):
        print(name, 'qualified', sum(r[3] for r in rows), '/', len(rows),
              'failed', sum(int(r[2]['failed']) for r in rows))
    print('offer ΔCreate/s Δtotal ΔPG_activity ΔPG_mean_cost ΔAPI Δworker Δengine Δother_app Δresidual')
    for i, ((_, x, w, _), (_, y, v, _)) in enumerate(zip(a, b, strict=True)):
        def change(role):
            key = f'offer_{role}_cores'
            return float(y[key]) - float(x[key])

        delta = [float(v['create_rps']) - float(w['create_rps']), change('total'), *pg_change(x, y)]
        delta.extend(change(role) for role in ('api', 'worker', 'engine', 'other_app', 'residual'))
        if abs(sum(delta[2:]) - delta[1]) > 0.0005:
            raise ValueError('Unreconciled CPU service')
        print(i, *(f'{x:+.4f}' for x in delta))


if __name__ == '__main__':
    if sys.argv[1:2] == ['--placement']:
        compare(*sys.argv[2:])
        sys.exit(0)
    totals = {h: Counter() for h in 'ABC'}
    for host, (series, arm), w, p in offers(read('window_service'), read('public_discovery')):
        c = totals[host]
        c['offered'] += 1
        c['floors'] += float(w['http_mix'] or 0) >= 1000
        if qualified(w, p):
            c['complete'] += 1
            c['originals'] += int(w['births'])
            c['public'] += int(p['probe_acks'])
            print(host, series, arm, w['seconds'], w['subject_rps'], w['search_rps'], w['create_rps'],
                  w['late'], w['both_15'], p['both_found'])
    for host, c in totals.items():
        print(host, *(f'{k}={c[k]}' for k in ('offered', 'floors', 'complete', 'originals', 'public')))
