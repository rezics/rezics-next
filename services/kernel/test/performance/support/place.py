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


def siblings(cpu):
    return processors(Path(f'/sys/devices/system/cpu/cpu{cpu}/topology/thread_siblings_list').read_text())


def partition(allowed, count, topology=siblings):
    """Keep all assigned CPUs. A core and its available siblings belong to one role."""
    if count == 0:
        return allowed, allowed
    if not 0 < count < len(allowed):
        raise ValueError('Leave at least one CPU for the primary')
    allocations = {0: set()}
    visited = set()
    for cpu in sorted(allowed, reverse=True):
        if cpu in visited:
            continue
        core = topology(cpu) & allowed
        if cpu not in core or visited & core:
            raise ValueError('Inconsistent physical CPU topology')
        visited.update(core)
        for width, chosen in list(allocations.items()):
            total = width + len(core)
            if total == count:
                publisher = chosen | core
                return allowed - publisher, publisher
            if total < count:
                allocations.setdefault(total, chosen | core)
    raise ValueError('Cannot reserve that many logical CPUs without splitting physical siblings')


def place(primary, publisher):
    allowed = set(os.sched_getaffinity(0))
    if not primary or not publisher or not (primary | publisher) <= allowed:
        raise ValueError('Choose nonempty CPU sets within the assigned check')
    if primary != publisher:
        for cpu in primary:
            if cpu in publisher or siblings(cpu) & publisher:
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
    selection = parser.add_mutually_exclusive_group(required=True)
    selection.add_argument('--primary', type=processors, help='API, database, issuer and observer')
    selection.add_argument('--reserve', type=int, help='Publisher CPUs from the current assignment, zero to share all')
    parser.add_argument('--publisher', type=processors, help='Worker and search engine')
    options = parser.parse_args()
    if not all(os.environ.get(k) for k in ('KERNEL_CHECK_ON_REMOTE', 'REZICS_CAPACITY_RATE', 'REZICS_CAPACITY_RUN')):
        parser.error('Use the managed capacity runner with an explicit rate and run name')
    if options.reserve is not None:
        if options.publisher is not None:
            parser.error('--reserve selects both CPU sets')
        place(*partition(set(os.sched_getaffinity(0)), options.reserve))
    else:
        if options.publisher is None:
            parser.error('Supply --publisher with --primary')
        place(options.primary, options.publisher)
    os.execvp('bun', ['bun', 'run', '--cwd', 'services/kernel', 'check', '--tests-only',
                       'test/performance/book-capacity.test.ts'])
