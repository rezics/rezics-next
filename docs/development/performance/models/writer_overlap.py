"""Separate arrival exposure, duration-biased overlap and clean transaction cost on one listener."""
import argparse
import csv
import statistics
import sys
from pathlib import Path

from journey_stages import distribution
from single_a_demand import read_file


def summarize(arm, pad=2):
    report = read_file(arm, 'report')
    start = report['windowStartMs']
    stop = start + report['durationSeconds'] * 1000
    trace = read_file(arm, 'request-work')['requests']
    workers = read_file(arm, 'birth-intervals')
    if read_file(arm, 'summary')['listenerCount'] != 1 or len(trace) >= 53000 or workers['dropped']:
        raise ValueError('Need one listener and complete traces')
    peers = [r for r in trace if r['route'] == 'create']
    offsets = [r['at'] - r['start'] for r in peers]
    if not offsets or max(offsets) - min(offsets) > pad:
        raise ValueError('Listener clocks do not align')
    relays = [(w['relay']['run'], w['relay']['end']) for w in workers['rows']]
    if any(a > b for a, b in relays):
        raise ValueError('Reversed relay interval')
    charges, rows = [], []
    for r in peers:
        at, begin = r['at'], r['start']
        if not start <= at < stop:
            continue
        finish = begin + r['elapsed']
        errors = r.get('errors', [])
        timing = r['timing']
        if len(errors) >= 256 or finish < begin or abs(sum(timing['phases_ms'].values()) - timing['elapsed_ms']) > .01:
            raise ValueError('Incomplete request')
        others = [(s['start'], s['start'] + s['elapsed']) for s in peers if r is not s]
        # Monotonic listener times, half-open. Include peers crossing the offer edges.
        active = sum(a <= begin < b for a, b in others)
        overlap = any(a < finish and begin < b for a, b in others)
        same_time = any(a + pad <= at < b - pad for a, b in relays)
        possible = any(a - pad <= at < b + pad for a, b in relays)
        during = any(a - pad < at + r['elapsed'] and at < b + pad for a, b in relays)
        clean = r['status'] == 201 and r.get('combinedBirth') and not errors and not timing['contention_retries']
        if clean:
            # Sum exclusive phase counters. Exclude time minting, preparation and the home gate.
            charges.append(sum(timing['phases_ms'][k] for k in ('transaction_pool_wait', 'transaction_body', 'commit')))
        rows.append((active, overlap, same_time, possible, during,
                     sum(e[1] == '40001' for e in errors), int(r['status'] != 201)))
    result = {'arm': arm.name, 'http': len(rows), 'clean': len(charges),
              'mean_ms': round(statistics.mean(charges), 3), **distribution('clean_ms', charges)}
    for name, cohort in (
        ('all', rows),
        ('alone', [r for r in rows if not r[1]]),
        ('neither', [r for r in rows if not r[1] and not r[4]]),
        ('at_zero', [r for r in rows if not r[0]]),
        ('at_one', [r for r in rows if r[0] == 1]),
        ('at_many', [r for r in rows if r[0] >= 2]),
        ('relay_at', [r for r in rows if r[2]]),
        ('no_relay_at', [r for r in rows if not r[3]]),
        ('unclear_at', [r for r in rows if r[3] and not r[2]]),
    ):
        result[name + '_n'] = len(cohort)
        result[name + '_affected'] = sum(bool(r[5]) for r in cohort)
        result[name + '_reports'] = sum(r[5] for r in cohort)
        result[name + '_failed'] = sum(r[6] for r in cohort)
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('arms', type=Path, nargs='+')
    results = [summarize(arm) for arm in parser.parse_args().arms]
    writer = csv.DictWriter(sys.stdout, fieldnames=list(results[0]), lineterminator='\n')
    writer.writeheader()
    writer.writerows(results)
