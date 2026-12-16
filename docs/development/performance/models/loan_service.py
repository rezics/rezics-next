"""Price all simultaneous writer permits, including those on an entry listener.

Use label=sequence=directory, with one 1 for each enabled arm and 0 for a control.
The schedule comes from the trial plan. A zero take-up never identifies a control.
"""
import csv
import sys
from pathlib import Path

from window_service import read, score


def occupation(lanes):
    """Count all occupied time and only fresh direct command completions.

    >>> v = dict(n=3, released=3, active=0, clocks=[dict(ms=9), dict(ms=3), dict(ms=5)], success=2)
    >>> occupation([v])
    (13, 2)
    >>> occupation([{**v, 'released': 2}])
    Traceback (most recent call last):
        ...
    ValueError: Incomplete permit history
    """
    held = fresh = 0
    for lane in lanes:
        if lane['n'] != lane['released'] or lane['active'] or lane['success'] > lane['released']:
            raise ValueError('Incomplete permit history')
        held += sum(n * cell['ms'] for n, cell in enumerate(lane['clocks']))
        fresh += lane['success']
    return held, fresh


def service(label, sequence, root):
    arms = sorted((*score(label, p.parent), p.parent) for p in root.glob('book-*/proof.json'))
    if not arms or len(arms) != len(sequence) or set(sequence) - set('01'):
        raise ValueError('Missing or invalid arm sequence')
    for i, (start, arm, path) in enumerate(arms):
        record = read(root / f'seat-{i}.json')
        reader, = [v for v in record['lanes'] if v['role'] == 'search']
        writers = [v for v in record['lanes'] if v['role'] != 'search']
        if (record['index'] != i or any(v['i'] != 2*i+1 for v in record['lanes']) or
                sum(v['sessions'] for v in record['lanes']) != arm['sessions']):
            raise ValueError('Mismatched listener measurements')
        held, fresh = occupation(writers)
        local = sum(v['diverted'] for v in writers)
        if not fresh or (local and sequence[i] == '0'):
            raise ValueError('Unpriced arm or unexpected borrowing')
        samples = read(path / 'samples.json')
        first, last = [min(samples, key=lambda v: abs(v['time'] - t))
                       for t in (start, start + arm['seconds'] * 1000)]
        def stalled(sample):
            return sample['resources']['stallUs']['cpu']['some']
        pressure = (stalled(last) - stalled(first)) / (last['time'] - first['time']) / 10
        stages = reader.get('stages', {})
        yield dict(series=label, arm=i, enabled=sequence[i], diverted=local,
                   entry_201=sum(v['localOK'] for v in writers), released=sum(v['released'] for v in writers),
                   fresh=fresh, aborts=sum(v['aborts'] for v in writers), held_ms=round(held/fresh, 3),
                   cpu_some_pct=round(pressure, 3), timely=arm['create_rps'], failed=arm['failed'],
                   births=arm['births'], both_15=arm['both_15'],
                   not_ready=reader['errors'].get('post/index_not_ready/ProblemError', 0),
                   pending=stages.get('book_rank.first.claim_pending', ''),
                   retry_pending=stages.get('book_rank.first.claim_retry_pending', ''))


if __name__ == '__main__':
    output = None
    for arg in sys.argv[1:]:
        label, sequence, source = arg.split('=', 2)
        for row in service(label, sequence, Path(source)):
            if output is None:
                output = csv.DictWriter(sys.stdout, row, lineterminator='\n')
                output.writeheader()
            output.writerow(row)
