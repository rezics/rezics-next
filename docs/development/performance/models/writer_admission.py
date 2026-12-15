"""Price occupied original-writer permits across a complete signed offer.

The clock starts on promotion from the follower queue and ends after the
original returns or fails, including backoff and any Normal wait. A permit
can span multiple database sessions. Its width is a ceiling at promotion.
"""
import csv
import math
import sys
from pathlib import Path

from window_service import read, score


def charge(snapshot, births, seconds):
    width, starts = snapshot['width'], snapshot['widths']
    total, clean, retried, conflicts = (snapshot[k] for k in ('total', 'clean', 'retried', 'conflicts'))
    cost, initial, repeated = (snapshot[k] for k in ('paid', 'cleanMs', 'retriedMs'))
    if (type(width) is not int or width not in (4, 6) or len(starts) != 7 or
            any(type(v) is not int or v < 0 for v in (*starts, total, clean, retried, conflicts)) or
            starts[0] or sum(starts) != total or any(starts[width + 1:])):
        raise ValueError('Writer promotion outside the acknowledged ceiling')
    if (not 0 < clean <= births <= total or clean + retried != births or conflicts < retried or
            not 0 < seconds < math.inf or not 0 < initial <= cost < math.inf or
            not 0 <= repeated <= cost or bool(repeated) != bool(retried) or cost < initial + repeated - 1e-5):
        raise ValueError('Incomplete creation cohort or permit duration')
    # Include setup and late completions on both sides. These are permit
    # seconds per offer second, not a time-weighted concurrency sample.
    unit = initial / clean
    return dict(ceiling=width, starts=total, at_ceiling=starts[width], above_four=sum(starts[5:]),
                clean=clean, retried=retried, conflicts=conflicts, other=total-births,
                permit_seconds_per_second=round(cost / 1000 / seconds, 5),
                ms_per_birth=round(cost / births, 5), clean_ms=round(unit, 5),
                retried_ms=round(repeated / retried, 5) if retried else '',
                retry_excess_per_birth=round((repeated - retried * unit) / births, 5),
                other_ms_per_birth=round(max(0, cost - initial - repeated) / births, 5))


def reduce(name, root):
    arms = sorted((*score(name, f.parent), f.parent) for f in root.glob('book-*/proof.json'))
    if not arms:
        raise ValueError('No complete signed offers')
    for i, (_, arm, path) in enumerate(arms):
        snap = read(path / 'writer-width.json')
        if (snap['index'] != i * 2 + 1 or snap['arm'] != i or
                not arm['drained'] or not arm['stable'] or arm['wrong']):
            raise ValueError('Writer observations do not cover the scored arm')
        base = dict(series=name, arm=i, mode=snap.get('mode', ''), rate=arm['rate'], seconds=arm['seconds'],
                    timely=arm['durable_acks'], births=arm['births'], both=arm['both_15'])
        yield {**base, **charge(snap, arm['births'], arm['seconds'])}


if __name__ == '__main__':
    out = None
    for arg in sys.argv[1:]:
        series, root = arg.split('=', 1)
        for row in reduce(series, Path(root)):
            if out is None:
                out = csv.DictWriter(sys.stdout, row.keys(), lineterminator='\n')
                out.writeheader()
            out.writerow(row)
