"""Count client-visible creation outcomes and occupied issuer places.

Use the final forty scheduled seconds (or all of a shorter offer). Compare
complete two-second intervals to the maximum original-writer waiting places.
An HTTP result alone cannot locate an individual delay or an admission stage.
"""
import csv
import sys
from collections import Counter
from pathlib import Path

from visit_balance import measure
from window_service import read


def residence(start, end, bins):
    """Use overlap in ms, including time of visits that cross either cut.

    >>> residence(0, 20, {'0': {'finished': 1, 'busyMs': 50}, '20': {'finished': 2, 'busyMs': 80}})
    (1, 1, 1, 0.025)
    """
    if not 0 <= start < end or (end - start) % 20:
        raise ValueError('Need whole two-second intervals')
    closed = Counter()
    busy = 0
    for slot, part in bins.items():
        t = int(slot)
        if start <= t < end:
            closed[(t - start) // 20] += part['finished']
            busy += part['busyMs']
    counts = [closed[k] for k in range((end - start) // 20)]
    return sum(counts), min(counts), max(counts), round(busy / (100 * (end - start)), 3)


def count(label, path):
    start, arm = measure(label, path)
    proof = read(path / 'proof.json')
    if proof.get('placement') != 'subjects' or 'admission' not in proof:
        raise ValueError('Need the Subject allocation on the serving host')
    lane = proof['admission'][-1]
    hi = arm['seconds'] * 10
    lo = max(0, hi - 400)
    row = dict(series=label, profile=arm['profile'], seconds=arm['seconds'], tail=(hi-lo)//10,
               grants=lane['permits'], max_waiters=lane['queue']//2)
    steps = read(path / 'steps.json')
    groups = {
        'ok': 'create/201//true',
        'deadline': 'create/503/deadline_exceeded/false',
        'overload': 'create/503/overloaded/false',
        'retry': 'create/503/transaction_retry_exhausted/false',
    }
    if any(k.startswith('create/') and k not in groups.values() for k in steps):
        raise ValueError('Unaccounted original outcome')
    for name, key in groups.items():
        value = steps.get(key, {})
        bins = value.get('intervals100ms', {})
        if sum(b['busyMs'] for b in bins.values()) != value.get('totalMs', 0):
            raise ValueError('Lost issuer time')
        n, low, high, places = residence(lo, hi, bins)
        row[name] = n
        row[name + '_places'] = places
        if name == 'deadline':
            row.update(min_per_2s=low, max_per_2s=high)
    return start, row


if __name__ == '__main__':
    writer = None
    for item in sys.argv[1:]:
        label, root = item.split('=', 1)
        rows = sorted(count(label, p.parent) for p in Path(root).glob('book-*/proof.json'))
        if not rows:
            raise ValueError(f'No offers for {label}')
        for i, (_, row) in enumerate(rows):
            record = dict(arm=i, **row)
            if writer is None:
                writer = csv.DictWriter(sys.stdout, record, lineterminator='\n')
                writer.writeheader()
            writer.writerow(record)
