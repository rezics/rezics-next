"""Price paid CPU and service as distinct constraints on creation.

The comparison holds the rest of the offer fixed. The creation-only average
includes failed requests and fixed costs. Treat it as a sensitivity, never as
a marginal estimate. If reads fall short the available budget is optimistic.
"""
import csv
import math
import sys
from pathlib import Path
from statistics import median

from capacity_service import interval, service
from creation_cycles import increments
from window_service import read, score


def required(births, timely, seconds, cores, price, capacity):
    """Scale only the missing creation rate at a retained timely fraction.

    >>> required(4500, 4320, 60, 9, 60, 11)
    {'extra_births_s': 29.1667, 'room_ms': 68.5714, 'projected_cores': 10.75}
    >>> required(6000, 6000, 60, 9, 60, 11)
    {'extra_births_s': 0, 'room_ms': None, 'projected_cores': 9.0}
    >>> required(4500, 0, 60, 9, 60, 11)
    Traceback (most recent call last):
        ...
    ValueError: Missing or inconsistent offer
    """
    if not (0 < timely <= births and min(seconds, price, capacity) > 0 and cores >= 0):
        raise ValueError('Missing or inconsistent offer')
    extra = max(0, 100 * births / timely - births / seconds)
    return dict(extra_births_s=round(extra, 4),
                room_ms=round(1000 * (capacity - cores) / extra, 4) if extra else None,
                projected_cores=round(cores + price * extra / 1000, 4))


def reference(samples):
    """Require a complete computation series and retain endpoint counts.

    >>> tick = dict(seq=1, x=352053641, cpu=5000000, wait=0, elapsed=5.1, slices=1)
    >>> row = dict(cpuReference=tick, engine=dict(local_count='1', network_count='23'))
    >>> reference([row])['cpu_median_ms']
    5.0
    >>> plain = dict(cpuReference=tick, engine={})
    >>> reference([plain])['local_min'] is None
    True
    >>> reference([plain, dict(row, cpuReference=dict(tick, seq=2))])
    Traceback (most recent call last):
        ...
    ValueError: Incomplete connection census
    >>> reference([row, row])
    Traceback (most recent call last):
        ...
    ValueError: Invalid CPU sample
    >>> reference([row, dict(row, cpuReference=dict(tick, seq=2, x=-1))])
    Traceback (most recent call last):
        ...
    ValueError: Invalid CPU sample
    """
    fields = ('n', 'cpu_median_ms', 'mad_ms', 'wait_mean_ms', 'wall_median_ms',
              'slices_mean', 'local_min', 'local_max', 'network_min', 'network_max')
    if all('cpuReference' not in row for row in samples):
        return dict.fromkeys(fields)
    ticks = [row.get('cpuReference', {}) for row in samples]
    for i, tick in enumerate(ticks):
        if (tick.get('x') != 352053641 or
                any(type(tick.get(key)) is not int or not 0 <= tick[key] < 2**53
                    for key in ('seq', 'cpu', 'wait', 'slices')) or
                tick['seq'] != ticks[0]['seq'] + i or not tick['seq'] or not tick['cpu'] or
                not math.isfinite(tick['elapsed']) or tick['elapsed'] <= 0):
            raise ValueError('Invalid CPU sample')
    keys = ('local_count', 'network_count')
    census = [key in row['engine'] for row in samples for key in keys]
    endpoints = dict.fromkeys(fields[-4:])
    if any(census):
        if not all(census):
            raise ValueError('Incomplete connection census')
        local, network = ([int(row['engine'][key]) for row in samples] for key in keys)
        if min(local + network) < 0 or any(a + b == 0 for a, b in zip(local, network)):
            raise ValueError('Invalid connection census')
        endpoints.update(local_min=min(local), local_max=max(local),
                         network_min=min(network), network_max=max(network))
    n = len(ticks)
    cpu = [row['cpu'] / 1e6 for row in ticks]
    centre = median(cpu)
    return dict(n=n, cpu_median_ms=round(centre, 5),
                mad_ms=round(median(abs(x - centre) for x in cpu), 5),
                wait_mean_ms=round(sum(row['wait'] for row in ticks) / n / 1e6, 5),
                wall_median_ms=round(median(row['elapsed'] for row in ticks), 5),
                slices_mean=round(sum(row['slices'] for row in ticks) / n, 3),
                **endpoints)


def observations(name, root, capacity=11):
    arms = sorted((*score(name, f.parent), f.parent) for f in root.glob('book-*/proof.json'))
    if not arms or arms[0][1]['profile'] != 'create-only':
        raise ValueError('Start each comparison with a creation-only offer')
    for i, (start, arm, directory) in enumerate(arms):
        if (arm['profile'] != ('book-journey' if i else 'create-only') or arm['wrong'] or
                not arm['drained'] or not arm['stable'] or arm['births'] < 1):
            raise ValueError('Require complete ordered offers and reconciled drains')
        seconds, births = arm['seconds'], arm['births']
        samples = read(directory / 'samples.json')
        end = start + 1000 * seconds
        lo, hi, errors = interval(samples, start, end)
        active = samples[lo:hi + 1]
        _, elapsed, usage = service(samples, start, end)
        _, _, through = service(samples, start, samples[-1]['time'])
        if not i:
            price = through['total'] / 1000 / births
        cores = usage['total'] / 1000 / elapsed
        engine = [r['engine'] for r in active]
        hits = increments(engine, 'blks_hit')
        if not hits:
            raise ValueError('Missing buffer observations')
        yield dict(series=name, arm=i, rate=arm['rate'], seconds=seconds, births=births,
                   timely=arm['durable_acks'], both=arm['both_15'], mixed=arm['mix_lower'],
                   missed=arm['missed'], failures=arm['failed'], late=arm['late'],
                   elapsed_ms=elapsed, start_error=errors[0], end_error=errors[1],
                   cores=round(cores, 4), capacity=capacity, warm_ms=round(price, 4),
                   hits_per_birth=round(hits / births, 4),
                   pg_ms_per_1k_hits=round(usage['postgres'] / hits, 4),
                   **required(births, arm['durable_acks'], seconds, cores, price, capacity),
                   **reference(active))


if __name__ == '__main__':
    writer = None
    seen = set()
    for arg in sys.argv[1:]:
        label, directory = arg.split('=', 1)
        if not label or label in seen:
            raise ValueError('Supply distinct named offers')
        seen.add(label)
        for row in observations(label, Path(directory)):
            if writer is None:
                writer = csv.DictWriter(sys.stdout, row, lineterminator='\n')
                writer.writeheader()
            writer.writerow(row)
