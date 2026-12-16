"""Reconcile the mixed capacity and public discovery ledgers by original offer.

Report historical windows meeting all three floors, then the subset with
positive evidence for every gate. Hosts, datasets and versions stay separate.
A successful window says nothing about neighbouring windows in that series.
"""
from collections import Counter
import csv
from pathlib import Path
import re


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


if __name__ == '__main__':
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
