"""Assign the managed lab's existing CPU budget to the two deployed roles."""

from argparse import ArgumentParser
import os
from pathlib import Path


def processors(spec):
    result = set()
    for item in spec.strip().split(','):
        low, _, high = item.partition('-')
        if not low.isdecimal() or not (high or low).isdecimal():
            raise ValueError('Invalid CPU list')
        first, last = int(low), int(high or low)
        if not 0 <= first <= last < 65536:
            raise ValueError('Invalid CPU range')
        result.update(range(first, last + 1))
    return result


def label(group):
    return ','.join(map(str, sorted(group)))


def place(primary, publisher):
    allowed = set(os.sched_getaffinity(0))
    if not primary or not publisher or not (primary | publisher) <= allowed:
        raise ValueError('Choose nonempty CPU sets within the assigned check')
    if primary != publisher:
        for cpu in primary:
            siblings = Path(f'/sys/devices/system/cpu/cpu{cpu}/topology/thread_siblings_list')
            if cpu in publisher or processors(siblings.read_text()) & publisher:
                raise ValueError('Separate publisher CPUs must use different physical cores')
    for group in (publisher, primary):
        os.sched_setaffinity(0, group)
        if set(os.sched_getaffinity(0)) != group:
            raise RuntimeError('CPU assignment failed')
    mode = 'shared' if primary == publisher else 'split'
    os.environ.update(
        REZICS_CAPACITY_PRIMARY_CPUS=label(primary),
        REZICS_CAPACITY_PUBLISHER_CPUS=label(publisher),
        REZICS_CAPACITY_CPU_PROFILE=mode,
        REZICS_CAPACITY_CLOCK_HZ=str(os.sysconf('SC_CLK_TCK')),
    )
    print(f'Placement {mode} primary={label(primary)} publisher={label(publisher)}', flush=True)


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--primary', required=True, type=processors, help='API, database, issuer and observer')
    parser.add_argument('--publisher', required=True, type=processors, help='Worker and search engine')
    options = parser.parse_args()
    if not all(os.environ.get(k) for k in ('KERNEL_CHECK_ON_REMOTE', 'REZICS_CAPACITY_RATE', 'REZICS_CAPACITY_RUN')):
        parser.error('Use the managed capacity runner with an explicit rate and run name')
    place(options.primary, options.publisher)
    os.execvp('bun', ['bun', 'run', '--cwd', 'services/kernel', 'check', '--tests-only',
                       'test/performance/book-capacity.test.ts'])
