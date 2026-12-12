"""Reconcile the mounted retirement offer and separate, rolled back EXPLAIN comparisons."""

import json
from pathlib import Path
import sys

from fleet_placement import load
from removal_cost import models
from removal_receipt import RANGE, need, read, write
from retirement_projection import paid_turns


def plans(path):
    data = [json.loads(line) for line in path.read_text().splitlines()]
    sizes = (800, 2500, 6400, 12800)
    need(len(data) == len(sizes) * (2*len(RANGE)+1))
    exams = iter(data)
    for size in sizes:
        for stats in ('inherited', 'fresh'):
            for slot, arm in enumerate(RANGE):
                r = next(exams)
                need((r['size'], r['stats'], r['slot'], r['arm']) == (size, stats, slot, arm))
                need(r['restored'] and r['changed'] == 100)
                terms = r['terms']
                # The issuer exports Actual Rows and rows removed multiplied
                # by Actual Loops once. Parent buffer totals include children.
                sources = [t for t in terms if t['relation'] and t['kind'] != 'ModifyTable']
                selected, = [t for t in sources if t['part'] == 'select']
                target, = [t for t in sources if t['part'] == 'remove']
                removed, = [t for t in terms if t['relation'] and t['kind'] == 'ModifyTable']
                need(removed['rows'] == selected['rows'] == 100)
                yield dict(size=size, stats=stats, slot=slot, arm=arm, selected=selected['rows'],
                           removed=removed['rows'], restored=int(r['restored']),
                           shape=target['kind'], index=target['index'], loops=target['loops'],
                           target=target['rows'], skipped=target['skipped'],
                           rejected=sum(t['join'] for t in terms if t['part']=='remove'),
                           hit=target['hit'], disk=target['read'], plan_ms=r['planMs'], ms=r['ms'])
        need(next(exams) == dict(size=size, closed=True))


def main():
    source, folder = map(Path, sys.argv[1:])
    ledger = source / 'retirement.jsonl'
    cases, pairs = read(ledger, RANGE)
    probes = list(plans(source / 'plans.jsonl'))
    folder.mkdir(parents=True)
    write(folder/'range_trials.csv', cases)
    write(folder/'range_pairs.csv', pairs)
    write(folder/'range_turns.csv', list(paid_turns(ledger)))
    write(folder/'range_plans.csv', probes)
    write(folder/'range_cost.csv', list(models(load(folder, 'range_turns'), RANGE)))


if __name__ == '__main__':
    main()
