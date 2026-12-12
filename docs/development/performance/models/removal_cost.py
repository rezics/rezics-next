"""Can a constant retirement page price transfer across orders and populations?"""

import csv
import sys

from removal_receipt import SEQUENCE
from retirement_projection import elapsed, threshold, turns
from fleet_placement import HERE, load


def steady(records, shape, slot, sequence=SEQUENCE):
    """Exclude setup, the physical deletion, empty probes and mixed pages."""
    arm = sequence[slot]
    matching = [row for row in records if row['shape'] == shape and int(row['slot']) == slot]
    if not matching or matching[-1]['remaining'] != '0' or matching[-1]['finalCommits'] != '1':
        raise ValueError('Incomplete removal')
    result = []
    for ordinal, row in enumerate(matching):
        if row['arm'] != arm or int(row['turn']) != ordinal+1:
            raise ValueError('Wrong order or arm')
        if any(int(row[k]) for k in ('deletes', 'empty', 'mixed')):
            continue
        n = int(row['pages'])
        if int(row['removed']) != n*100 or n < 1:
            raise ValueError('Partial page in steady interval')
        # Mean outstanding 100-key pages immediately before each deletion.
        demand = int(row['remaining'])/100 + (n+1)/2
        result.append((n, demand, float(row['pageSqlMs'])/n, float(row['ms'])/n))
    return result


def average(rows, index):
    return sum(r[0]*r[index] for r in rows)/sum(r[0] for r in rows)


def fit(rows):
    # Weight the cost of each turn by its pages. Do not pretend pages in
    # the same turn are independent latency observations.
    x, y = average(rows, 1), average(rows, 2)
    slope = (sum(n*(demand-x)*(sql-y) for n, demand, sql, _ in rows)
             / sum(n*(demand-x)**2 for n, demand, _, _ in rows))
    return y, y - x*slope, slope


def models(records, sequence=SEQUENCE):
    fleet = next(r for r in load(HERE, 'fleet_retirement')
                 if r['case']=='all_roots' and int(r['objects'])==10**10)
    total_pages = int(fleet['pages'])
    limit = threshold(total_pages)
    for train, hold in ((0, 3), (1, 2)):
        training = steady(records, 'long', train, sequence)
        if len(training) < 2:
            # Preserve the observations, but do not estimate a slope from one turn.
            const = average(training, 2) if training else None
            floor = slope = None
        else:
            const, floor, slope = fit(training)
        for slot in (train, hold):
            for shape in ('long', 'clean'):
                rows = steady(records, shape, slot, sequence)
                n = sum(r[0] for r in rows)
                sql, ms = (average(rows, 2), average(rows, 3)) if n else (None, None)
                def mae(b, a):
                    if not n or b is None:
                        return None
                    return sum(w*abs(b+a*x-y) for w, x, y, _ in rows) / n
                yield dict(arm=sequence[slot], slot=slot, shape=shape,
                           fit=int(slot==train and shape=='long'), steady_turns=len(rows), pages=n,
                           sql_ms=sql, measured_ms=ms, non_page_sql_ms=ms-sql if n else None,
                           constant=const, intercept=floor, slope=slope,
                           constant_mae=mae(const, 0), size_mae=mae(floor, slope),
                           hours_if_flat=elapsed(total_pages, ms)/3_600_000 if n else None,
                           hours_if_page_sql_free=elapsed(total_pages, ms-sql)/3_600_000 if n else None,
                           budget_ms=limit, remaining_after_free_ms=ms-sql-limit if n else None,
                           bursts_if_flat=turns(total_pages, ms) if n else None)


if __name__ == '__main__':
    rows = list(models(load(HERE, 'removal_turns')))
    out = csv.DictWriter(sys.stdout, fieldnames=list(rows[0]), lineterminator='\n')
    out.writeheader()
    for row in rows:
        out.writerow({k: round(v, 5) if isinstance(v, float) else v for k, v in row.items()})
