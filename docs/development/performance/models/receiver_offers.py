"""Count complete receiver offers and distinguish input from source acknowledgement."""
import csv
import sys
from pathlib import Path

from relation_turns import RECEIVERS
from window_service import read, score

FIELDS = ('attempts', 'full', 'initialBlocked', 'refused', 'cancelled', 'stale',
          'granted', 'inputs', 'covered', 'delayed')


def difference(before, after, mode):
    if mode not in ('F', 'P'):
        raise ValueError('Unexpected dispatch mode')
    counts = {}
    for side in (before, after):
        if set(side) != set(FIELDS) or any(type(x) is not int or x < 0 for x in side.values()):
            raise ValueError('Missing or invalid dispatch sample')
    for key in FIELDS:
        counts[key] = after[key] - before[key]
    if min(counts.values()) < 0:
        raise ValueError('Reset dispatch counter')
    if counts['attempts'] != sum(counts[k] for k in ('initialBlocked', 'refused', 'cancelled', 'stale', 'granted')):
        raise ValueError('Unresolved dispatch attempt')
    # A delayed reservation can still go stale on the second inspection.
    busy = counts['refused'] + counts['delayed']
    if not busy <= counts['full'] <= min(counts['attempts'], busy + counts['initialBlocked'] + counts['cancelled']):
        raise ValueError('Unexplained full grant')
    if (counts['delayed'] > counts['granted'] + counts['stale']
            or mode == 'P' and counts['delayed']):
        raise ValueError('Impossible deferred admission')
    if not 0 <= counts['covered'] <= counts['inputs'] or not counts['granted'] <= counts['inputs'] <= 32 * counts['granted']:
        raise ValueError('Invalid source population')
    return counts


def rows(name, source):
    arms = sorted((*score(name, f.parent), f.parent) for f in source.glob('book-*/proof.json'))
    if not arms:
        raise ValueError('Missing offers')
    for index, (_, arm, path) in enumerate(arms):
        trial = read(path / 'release.json')
        sample = read(path / 'settlements.json')
        if (trial['index'] != index or not arm['stable'] or not arm['drained']
                or sample['births'] != arm['births'] or arm['relation_sessions'] != 7):
            raise ValueError('Unmatched closed offer')
        for label, receiver in RECEIVERS.items():
            prior = sample['turnsBefore'].get(receiver, dict.fromkeys(FIELDS, 0))
            yield dict(series=name, arm=index, mode=trial['mode'], receiver=label,
                       births=arm['births'], holder_returns=sample['holderAcknowledgements'],
                       **difference(prior, sample['turnsAfter'][receiver], trial['mode']))


if __name__ == '__main__':
    out = None
    for arg in sys.argv[1:]:
        name, path = arg.split('=', 1)
        for row in rows(name, Path(path)):
            if not out:
                out = csv.DictWriter(sys.stdout, fieldnames=row, lineterminator='\n')
                out.writeheader()
            out.writerow(row)
    if not out:
        raise ValueError('No series')
