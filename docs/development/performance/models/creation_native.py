"""Price the same signed originals on two independent clones of one fixture.

With HOST=LOG arguments emit the per-block ledger. With no arguments, check
both orders in the recorded ledger and compare the same workload on each host.
The third host has procedure tracking and is only for attribution.
"""
import csv
import json
import math
import sys
from collections import defaultdict
from pathlib import Path

from creation_layout import SCHEDULE

ARMS = ('control', 'joint')
OWNERS = ('create_subject_and_revision capture_identity_epoch_key initialize_identity_birth '
          'guard_identity_epoch_birth fence_kind_type_anchor write_initial_book_body '
          'capture_original_roles enroll_original_delivery birth_holder_origin prepare_birth_holder')


def require(condition, detail):
    if not condition:
        raise ValueError(detail)


def profile(records):
    """Extract nonoverlapping counters. Never add procedural times to CPU."""
    items = defaultdict(list)
    for row in records['bill']:
        items[row['arm'], row['block']].extend(row['items'])
    result = {}
    for row in records['balance']:
        key = row['arm'], row['block']
        values = items[key]
        require(key not in result and row['valid'] and not row['missing'] and not row['negative']
                and len(values) == row['changed'], 'Incomplete procedure counters')
        sums = defaultdict(float)
        for layer, name, fields in values:
            if layer == 'procedure':
                sums['calls'] += fields[0]
                sums['self_ms'] += fields[1]
                sums[name] += fields[1]
            elif layer == 'table':
                sums['indexes'] += fields[4]
        result[key] = dict(calls=int(sums['calls']), scans=int(sums['indexes']),
                           self_ms=round(sums['self_ms'], 6), seal_ms=sums['semantic.seal_record_source_set'],
                           write_ms=sums['semantic.write_initial_book_body'],
                           freshness_ms=sums['search.maintain_freshness_home'])
    require(set(items) == set(result), 'Unmatched counters')
    return result


def extract(host, path):
    events = defaultdict(list)
    for line in path.read_text(errors='replace').splitlines():
        if line.startswith('NativePair '):
            _, key, payload = line.split(' ', 2)
            events[key].append(json.loads(payload))
    n = 64 if host == 'C' else 80
    count = 32 + n * 8
    owners = ['semantic.' + k for k in OWNERS.split()]
    require(not events['failure'] and events['settings'] == [
        dict(background=3500, warm=32, size=n, owners=owners, access='native')
    ] and events['complete'] == [dict(count=count, changed=[])], 'Ineligible study')
    require(len(events['verified']) == len(events['tables']) == len(events['warm']) == 2, 'Incomplete audits')
    for index, arm in enumerate(ARMS):
        require(events['verified'][index] == dict(arm=arm, rows=count, roles=count*12 + 8*n,
                                                 typed=index*count, compact=count, homes=count, replays=8),
                'Incomplete signed recovery or packet audit')
        require(dict(name=arm, n=32, derived=index*32) in events['warm'], 'Wrong warmup')
    before, after = events['tables']
    require((before['arm'], after['arm']) == ARMS and len(before['totals']) == 48
            and before['totals'] == after['totals'], 'Changed table counts')
    counters = profile(events)
    require(len(counters) == (16 if host == 'C' else 0), 'Changed observation mode')
    require(len(events['price']) == len(events['install']) == 16, 'Incomplete pairing')
    for row, audit in zip(events['price'], events['install']):
        arm, block = row['arm'], row['block']
        require((arm, block) == (audit['arm'], audit['block']) and row['round'] == block // 4
                and audit['derived'] == n * ARMS.index(arm), 'Wrong plan or order')
        costs = counters.get((arm, block), {})
        yield dict(host=host, block=block, arm=arm, width=row['width'], labels=row['labels'], n=row['n'],
                   opens=row['opens'], clean=row['clean'], commits=row['commits'], submissions=row['submitted'],
                   input_bytes=audit['bytes'], cpu_us=row['cpu']['total'], postgres_us=row['cpu']['postgres'],
                   application_us=row['cpu']['application'], wal_bytes=row['wal'], wall_ms=round(row['ms'], 6),
                   request_ms=round(row['elapsed'], 6), entry_ms=round(row['entry'], 6), body_ms=round(row['body'], 6),
                   study_rows=sum(before['totals'].values()),
                   **{k: costs.get(k, '') for k in ('calls', 'scans', 'self_ms', 'seal_ms', 'write_ms', 'freshness_ms')})


def pairs(host, rows):
    require(host in ('A', 'B', 'C') and len(rows) == 16, 'Expected eight pairs per host')
    n = 64 if host == 'C' else 80
    for i, shape in enumerate(SCHEDULE + SCHEDULE[::-1]):
        pair = rows[2*i:2*i+2]
        if (i >= 4) != (host == 'B'):
            pair = pair[::-1]
        for expected, row in zip(ARMS, pair):
            require((int(row['block']), row['arm'], int(row['width']), int(row['labels']), int(row['n']))
                    == (i, expected, *shape, n), 'Incorrect workload or order')
            opens, clean = int(row['opens']), int(row['clean'])
            require(0 <= clean <= n and opens >= 2*n - clean and n <= int(row['commits']) <= opens,
                    'Uncharged attempts')
            for k in ('input_bytes', 'cpu_us', 'postgres_us', 'application_us', 'wall_ms', 'request_ms'):
                require(math.isfinite(float(row[k])) and float(row[k]) > 0, 'Invalid cost')
        yield shape, pair


def summary(rows):
    hosts = defaultdict(list)
    for row in rows:
        hosts[row['host']].append(row)
    for host, group in hosts.items():
        blocks = list(pairs(host, group))
        for width, labels in SCHEDULE:
            for arm in ARMS:
                matches = [r for key, pair in blocks if key == (width, labels) for r in pair if r['arm'] == arm]
                n = sum(int(r['n']) for r in matches)
                keys = ['opens', 'input_bytes', 'cpu_us', 'postgres_us', 'request_ms', 'body_ms']
                if host == 'C':
                    keys += ['calls', 'scans', 'self_ms', 'seal_ms', 'write_ms', 'freshness_ms']
                values = [sum(float(r[k]) for r in matches) / (n * (1000 if k.endswith('_us') else 1)) for k in keys]
                print(host, width, labels, arm, *(round(v, 4) for v in values))


if __name__ == '__main__':
    if len(sys.argv) == 1:
        print('host width labels arm opens bytes cpu_ms postgres_ms request_ms body_ms '
              '[calls scans self_ms seal_ms write_ms freshness_ms]')
        with Path(__file__).with_suffix('.csv').open() as stream:
            summary(csv.DictReader(stream))
    else:
        writer = None
        for arg in sys.argv[1:]:
            name, filename = arg.split('=', 1)
            entries = list(extract(name, Path(filename)))
            list(pairs(name, entries))
            if writer is None:
                writer = csv.DictWriter(sys.stdout, entries[0].keys(), lineterminator='\n')
                writer.writeheader()
            writer.writerows(entries)
