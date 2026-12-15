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


PHASES = ('before_command', 'command_overhead', 'time_mint', 'access_prepare', 'gate_wait',
          'transaction_pool_wait', 'transaction_body', 'commit', 'writable_wait', 'contention_pause',
          'retry_admission', 'request_completion')


def price_phases(durations, count, held):
    if (type(count) is not int or count <= 0 or set(durations) != {'elapsed', *PHASES} or
            any(not 0 <= v < math.inf for v in (*durations.values(), held)) or
            not math.isclose(sum(durations[key] for key in PHASES), durations['elapsed'], abs_tol=1e-4)):
        raise ValueError('Missing or overlapping command phases')
    # The command observer starts before admission. The permit starts on
    # promotion. Keep the measured wall outside the permit as a separate cost.
    incoming = durations['elapsed'] - held
    if incoming < -1e-4 or incoming > durations['before_command'] + 1e-4:
        raise ValueError('Inconsistent admission and command clocks')
    result = dict(count=count, paid_ms=round(held / count, 4), prior_ms=round(incoming / count, 4))
    for key in PHASES:
        value = durations[key] - (incoming if key == 'before_command' else 0)
        result[key + '_ms'] = round(value / count, 4)
    return result


def phase_rows(name, root):
    paths = {}
    for f in root.glob('book-*/writer-width.json'):
        snap = read(f)
        index = snap['arm']
        if index in paths:
            raise ValueError('Reused admission observation')
        paths[index] = (f.parent, snap)
    for row in reduce(name, root):
        i = row['arm']
        path, snap = paths[i]
        release = read(path / 'release.json')
        record = read(path / 'settlements.json')
        copies = record['installed_at_origin']
        if (release['mode'] != row['mode'] or row['mode'] not in ('H', 'L', 'D', 'K', 'T') or release['index'] != i
                or record['births'] != row['births'] or not 0 <= copies <= record['holders'] <= row['births']
                or not 0 <= snap['installed'] <= snap['admitted'] or (row['mode'] == 'H' and (copies or snap['admitted']))):
            raise ValueError('Unpriced origin copy')
        for group, count, paid, phases in zip(
                ('clean', 'retried', 'other'), (row['clean'], row['retried'], row['other']),
                (snap['cleanMs'], snap['retriedMs'], snap['paid'] - snap['cleanMs'] - snap['retriedMs']),
                snap['phases'], strict=True):
            if not count:
                if phases or abs(paid) > 1e-4:
                    raise ValueError('Unattributed command time')
                continue
            yield dict(series=name, arm=i, mode=row['mode'], ceiling=row['ceiling'], cohort=group,
                       births=row['births'], copy_calls=snap['admitted'], positive=snap['installed'],
                       retained=copies, **price_phases(phases, count, paid))


if __name__ == '__main__':
    out = None
    phases = sys.argv[1:2] == ['--phases']
    reader = phase_rows if phases else reduce
    for arg in sys.argv[2 if phases else 1:]:
        series, root = arg.split('=', 1)
        for row in reader(series, Path(root)):
            if out is None:
                out = csv.DictWriter(sys.stdout, row.keys(), lineterminator='\n')
                out.writeheader()
            out.writerow(row)
