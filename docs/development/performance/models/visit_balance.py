"""Price the issuer seats an unchanged stream of successful finishes would need.

Use the same label=directory inputs as window_service.py. Count each search
once, from First through the selected Detail. A refusal releases a real user
but cannot count as a successful finish in a no-refusal comparison.
"""
import csv
import sys
from collections import Counter
from pathlib import Path

from window_service import read, score


def balance(starts, finishes, seats, until):
    """At a 100 ms boundary, ignore any issuer time outside the measured steps.

    >>> balance({0: 3, 1: 5}, {0: 1, 1: 2, 2: 1}, 4, 2)
    (8, 3, 1)
    >>> balance({0: 3, 1: 5}, {0: 1, 1: 2, 2: 1}, 4, 3)
    (8, 4, 0)
    """
    opened, closed = (sum(v for k, v in c.items() if k < until) for c in (starts, finishes))
    if not 0 <= closed <= opened or seats < 1:
        raise ValueError('Inconsistent visit clocks or capacity')
    return opened, closed, max(0, opened - closed - seats)


def pressure(starts, finishes, lo, hi, places, horizon):
    """Least extra completions needed by any cut, for a hypothetical empty start.

    Count ALL successful replies in the interval even if issued before lo.
    This favours the comparison. A start in bucket b must finish by the end
    of b + horizon. Giving a full extra bucket avoids inventing sub-bin times.
    The observational clocks include transport. These are design constraints,
    not counts of waiting server requests or actual deadline violations.

    >>> pressure({0: 5}, {0: 1, 1: 4}, 0, 2, 2, 20)
    (2, 0)
    >>> pressure({0: 5}, {0: 1, 2: 4}, 0, 3, 6, 1)
    (0, 4)
    >>> pressure({0: 5, 2: 2}, {2: 3}, 2, 4, 1, 1)
    (0, 0)
    """
    if not 0 <= lo < hi or places < 1 or horizon < 1:
        raise ValueError('Invalid observation interval or budget')
    opened = closed = due = need_places = need_time = 0
    for slot in range(lo, hi):
        opened += starts.get(slot, 0)
        closed += finishes.get(slot, 0)
        if slot - horizon >= lo:
            due += starts.get(slot - horizon, 0)
        need_places = max(need_places, opened - closed - places)
        need_time = max(need_time, due - closed)
    return need_places, need_time


def measure(label, path):
    start, arm = score(label, path)
    report = read(path / 'report.json')
    if (arm['profile'] not in ('book-journey', 'book-reads', 'create-only') or arm['wrong']
            or report['unfinished'] or report['clientFailureRetries'] or arm['seconds'] < 10):
        raise ValueError('Require settled, exact visits without retries')
    starts, finishes, failures, steps, valid = (Counter() for _ in range(5))
    originals, replies, refused = (Counter() for _ in range(3))
    for key, value in read(path / 'steps.json').items():
        stage, status, _, correct = key.split('/')
        good = correct == 'true' and status == ('201' if stage == 'create' else '200')
        if (stage not in ('first', 'second', 'detail', 'subject', 'create')
                or not (good or status == '503' and correct == 'false')):
            raise ValueError(f'Unsupported step or outcome {key}')
        bins = value['intervals100ms']
        for field in ('started', 'finished'):
            if sum(v[field] for v in bins.values()) != value['count']:
                raise ValueError('Incomplete step clocks')
        steps[stage] += value['count']
        if good:
            valid[stage] += value['count']
        for slot, v in bins.items():
            if stage == 'create':
                originals[int(slot)] += v['started']
                if good:
                    replies[int(slot)] += v['finished']
                else:
                    refused[int(slot)] += v['started']
            if stage in ('first', 'subject', 'create'):
                starts[int(slot)] += v['started']
            if not good:
                failures[int(slot)] += v['started']
            elif stage in ('detail', 'subject', 'create'):
                finishes[int(slot)] += v['finished']
    if (starts.total() + arm['missed'] != report['planned'] or finishes.total() != report['successful']
            or failures.total() != report['failed'] or valid['first'] != steps['second']
            or valid['second'] != steps['detail']):
        raise ValueError('Steps and original visits do not reconcile')
    seats = report['preAllocatedVUs']
    out = dict(series=label, profile=arm['profile'], rate=arm['rate'], seconds=arm['seconds'],
               seats=seats, missed=arm['missed'])
    for cut, seconds in (('2s', 2), ('10s', 10), ('end', arm['seconds'])):
        counts = balance(starts, finishes, seats, seconds * 10)
        for field, count in zip(('started', 'finished', 'missing'), counts):
            out[f'{field}_{cut}'] = count
    out['early_503'] = sum(n for t, n in failures.items() if t < 20)
    out['later_503'] = failures.total() - out['early_503']
    for stage in ('subject', 'first', 'second', 'detail', 'create'):
        out[stage + '_503'] = steps[stage] - valid[stage]
    for phase, lo, hi in (('opening', 0, 50), ('remaining', 50, arm['seconds'] * 10)):
        for name, counts in (('issued', originals), ('answered', replies), ('refused', refused)):
            out[f'{phase}_{name}'] = sum(n for t, n in counts.items() if lo <= t < hi)
        # Fixed reference of 32 transfers at each of two entries. This is
        # a sensitivity even for deployments with more physical places.
        size, time = pressure(originals, replies, lo, hi, 64, 20)
        out[f'{phase}_need_64'] = size
        out[f'{phase}_need_2s'] = time
    return start, out


if __name__ == '__main__':
    output = None
    for arg in sys.argv[1:]:
        label, source = arg.split('=', 1)
        rows = sorted(measure(label, p.parent) for p in Path(source).glob('book-*/proof.json'))
        if not rows:
            raise ValueError(f'No complete windows for {label}')
        for i, (_, row) in enumerate(rows):
            record = dict(arm=i, **row)
            if output is None:
                output = csv.DictWriter(sys.stdout, record.keys(), lineterminator='\n')
                output.writeheader()
            output.writerow(record)
