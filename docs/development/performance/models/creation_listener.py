"""Separate a listener's own clock from the permits blocked on it.

All demands are ms per physical creation. Each permit can lose a given
interval only once. No scheduler delay is charged as CPU. Run this file on
its own for the two read-controlled orders on A and C.
"""
import csv
import math
from pathlib import Path


def exposure(permits, wait_ms, shortfall_ms, backend_credit_ms, recovered_share):
    """Required mean number of distinct dependent permits per lost listener ms.

    Credit only the part of backend time not included in the listener exposure.
    A result greater than the available permits rejects this mechanism.

    >>> exposure(4, 3, 14, 2, 1)
    (4.0, True)
    >>> exposure(4, 3, 14.1, 2, 1)[1]
    False
    >>> exposure(4, 3, 14, 2, 0)
    (inf, False)
    >>> exposure(4, 3, 14, 14, 0)
    (0.0, True)
    """
    if (not isinstance(permits, int) or permits < 1 or not 0 <= recovered_share <= 1
            or any(v < 0 or not math.isfinite(v) for v in (wait_ms, shortfall_ms, backend_credit_ms))):
        raise ValueError('Invalid demand')
    need = max(0, shortfall_ms - backend_credit_ms)
    lost = wait_ms * recovered_share
    multiplicity = need / lost if lost else math.inf if need else 0.0
    return multiplicity, multiplicity <= permits


def prices(row):
    n = int(row['births'])
    m = int(row['timely'])
    seats = int(row['outer'])
    if not 0 < m <= n == int(row['both']):
        raise ValueError('Incomplete publication or receipt')
    pg = float(row['pg_create_wait_ms'])
    run = float(row['writer_cpu_ms'])
    wait = float(row['writer_wait_ms'])
    budget = 10 * m / n
    shortage = max(0.0, float(row['request_ms']) - seats * budget)
    if not math.isclose(shortage, max(0.0, -float(row['outer_room_ms'])), abs_tol=0.00002):
        raise ValueError('Inconsistent permit accounting')
    maximum = pg + seats * wait
    # Conditional on a proportional workload and no change in aggregate CPU.
    return dict(loop=run + wait, budget=budget, shortage=shortage,
                loop_excess=max(0, run + wait - budget),
                max_direct=maximum, after_direct=max(0, shortage - maximum),
                min_fraction=shortage / maximum if maximum else math.inf,
                **{key: exposure(seats, wait, shortage, fraction*pg, 1)[0]
                   for key, fraction in [('no_pg', 0), ('half_pg', .5), ('full_pg', 1)]})


if __name__ == '__main__':
    with Path(__file__).with_name('creation_processes.csv').open() as stream:
        for i, record in enumerate(csv.DictReader(stream)):
            result = prices(record)
            if not i:
                print('series arm', *result)
            print(record['series'], record['mixed'], *(round(v, 4) for v in result.values()))
