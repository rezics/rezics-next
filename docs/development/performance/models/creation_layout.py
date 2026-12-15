"""Price the whole final write set against a signed creation.

Given host=PATH inputs, extract the measurements from completed native
layout studies. Without inputs, use the recorded prices and show how much
of the *observed* writer price could remain at a nominated wait transfer.
Only matched signed and physical blocks on one host set an input ratio.
"""
import csv
import json
import math
import sys
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).parent
SCHEDULE = [(1, 1), (4, 1), (4, 2), (1, 2)]
ARMS = ['signed', 'get', 'put']


def blocks(rows):
    """Compare complete opposite orders, charging failed attempts to the same block."""
    if len(rows) != 24:
        raise ValueError('Expected eight sets of three prices')
    for i, (width, labels) in enumerate(SCHEDULE + SCHEDULE[::-1]):
        block = rows[3*i:3*i+3]
        if [row['arm'] for row in block] != (ARMS if i < 4 else ARMS[::-1]):
            raise ValueError('Unexpected measurement order')
        for row in block:
            if tuple(int(row[k]) for k in ('block', 'width', 'labels', 'originals')) != (i, width, labels, 80):
                raise ValueError('Changed block or workload')
            opens, clean = int(row['opens']), int(row['clean'])
            if not 0 <= clean <= 80 or opens < 160 - clean or (clean == 80 and opens != 80):
                raise ValueError('Inconsistent recorded openings')
            for key in ('total_us', 'postgres_us', 'application_us', 'elapsed_ms', 'wall_ms', 'wal_bytes'):
                value = float(row[key])
                if not math.isfinite(value) or value < 0 or (value == 0 and key != 'wal_bytes'):
                    raise ValueError(f'Invalid {key}')
        yield tuple(block if i < 4 else block[::-1])


def extract(host, path):
    events = defaultdict(list)
    for line in path.read_text(errors='replace').splitlines():
        if line.startswith('OriginalLayout '):
            _, key, fields = line.split(' ', 2)
            events[key].append(json.loads(fields))
    keys = ('settings', 'parts', 'coverage', 'verified', 'complete')
    if any(len(events[key]) != 1 for key in keys):
        raise ValueError('Missing or duplicated observation')
    setup, parts, coverage, verified, complete = (events[key][0] for key in keys)
    if events['failure'] or setup != dict(background=3500, size=80, warm=32):
        raise ValueError('Incomplete or different fixture')
    counts = coverage['counts']
    n = setup['warm'] + 8 * setup['size']
    total = sum(r[0] for r in counts.values())
    if (complete != dict(real=n, copies=n, replayed=8) or coverage['n'] != n
            or set(parts['names']) != set(counts) or len(counts) != parts['n']
            or not 0 < parts['n'] < parts['total'] or parts['indexes'] < parts['n']
            or coverage['total'] != total or verified != dict(matched=total, keyed=total)):
        raise ValueError('Incomplete census or key and row verification')
    for changed, touched, existing in counts.values():
        if not 0 < touched <= n or changed < touched or not 0 <= existing <= changed:
            raise ValueError('Invalid coverage')
    for table in ('semantic.subject', 'semantic.revision', 'core.partition', 'core.receipt', 'core.outbox'):
        if counts[table][:2] != [3*n if table == 'core.outbox' else n, n]:
            raise ValueError(f'Invalid original at {table}')
    result = []
    for row in events['price']:
        if row['round'] != row['i'] // 4:
            raise ValueError('Changed order')
        result.append(dict(host=host, block=row['i'], width=row['width'], labels=row['labels'],
                           arm=row['arm'], originals=row['n'], opens=row['opens'], clean=row['clean'],
                           total_us=row['cpu']['total'], postgres_us=row['cpu']['postgres'],
                           application_us=row['cpu']['application'], elapsed_ms=round(row['elapsed'], 5),
                           wall_ms=round(row['ms'], 5), wal_bytes=row['wal']))
    list(blocks(result))
    return result


def allowance(row, fraction, extra_cpu=0, extra_hold=0):
    """Upper limit on writer PG cost with all other prices fixed.

    fraction is the share of PG runnable delay falling in proportion to
    PG CPU removed. Extra savings must exclude that same waiting time.
    A negative allowance requires a second change even with a free writer.

    >>> row = dict(pg_create_cpu_ms=20, pg_create_wait_ms=10, cpu_room_ms=-9, outer_room_ms=-18)
    >>> allowance(row, 1)
    8.0
    >>> allowance(row, 0)
    2.0
    >>> allowance(row, 1, extra_cpu=3, extra_hold=3)
    10.0
    """
    cpu = float(row['pg_create_cpu_ms'])
    wait = float(row['pg_create_wait_ms'])
    if not 0 <= fraction <= 1 or cpu <= 0 or wait < 0:
        raise ValueError('Expected a positive writer and bounded wait transfer')
    save_cpu = -float(row['cpu_room_ms']) - extra_cpu
    save_hold = -float(row['outer_room_ms']) - extra_hold
    return cpu - max(0., save_cpu, save_hold / (1 + fraction * wait / cpu))


def report():
    studies = defaultdict(list)
    with (HERE / 'creation_layout.csv').open() as source:
        for row in csv.DictReader(source):
            studies[row['host']].append(row)
    ratios = []
    print('host block writers labels signed_pg get_pg put_pg put/signed signed_elapsed put_elapsed')
    for host, study in studies.items():
        for signed, get, put in blocks(study):
            costs = [float(r['postgres_us']) / 80_000 for r in (signed, get, put)]
            share = costs[2] / costs[0]
            elapsed = [float(r['elapsed_ms']) / 80 for r in (signed, put)]
            print(host, signed['block'], signed['width'], signed['labels'],
                  *(round(v, 4) for v in costs + [share] + elapsed))
            if host == 'A' and signed['width'] == '4' and signed['labels'] == '1':
                ratios.append(share)
    if len(ratios) != 2:
        raise ValueError('Missing one-language four-writer reference on A')
    print('A mixed transfer writer_budget put_low put_high room_low room_high')
    with (HERE / 'creation_processes.csv').open() as source:
        for row in csv.DictReader(source):
            if row['series'] != 'processRoleA':
                continue
            low, high = sorted(r * float(row['pg_create_cpu_ms']) for r in ratios)
            for fraction in (0, .5, 1):
                budget = allowance(row, fraction)
                print('A', row['mixed'], fraction, *(round(v, 3) for v in
                       [budget, low, high, budget - high, budget - low]))


if __name__ == '__main__':
    if len(sys.argv) == 1:
        report()
    else:
        writer = None
        for arg in sys.argv[1:]:
            host, name = arg.split('=', 1)
            data = extract(host, Path(name))
            if not writer:
                writer = csv.DictWriter(sys.stdout, data[0].keys(), lineterminator='\n')
                writer.writeheader()
            writer.writerows(data)
