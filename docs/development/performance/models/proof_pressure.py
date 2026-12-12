"""Price two opportunities for a fresh Book proof from same-host diagnostic intervals.

The replay uses each actual interval. The independent sensitivity holds duration
marks fixed and varies only the rate of relevant publication starts. It does not
simulate throughput, causal dependence, rank continuity or retries of a visit.
"""
import csv
import argparse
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


def reversal(rows):
    """Keep forward duration marks fixed when pricing the reversed pair."""
    if [r['arm'] for r in rows] != ['1', '2', '3', '4']:
        raise ValueError('Expected the four ordered arms')
    before, after = rows[:2], rows[2:]
    def total(group, key):
        return math.fsum(float(r[key]) for r in group)
    attempts = total(before, 'attempts')
    captures = total(after, 'captures')
    for side, cohort in [('forward', before), ('reverse', after)]:
        rate = total(cohort, 'attempts') / total(cohort, 'seconds')
        for cut in ('inner', 'outer'):
            first, either = opportunities(rate, total(before, cut + '_sum_ms') / attempts,
                                          total(before, cut + '_min60_ms') / attempts)
            yield dict(rate_source=side, rate=rate, duration=cut,
                       estimated_pending=1-first, estimated_both=1-either,
                       observed_retry=total(after, 'retried') / captures,
                       observed_both=total(after, 'lost_pending_twice') / captures)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--reversal', action='store_true')
    options = parser.parse_args()
    with Path(__file__).with_name('role_births.csv').open() as handle:
        rows = list(csv.DictReader(handle))
    result = list(price(rows))
    if options.reversal:
        result = list(reversal(rows))
    writer = csv.DictWriter(sys.stdout, fieldnames=list(result[0]), lineterminator='\n')
    writer.writeheader()
    for row in result:
        writer.writerow({k: round(v, 6) if isinstance(v, float) else v for k, v in row.items()})
