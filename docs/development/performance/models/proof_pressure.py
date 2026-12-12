"""Price two opportunities for a fresh Book proof from same-host diagnostic intervals.

The replay uses each actual interval. The independent sensitivity holds duration
marks fixed and varies only the rate of relevant publication starts. It does not
simulate throughput, causal dependence, rank continuity or retries of a visit.
"""
import csv
import math
from pathlib import Path
import sys


def opportunities(rate, mean, extra):
    """Clear on the first attempt, or on either of two attempts 60 ms apart.

    For an interval of length t the forbidden start sets have union length
    t + min(t, 60). Use inclusion-exclusion on the two Poisson void events.
    """
    if not (0 <= rate < math.inf and 0 <= extra <= min(mean, 60) and mean < math.inf):
        raise ValueError('Expected nonnegative rate and bounded mean overlap increment')
    first = math.exp(-rate * mean / 1000)
    either = first * (1 - math.expm1(-rate * extra / 1000))
    return first, either


def price(rows):
    def total(name):
        return math.fsum(float(r[name]) for r in rows)

    if not rows or any(float(r['clock_ok']) != 1 or int(r['uncertain']) or
                       int(r['attempts']) != int(r['inner_n']) or int(r['attempts']) != int(r['outer_n'])
                       for r in rows):
        raise ValueError('Require complete duration cohorts and aligned listener clocks')
    seconds = total('seconds')
    attempts = total('attempts')
    if attempts <= 0 or seconds <= .06 * len(rows):
        raise ValueError('Empty offer')
    for boundary in ('inner', 'outer'):
        mean = total(boundary + '_sum_ms') / attempts
        extra = total(boundary + '_min60_ms') / attempts
        for rate in (attempts / seconds, 6, 10, 25, 50, 100):
            first, either = opportunities(rate, mean, extra)
            yield {
                'boundary': boundary,
                'mean_ms': mean,
                'extra_ms': extra,
                'relevant_starts_s': rate,
                'poisson_first_clear': first,
                'poisson_either_clear': either,
                'uniform_first_clear': 1 - total(boundary + '_union_ms') / (1000 * seconds)
                    if rate == attempts / seconds else None,
                'uniform_either_clear': 1 - total(boundary + '_both_60_ms') / (1000 * seconds - 60 * len(rows))
                    if rate == attempts / seconds else None,
            }


if __name__ == '__main__':
    with Path(__file__).with_name('role_births.csv').open() as handle:
        result = list(price(list(csv.DictReader(handle))))
    writer = csv.DictWriter(sys.stdout, fieldnames=list(result[0]), lineterminator='\n')
    writer.writeheader()
    for row in result:
        writer.writerow({k: round(v, 6) if isinstance(v, float) else v for k, v in row.items()})
