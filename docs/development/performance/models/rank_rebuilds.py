"""Count reopened physical windows separately from checks and sealed pairs.

Use label=directory with the same private client observer as command_service.
The optional split digest only diagnoses a mismatch. It never authorizes a
page. A listener may see multiple visitors lose the same proof.
"""
from collections import Counter
import csv
import json
from pathlib import Path
import sys

from window_service import read, score


def failures(steps):
    """Count refused Search page starts in 100 ms bins, including Next.

    >>> failures({'first/503/0': {'intervals100ms': {'4': {'started': 2}}}})
    Counter({4: 2})
    """
    bins = Counter()
    for key, value in steps.items():
        if key.startswith(('first/503/', 'second/503/')):
            for slot, entry in value['intervals100ms'].items():
                bins[int(slot)] += entry['started']
    return +bins


def measure(label, root):
    arms = sorted((*score(label, p.parent), p.parent) for p in root.glob('book-*/proof.json'))
    bins = [row for f in sorted(root.glob('cost-*.ndjson'))
            for row in map(json.loads, f.read_text(encoding='utf-8').splitlines())
            if row['role'] == 'search']
    if not arms or not bins or any('setup' in b for b in bins):
        raise ValueError('Missing listener observations')
    split = any(k.startswith('serving.split.') for b in bins for k in b['counts'])
    last = 0
    for i, (start, arm, path) in enumerate(arms):
        end = read(path / 'samples.json')[-1]['time']
        if not last < start < end or not arm['stable'] or not arm['drained']:
            raise ValueError('Overlapping or incomplete observations')
        last = end
        if arm['profile'] == 'create-only':
            continue
        fail = failures(read(path / 'steps.json'))
        counts = Counter()
        for b in bins:
            if start < b['time'] <= end:
                counts.update(b['counts'])

        def total(result, stage='book_rank'):
            return sum(counts[f'serving.{stage}.{role}.{result}'] for role in ('first', 'next'))

        visits = total('session_reused')
        if not visits or not total('pit_opened') or not total('session_sealed'):
            raise ValueError('No published session service')
        yield dict(series=label, arm=i, profile=arm['profile'], seconds=arm['seconds'],
                   page_503=sum(fail.values()), page_503_first_2s=sum(n for k, n in fail.items() if k < 20),
                   pit=total('pit_opened'), sealed=total('session_sealed'), reused=visits,
                   stock=total('session_stock'), lifetime=total('session_lifetime'),
                   inputs=total('session_inputs'), parent=total('session_parent'),
                   **{k: total(k, 'split') if split else '' for k in ('title', 'rest', 'missing')})


if __name__ == '__main__':
    output = None
    for arg in sys.argv[1:]:
        label, source = arg.split('=', 1)
        for row in measure(label, Path(source)):
            if output is None:
                output = csv.DictWriter(sys.stdout, row, lineterminator='\n')
                output.writeheader()
            output.writerow(row)
