"""Price independent checkpoint reads and all publisher transactions through drain.

Use NAME=DIRECTORY arguments with run.log and data/. Counts refer to completed
PostgreSQL flights. Simultaneous times can overlap. The owner maintains its
creation, visibility and confirmation clocks independently.
"""
from collections import Counter
import csv
import json
from pathlib import Path
import sys

from capacity_service import interval
from window_service import read, score
from writer_grants import measure as grants


def classify(name):
    """Separate transactional delivery and its comparison from the released read.

    >>> classify('subject/events_checkpoint_log_v1'), classify('discovery/events_read_ready_log_cohort_v2')
    ('capture', 'capture')
    >>> classify('local/events_advance_change_page_v1'), classify('subject/commit')
    ('other', 'commit')
    """
    key = name.split('/', 1)[1]
    if key in ('events_checkpoint_log_v1', 'events_checkpoint_log_v2',
               'events_read_ready_log_cohort_v1', 'events_read_ready_log_cohort_v2'):
        return 'capture'
    return key if key in ('begin', 'rollback', 'commit') else 'other'


def measure(label, root):
    source = root / 'data'
    funding = list(grants(label, root))
    plans = [json.loads(t.removeprefix('Capacity paid writers ')) for t in (root / 'run.log').read_text().splitlines()
             if t.startswith('Capacity paid writers ')]
    plans = {p['index']: p for p in plans}
    arms = sorted((*score(label, f.parent), f.parent) for f in source.glob('book-*/proof.json'))
    bins = [json.loads(t) for f in sorted(source.glob('cost-*.ndjson')) for t in f.read_text().splitlines()]
    for g, (start, a, path) in zip(funding, arms, strict=True):
        plan = plans[g['arm']]
        if (g['funded'] != 6 or g['width'] != 6 or g['gather'] != 1 or a['profile'] != 'book-journey'
                or a['rate'] != 1010 or a['wrong'] or not a['births']):
            raise ValueError('Unmatched mixed offer')
        trace = read(path / 'samples.json')
        lo = trace[interval(trace, start, start + 1000 * g['seconds'])[0]]['time']
        end = trace[-1]['time']
        bill, counts = Counter(), Counter()
        for b in bins:
            if b['role'] not in ('rel', 'pub') or not lo < b['time'] <= end:
                continue
            counts.update(b['counts'])
            for name, (n, sends, cpu, wait, _, ms) in b['rows']:
                if not (sends >= n > 0 and min(cpu, wait, ms) >= 0):
                    raise ValueError('Invalid observation')
                group = classify(name)
                bill.update({group: n, group + '_ms': ms, 'pg_ms': cpu / 1e6})
                if group == 'capture':
                    bill[name.split('/', 1)[0] + '_capture_ms'] += ms
                    bill['capture_cpu_ms'] += cpu / 1e6
        if any(counts[k] for k in ('extra', 'lost', 'unmatched', 'missed')) or not bill['capture']:
            raise ValueError('Incomplete intake observation')
        isolated = plan.get('isolate')
        if isolated is not None:
            policy = 'local' if isolated else 'wait'
            observed = counts['intake.isolated.' + ('ready' if isolated else 'control')]
            if (isolated not in (0, 1) or counts['intake.isolated.' + ('control' if isolated else 'ready')]
                    or observed != bill['capture']):
                raise ValueError('Standalone policy did not cover the observed flights')
        else:
            policy = 'rollback' if plan['rollback'] else 'ordinary'
            observed = counts['intake.release.' + policy] + counts['intake.roster.' + policy]
        if not observed:
            raise ValueError('No observed intake')
        row = {k: g[k] for k in ('series', 'arm', 'seconds', 'timely', 'births', 'both_15', 'ms_per_timely')}
        row.update(policy=policy, started=observed, interrupted=counts['gone'], start_error=lo-start)
        for key in ('capture', 'capture_ms', 'capture_cpu_ms', 'subject_capture_ms', 'discovery_capture_ms',
                    'begin', 'begin_ms', 'rollback', 'rollback_ms', 'commit', 'commit_ms', 'other', 'other_ms', 'pg_ms'):
            row[key] = round(bill[key], 3)
        yield row


if __name__ == '__main__':
    writer = None
    for arg in sys.argv[1:]:
        label, root = arg.split('=', 1)
        for row in measure(label, Path(root)):
            if writer is None:
                writer = csv.DictWriter(sys.stdout, row, lineterminator='\n')
                writer.writeheader()
            writer.writerow(row)
