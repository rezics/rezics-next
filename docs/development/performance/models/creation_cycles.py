"""Price the WAL emitted by the whole private cluster during a signed offer.

Use the two sampled endpoints nearest the offer clocks. A physical creation
is a denominator, not an attribution to its transaction. Historical samples
without the checkpointer and image counters cannot price either component.
"""
import csv
import math
import sys
from pathlib import Path

from capacity_service import interval
from window_service import read, score

SETTINGS = ('compression', 'max_wal', 'buffers', 'timeout', 'target', 'delay', 'io_clock')
COUNTERS = ('timed', 'requested', 'done', 'write_ms', 'sync_ms', 'written', 'fpi', 'fpi_bytes',
            'wal_records', 'full', 'lsn')


def increments(samples, key):
    elapsed = key.endswith('_ms')
    raw = [r[key] for r in samples]
    if not elapsed and any(type(x) is not int and not (isinstance(x, str) and x.isdecimal()) for x in raw):
        raise ValueError(f'Invalid count {key}')
    values = list(map(float if elapsed else int, raw))
    if (not values or any(not math.isfinite(x) or x < 0 for x in values)
            or any(a > b for a, b in zip(values, values[1:]))):
        raise ValueError(f'Invalid or decreasing {key}')
    difference = values[-1] - values[0]
    return round(difference, 3) if elapsed else difference


def pressure(points, births):
    """Do not derive a checkpoint count from a configured soft limit.

    >>> pressure([dict(cluster_wal_bytes='12'), dict(cluster_wal_bytes='24')], 3)['bytes_per_birth']
    4.0
    >>> pressure([dict(cluster_wal_bytes=0), dict(cluster_wal_bytes=1000)], 0)['bytes_per_birth'] is None
    True
    >>> pressure([dict(cluster_wal_bytes=4), dict(cluster_wal_bytes=1)], 1)
    Traceback (most recent call last):
    ...
    ValueError: Invalid or decreasing cluster_wal_bytes
    """
    volume = increments(points, 'cluster_wal_bytes')
    cycles = [p['cycle'] for p in points if 'cycle' in p]
    row = dict(wal_bytes=volume, bytes_per_birth=round(volume / births, 3) if births else None,
               **dict.fromkeys((*SETTINGS, *COUNTERS, 'image_pct', 'other_bytes_per_birth')))
    if not cycles:
        return row
    if len(cycles) != len(points):
        raise ValueError('Missing checkpointer sample')
    for key in (*SETTINGS, 'c_epoch', 'w_epoch'):
        if len({s[key] for s in cycles}) != 1:
            raise ValueError('Settings or statistics epoch changed')
    row.update({key: cycles[0][key] for key in SETTINGS})
    row.update({key: increments(cycles, key) for key in COUNTERS})
    if row['fpi_bytes'] > volume:
        raise ValueError('WAL images exceed total WAL')
    row['image_pct'] = round(row['fpi_bytes'] * 100 / volume, 4) if volume else None
    row['other_bytes_per_birth'] = round((volume - row['fpi_bytes']) / births, 3) if births else None
    return row


def observe(series, directory):
    arms = sorted((*score(series, p.parent), p.parent) for p in directory.glob('book-*/proof.json'))
    if not arms:
        raise ValueError('No completed offers')
    for index, (start, arm, path) in enumerate(arms):
        if not arm['drained'] or not arm['stable'] or arm['wrong']:
            raise ValueError('Need reconciled physical originals and correct responses')
        samples = read(path / 'samples.json')
        lo, hi, (early, late) = interval(samples, start, start + arm['seconds'] * 1000)
        elapsed = samples[hi]['time'] - samples[lo]['time']
        prices = pressure([p['engine'] for p in samples[lo:hi+1]], arm['births'])
        yield dict(series=series, arm=index, rate=arm['rate'], profile=arm['profile'], seconds=arm['seconds'],
                   births=arm['births'], timely=arm['durable_acks'], both=arm['both_15'],
                   start_error=early, end_error=late, elapsed_ms=elapsed,
                   mib_s=round(1000 * prices['wal_bytes'] / (2**20 * elapsed), 4), **prices)


if __name__ == '__main__':
    labels = set()
    writer = None
    for arg in sys.argv[1:]:
        series, directory = arg.split('=', 1)
        if not series or series in labels:
            raise ValueError('Require distinct series names')
        labels.add(series)
        for row in observe(series, Path(directory)):
            if writer is None:
                writer = csv.DictWriter(sys.stdout, row.keys(), lineterminator='\n')
                writer.writeheader()
            writer.writerow(row)
