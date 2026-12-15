"""Cross-check one writer's service with the accompanying database and host.

The listener samples bracket the offer, including setup and late completions.
The engine and cgroup samples bracket the closest observation to each offer
boundary. All work, including unacknowledged births, remains in the prices.
"""
import csv
import sys
from pathlib import Path

from capacity_service import interval, service
from creation_cycles import increments
from window_service import read, score
from writer_admission import charge


def listener(snapshot, births, timely, seconds):
    """One waiting thread can delay several permits at the same instant.

    >>> s = dict(width=4, widths=[0,0,0,0,10,0,0], total=10, clean=9, retried=1, conflicts=1,
    ...          paid=600, cleanMs=500, retriedMs=100, scheduled=[4,2,1], scheduledEnd=[40000004,20000002,11])
    >>> listener(s, 10, 9, 1)['minimum_after_wait_ms']
    52.0
    >>> listener(dict(s, scheduledEnd=[0,2,1]), 10, 9, 1)
    Traceback (most recent call last):
    ...
    ValueError: Invalid listener scheduling counters
    """
    paid = charge(snapshot, births, seconds)
    a, b = snapshot['scheduled'], snapshot['scheduledEnd']
    if (len(a) != 3 or len(b) != 3 or any(type(x) is not int or not 0 <= x < 2**53 for x in a + b)
            or any(i > j for i, j in zip(a, b))):
        raise ValueError('Invalid listener scheduling counters')
    if not 0 < timely <= births:
        raise ValueError('Require timely and physical counts')
    cpu, wait, slices = (j - i for i, j in zip(a, b))
    per_birth = births * 1e6
    width = paid['ceiling']
    return dict(permits=width, permit_ms=paid['ms_per_birth'], conflicts=paid['conflicts'],
                budget_ms=round(width * 10 * timely / births, 4),
                thread_ms=round(cpu / per_birth, 4), runnable_ms=round(wait / per_birth, 4),
                slices=round(slices / births, 4),
                minimum_after_wait_ms=round(max(0, (snapshot['paid'] - width * wait / 1e6) / births), 4))


def observe(name, root):
    arms = sorted((*score(name, f.parent), f.parent) for f in root.glob('book-*/proof.json'))
    if not arms:
        raise ValueError('No scored arms')
    for i, (start, arm, path) in enumerate(arms):
        snap = read(path / 'writer-width.json')
        if (snap['index'] != i * 2 + 1 or snap['arm'] != i or
                not arm['drained'] or not arm['stable'] or arm['wrong']):
            raise ValueError('Require in-order signed offers with a reconciled drain')
        end = start + 1000 * arm['seconds']
        samples = read(path / 'samples.json')
        lo, hi, errors = interval(samples, start, end)
        _, elapsed, usage = service(samples, start, end)
        measured = samples[lo:hi + 1]
        engine = [x['engine'] for x in measured]
        limits = [x['resources']['scheduling'] for x in measured]
        births, timely = arm['births'], arm['durable_acks']
        creator = listener(snap, births, timely, arm['seconds'])
        hits = increments(engine, 'blks_hit')
        commits = increments(engine, 'xact_commit')
        if not hits or not commits:
            raise ValueError('Missing engine activity')
        yield dict(series=name, arm=i, profile=arm['profile'], rate=arm['rate'], seconds=arm['seconds'],
                   births=births, timely=timely, both=arm['both_15'], **creator,
                   start_error=errors[0], end_error=errors[1], elapsed_ms=elapsed,
                   throttle_events=increments(limits, 'nr_throttled'),
                   commits=round(commits / births, 4), hits=round(hits / births, 4),
                   reads=round(increments(engine, 'blks_read') / births, 4),
                   postgres_ms=round(usage['postgres'] / births / 1000, 4),
                   postgres_ms_per_1k_hits=round(usage['postgres'] / hits, 4))


if __name__ == '__main__':
    writer = None
    seen = set()
    for arg in sys.argv[1:]:
        label, directory = arg.split('=', 1)
        if not label or label in seen:
            raise ValueError('Supply distinct named offers')
        seen.add(label)
        for row in observe(label, Path(directory)):
            if writer is None:
                writer = csv.DictWriter(sys.stdout, row, lineterminator='\n')
                writer.writeheader()
            writer.writerow(row)
