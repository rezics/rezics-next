"""Check the first-version study, then price what the signed path would still have to do.

Run with HOST=LOG operands to extract both orders from each native return.
Without operands, compare the checked-in prices to the mixed writer budgets.
The isolated transition neither authorizes a disclosure nor settles a receiver.
"""
import csv
import json
import math
import sys
from collections import defaultdict
from pathlib import Path

from creation_layout import SCHEDULE, allowance

HERE = Path(__file__).parent
BLOCK = 80
ORIGINALS = 32 + 8 * BLOCK
ROWS = 36 * ORIGINALS + 2 * 4 * BLOCK


def extract(host, path):
    events = defaultdict(list)
    for line in path.read_text(errors='replace').splitlines():
        if line.startswith('OwnerTransition '):
            _, key, fields = line.split(' ', 2)
            events[key].append(json.loads(fields))
    if events['failure'] or any(len(events[k]) != 1 for k in
                                ('settings', 'manifest', 'parts', 'verified', 'complete')):
        raise ValueError('Missing, failed or repeated study')
    if events['settings'][0] != dict(background=3500, size=BLOCK, warm=32, access='native', plan='keyed'):
        raise ValueError('Changed control or cohort')
    manifest, parts = events['manifest'][0], events['parts'][0]
    if (manifest['missing'] or manifest['n'] != 32 or manifest['touched'] != 32
            or parts['n'] != 32 or parts['indexes'] != 103):
        raise ValueError('Changed table or index coverage')
    if events['complete'][0] != dict(real=ORIGINALS, copies=ORIGINALS, replayed=8,
                                    opened=ORIGINALS, typed=ORIGINALS):
        raise ValueError('Incomplete signed control, replay or adoption')
    verified = events['verified'][0]
    permutations = verified['permutations']
    if (not 0 <= permutations <= ORIGINALS or
            verified != dict(matched=ROWS, keyed=ROWS, errors=0, raw=permutations, permutations=permutations,
                             projected=ORIGINALS, outputs=ORIGINALS)):
        raise ValueError('Unexplained row or projection difference')
    expected = [dict(table='semantic.erasure_original', n=permutations, fields=['images'])] if permutations else []
    if events['mismatch'] != expected:
        raise ValueError('Different fields or tables')
    result = []
    for r in events['price']:
        if r['round'] != r['i'] // 4:
            raise ValueError('Changed order')
        result.append(dict(host=host, block=r['i'], width=r['width'], labels=r['labels'], arm=r['arm'],
                           originals=r['n'], opens=r['opens'], clean=r['clean'], total_us=r['cpu']['total'],
                           postgres_us=r['cpu']['postgres'], application_us=r['cpu']['application'],
                           wall_ms=round(r['ms'], 5), request_ms=round(r['elapsed'], 5), wal_bytes=r['wal'],
                           study_rows=ROWS, study_permutations=permutations, study_projections=ORIGINALS))
    list(pairs(result))
    return result


def pairs(rows):
    if len(rows) != 16:
        raise ValueError('Need both complete orders')
    for i, (width, labels) in enumerate(SCHEDULE + SCHEDULE[::-1]):
        order = rows[2*i:2*i+2]
        signed, derived = order if i < 4 else order[::-1]
        if (signed['arm'], derived['arm']) != ('signed', 'derive'):
            raise ValueError('Wrong pair')
        for row in order:
            if tuple(int(row[k]) for k in ('block', 'width', 'labels', 'originals')) != (i, width, labels, BLOCK):
                raise ValueError('Different workload')
            opens, clean = int(row['opens']), int(row['clean'])
            if not 0 <= clean <= BLOCK or opens < 2 * BLOCK - clean or (clean == BLOCK and opens != BLOCK):
                raise ValueError('Incorrect number of attempts')
            for key in ('postgres_us', 'application_us', 'total_us', 'wall_ms', 'request_ms', 'wal_bytes'):
                if not math.isfinite(float(row[key])) or float(row[key]) <= 0:
                    raise ValueError('Invalid price')
        yield signed, derived


def room(paid, share, budget, adoption):
    """Remaining ms per adopted writer for omitted checks at a particular transfer.

    An ineligible original keeps the full price. Negative room rules out this
    transfer even with free checks and free fallback. All costs are CPU ms.

    >>> room(20, .2, 8, 1)
    4.0
    >>> room(20, .2, 8, .75)
    0.0
    >>> room(20, .2, 8, .5)
    -8.0
    """
    if not (paid > 0 and share > 0 and 0 < adoption <= 1 and math.isfinite(budget)):
        raise ValueError('Invalid price or adoption')
    return paid * (1 - share) - (paid - budget) / adoption


def report():
    hosts = defaultdict(list)
    with (HERE / 'creation_transition.csv').open() as stream:
        for row in csv.DictReader(stream):
            hosts[row['host']].append(row)
    ratios = []
    print('host block width labels signed_pg derived_pg share signed_opens derived_opens')
    for host, rows in hosts.items():
        for signed, derived in pairs(rows):
            s, d = (float(x['postgres_us']) / (1000 * BLOCK) for x in (signed, derived))
            print(host, signed['block'], signed['width'], signed['labels'], round(s, 4), round(d, 4),
                  round(d/s, 4), signed['opens'], derived['opens'])
            if host == 'A' and signed['width'] == '4' and signed['labels'] == '1':
                ratios.append(d/s)
    if len(ratios) != 2:
        raise ValueError('Need both orders on A')
    print('mixed wait_transfer adoption pg_budget min_room max_room')
    with (HERE / 'creation_processes.csv').open() as stream:
        for row in csv.DictReader(stream):
            if row['series'] != 'processRoleA':
                continue
            for transfer in (0, .5, 1):
                budget = allowance(row, transfer)
                for adoption in (1, .9):
                    rooms = [room(float(row['pg_create_cpu_ms']), r, budget, adoption) for r in ratios]
                    print(row['mixed'], transfer, adoption, round(budget, 3),
                          round(min(rooms), 3), round(max(rooms), 3))


if __name__ == '__main__':
    if len(sys.argv) == 1:
        report()
    else:
        writer = None
        for arg in sys.argv[1:]:
            host, name = arg.split('=', 1)
            data = extract(host, Path(name))
            if writer is None:
                writer = csv.DictWriter(sys.stdout, data[0].keys(), lineterminator='\n')
                writer.writeheader()
            writer.writerows(data)
