"""Size cross-home page exposure, retaining censored observations separately."""
from __future__ import annotations

import argparse
import csv
from pathlib import Path
import sys

from single_a_demand import read_file

HOMES = 4096


def unrelated(keys: int, leaves: int, others: int) -> float:
    """Uniform writer, each other draw uniform on all keys except this writer's key."""
    if not 1 <= leaves <= keys or keys < 2 or others < 0:
        raise ValueError("Invalid key or leaf population")
    width, remainder = divmod(keys, leaves)
    sizes = [(leaves - remainder, width), (remainder, width + 1)]
    return sum(count * size / keys * (1 - ((keys - size) / (keys - 1)) ** others)
               for count, size in sizes if count)


def model():
    for k in (1, 2, 4, 8, 16, 32):
        for pages in (12, 24, 48, 96):
            # One metadata page and an internal root. Exclude free pages and fragmentation.
            yield dict(others=k, leaves=pages, max_keys=(HOMES + pages - 1) // pages,
                       index_kib=8 * (pages + 2), unrelated_pct=round(100 * unrelated(HOMES, pages, k), 4))


def footprint(arm: Path, point: str):
    rows = [v for v in read_file(arm, 'footprint-' + point)['sizes']
            if (v['s'], v['r']) == ('core', 'partition')]
    if len(rows) != 1:
        raise ValueError("Missing home inventory")
    return int(rows[0]['indexes'])


def price(arm: Path):
    report = read_file(arm, 'report')
    start = report['windowStartMs']
    finish = start + 1000 * report['durationSeconds']
    samples = [r for r in read_file(arm, 'activity')
               if start <= r['at'] < finish and 'predicateMs' in r]
    count = seen = truncated = hidden = overlap = pages = holders = errors = promoted = 0
    for sample in samples:
        if 'predicates' not in sample or 'predicateError' in sample:
            errors += 1
            continue
        rows = sample['predicates']
        limited = len(rows) == 96
        truncated += limited
        found = False
        for lock in rows:
            if (lock['schema_name'], lock['relation'], lock['mode']) != ('core', 'partition_pkey', 'SIReadLock'):
                continue
            if lock['locktype'] == 'relation':
                promoted += 1
                continue
            if lock['locktype'] != 'page' or found or lock['waiting']:
                raise ValueError("Unexpected lock group")
            found = True
            count += lock['n']
            pages += lock['pages']
            holders += lock['holders']
            overlap += lock['holders'] > lock['pages']
        seen += found
        hidden += limited and not found
    return dict(arm=arm.name, seconds=report['durationSeconds'], samples=len(samples), errors=errors,
                truncated=truncated, unknown=hidden, relation_samples=promoted, page_samples=seen,
                page_locks=count, distinct_pages_sum=pages, distinct_pids_sum=holders, shared_at_least=overlap,
                indices_start=footprint(arm, 'before'), indices_drain=footprint(arm, 'drained'))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', nargs='?', type=Path, help='returned writer artifacts or omit for collision prices')
    root = parser.parse_args().root
    rows = list(model()) if root is None else [price(d) for d in sorted(root.glob('writer*')) if d.is_dir()]
    if not rows:
        raise ValueError('No writer arms')
    writer = csv.DictWriter(sys.stdout, fieldnames=rows[0], lineterminator='\n')
    writer.writeheader()
    writer.writerows(rows)


if __name__ == '__main__':
    main()
