"""Count all mounted Character probes, separately from the accepted native repetitions."""

import argparse
import csv
import sys
from hashlib import sha256
from math import ceil
from pathlib import Path

from character_entries import load, number, obj


BASE = 'cdb3143d4867ffc8b3ab21f787aeaa5baf0f53b9'
PATCH = 'e87f8a45e809e9be874350f5b6d8d287aa4fb9b6df3f8de279342bc3dbe682c5'
AXES = ('realms', 'inbound', 'revisions', 'posts', 'reactions')
SCALES = (64, 512, 4096)
PHASES = ('direct', 'directory', 'credit', 'overview')


def capture(folder, index):
    file = folder / f'w1-axis-{index}.jsonl'
    entries, bad = load(file)
    start = dict(event='start', index=index, scales=list(SCALES), repetitions=5, warmups=1)
    ready = entries[1] if len(entries) > 1 else {}
    kinds = [r.get('event') for r in entries]
    clocks = [r for r in entries if r.get('event') == 'visit']
    ordered = (not bad and len(entries) >= 2 and entries[0] == start and
               kinds[1] == 'ready' and number(ready.get('setupMs')) and
               all(r.get('index') == index for r in entries) and
               [r.get('repetition') for r in clocks] == list(range(len(clocks))))
    initial = ready.get('original')
    if not isinstance(initial, list) or len(initial) != len(AXES) or not all(map(number, initial)):
        initial = [None] * len(AXES)
        ordered = False
    samples = entries[-1].get('samples', []) if entries and kinds[-1] == 'cost' else []
    ordered &= [s.get('scale') for s in samples] == list(SCALES)
    template = ['start', 'ready']
    output = []
    for scale in SCALES:
        pop = [r for r in entries if r.get('event') == 'population' and r.get('scale') == scale]
        independent = (len(pop) == 1 and pop[0].get('delta') ==
                       [scale if j == index else 0 for j in range(len(AXES))])
        visits = [r for r in clocks if r.get('scale') == scale]
        template.extend(['population', *(['visit'] * len(visits))])
        completed = [v for v in visits if v.get('done') is True and number(v.get('elapsed')) and
                     number(v.get('cpu')) and len(v.get('phases', ())) == 4 and
                     all(map(number, v['phases'])) and sum(v['phases']) <= v['elapsed'] + .001]
        cost = next((s for s in samples if s.get('scale') == scale), {})
        repetitions = cost.get('repetitions', ())
        costs = [r for r in repetitions if isinstance(r, list) and len(r) == 3 and all(map(number, r))]
        seed = obj(cost.get('seeding'))
        native = ('rows', 'blocks', 'statements', 'requestBytes', 'responseBytes')
        setup = ('statements', 'rowsWritten', 'growMs', 'vacuumMs', 'settleMs')
        valid = (independent and len(completed) == len(visits) >= 6 and len(costs) == len(repetitions) == 5
                 and all(number(cost.get(k)) for k in native) and all(number(seed.get(k)) for k in setup))
        # The harness can discard cold backends between accepted samples.
        # Keep every timed attempt, including warmup. No timing can be assigned
        # to an accepted sample without its ordinal in the harness.
        row = dict(axis=AXES[index], scale=scale, independent=int(independent),
                   initial=initial[index], setup_ms=ready.get('setupMs') if scale == 64 else None,
                   originals=max(6, len(visits)), issued=len(visits), timed=len(completed),
                   extra=max(len(visits)-6, 0), native_samples=len(costs),
                   process_cpu_ms=sum(v['cpu'] for v in visits if number(v.get('cpu'))) / 1000,
                   elapsed_ms=sum(v['elapsed'] for v in visits if number(v.get('elapsed'))),
                   **{k:cost.get(k) for k in native}, **{'seed_'+k:seed.get(k) for k in setup})
        for i, metric in enumerate(native[:3]):
            values = [r[i] for r in costs]
            row[metric+'_min'] = min(values, default=None)
            row[metric+'_max'] = max(values, default=None)
        for j, name in enumerate((*PHASES, 'total')):
            values = sorted(r['phases'][j] if j < 4 else r['elapsed'] for r in completed)
            for pct in (50, 95, 99):
                rank = ceil(row['originals'] * pct / 100)
                row[f'{name}_p{pct}'] = values[rank-1] if len(values) >= rank else None
        row['complete'] = int(valid)
        output.append(row)
    for row in output:
        row['ordered'] = int(ordered and kinds == [*template, 'cost'])
    return output, initial


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path)
    args = parser.parse_args()
    root = args.root
    expected = ['test/content/subject-threads-context.test.ts',
                *(f'test/community/growth-character-axis-{i}.test.ts' for i in range(len(AXES)))]
    bound = ((root / 'revision').read_text().strip() == BASE and
             sha256((root / 'change.diff').read_bytes()).hexdigest() == PATCH and
             (root / 'tests').read_text().splitlines() == expected)
    records, errors = load(root / 'receipt.jsonl')
    wrappers = [obj(record['receipt']) for record in records if 'receipt' in record]
    receipt = wrappers[0] if len(wrappers) == 1 else {}
    resources = obj(receipt.get('resources'))
    bound &= (not errors and receipt.get('schema') == 1 and receipt.get('host') == resources.get('host') == 'c'
              and receipt.get('run') == resources.get('run') == 'mxkst7ry-d9d63e93'
              and bool(resources.get('samples')) and not receipt.get('lifetimeFailure')
              and all(r.get('nonce') == 'unified-' + root.name for r in records))
    series = [capture(root / 'artifacts', i) for i in range(len(AXES))]
    common = all(initial == series[0][1] for _, initial in series)
    entries = [dict(pinned=int(bound), wrapper_exit=receipt.get('exitCode'), same_base=int(common), **row)
               for rows, _ in series for row in rows]
    writer = csv.DictWriter(sys.stdout, fieldnames=list(entries[0]), lineterminator='\n')
    writer.writeheader()
    for row in entries:
        writer.writerow({k:round(v,3) if type(v) is float else v for k, v in row.items()})
    return int(not (bound and common and all(r['ordered'] and r['complete'] for r in entries)
                    and receipt.get('exitCode') == 0))


if __name__ == '__main__':
    raise SystemExit(main())
