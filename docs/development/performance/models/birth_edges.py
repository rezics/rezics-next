"""Reduce the directional experiment on two disjoint signed Book commands.

Each input is label=log. A last observed write marks a boundary. It does
not identify the precise physical page or a victim in a natural schedule.
"""
from collections import Counter
from itertools import product
from pathlib import Path
import csv
import json
import sys


CUTS = ('opening', 'grants', 'fence', 'close', 'COMMIT')
GAPS = ('any', 'near', 'mid', 'tail', 'far')


def records(path, marker):
    for line in path.read_text(encoding='utf-8', errors='replace').splitlines():
        if line.startswith(marker):
            yield json.loads(line[len(marker):])


def summarize(label, path):
    calibration = Counter((r['read'], r['armed'], r['outcome'])
                          for r in records(path, 'Birth calibration '))
    if calibration != Counter((r, w, 'write-edge' if r and w else 'none')
                              for r, w in product((False, True), repeat=2)):
        raise ValueError('Missing or failed calibration')
    groups = Counter()
    trials = Counter()
    for i, r in enumerate(records(path, 'Birth direction ')):
        arm = r['armed']
        hit = r['cause'] == 'write-edge'
        table = r.get('table', '')
        if (r['round'] != i or type(arm) is not bool or
                (hit and (not arm or not table or r['writerRetries'] < 1)) or
                (not hit and (r['cause'] != 'through' or r['phase'] != 'COMMIT'))):
            raise ValueError('Unexpected outcome before release')
        trials[r['cut'], r['placement'], r['reader'], arm] += 1
        queue = 'semantic.partition_subjects_canonical_unannounced:page' in r.get('locks', ())
        groups[r['cut'], r['placement'], int(arm), r['phase'], table, int(queue)] += 1
    cells = product(CUTS, GAPS, (0, 1), (False, True))
    if (not trials or sum(trials.values()) % 100 or
            trials != Counter({k: sum(trials.values()) // 100 for k in cells})):
        raise ValueError('Unbalanced schedule')
    for (cut, gap, arm, phase, table, queue), n in sorted(groups.items()):
        yield dict(series=label, cut=cut, gap=gap, armed=arm, phase=phase,
                   last_write=table, announcement_page=queue, pairs=n)


if __name__ == '__main__':
    output = None
    for arg in sys.argv[1:]:
        label, source = arg.split('=', 1)
        for row in summarize(label, Path(source)):
            if output is None:
                output = csv.DictWriter(sys.stdout, row, lineterminator='\n')
                output.writeheader()
            output.writerow(row)
