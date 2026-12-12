"""Find the binding outcome of each fixed ratio A offer before changing the implementation."""
import csv
import sys
from collections import defaultdict
from fractions import Fraction
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SHARES = dict(detail=Fraction(15, 20), search=Fraction(3, 20), create=Fraction(2, 20))


def grouped(name):
    groups = defaultdict(dict)
    with (ROOT / (name + '.csv')).open() as stream:
        for row in csv.DictReader(stream):
            lane = row['route'].replace('discovery', 'search')
            if lane not in SHARES or lane in groups[row['arm']]:
                raise ValueError('Repeated or unknown lane')
            groups[row['arm']][lane] = row
    return groups


def score(source, arm, cells):
    duration = {int(row.get('seconds', 20)) for row in cells.values()}
    if duration != {20} or set(cells) != set(SHARES):
        raise ValueError('Changed duration or required lanes')
    offered = sum(int(v['offered']) for v in cells.values())
    achieved = {}
    complete = {}
    for lane, cell in cells.items():
        n = int(cell['offered'])
        if offered * SHARES[lane] != n:
            raise ValueError('Changed workload mix')
        if 'successful' in cell:
            done = int(cell['successful'])
            on = int(cell['timely'])
            missing = int(cell['dropped'])
            if int(cell['failed']) + done + missing != n:
                raise ValueError('Unaccounted original')
        else:
            on = int(cell['on_time'])
            done = on + int(cell['late'])
            if int(cell['failed']) + done != n:
                raise ValueError('Incomplete release')
        if not 0 <= on <= done <= n:
            raise ValueError('Invalid receipt')
        achieved[lane] = on
        complete[lane] = done
    rates = {k: v/(20*SHARES[k]) for k, v in achieved.items()}
    limit = min(rates.values())
    best_other = {k: min(v for name, v in rates.items() if name != k) for k in SHARES}
    return dict(source=source, arm=arm, offered=offered, rate=offered/20,
                complete=sum(complete.values()), timely=sum(achieved.values()),
                late=sum(complete.values())-sum(achieved.values()), unsuccessful=offered-sum(complete.values()),
                **achieved, limiting='+'.join(k for k, v in rates.items() if v == limit),
                balanced_s=round(float(limit), 4),
                **{'perfect_' + k: round(float(v), 4) for k, v in best_other.items()})


def prices():
    for name in ('offer_demand', 'single_a_demand', 'process_demand', 'role_routes',
                 'commands_routes', 'layout_routes', 'seal_routes'):
        for arm, cells in grouped(name).items():
            if name == 'single_a_demand' and arm in ('D', 'DS', 'DC'):
                continue
            yield score(name, arm, cells)


if __name__ == '__main__':
    rows = list(prices())
    writer = csv.DictWriter(sys.stdout, fieldnames=rows[0], lineterminator='\n')
    writer.writeheader()
    writer.writerows(rows)
