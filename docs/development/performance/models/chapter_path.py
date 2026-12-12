"""Reconcile each isolated J3 reading session, including failed and unissued moves."""
import argparse
import csv
import json
import math
import re
import sys
from collections import Counter
from pathlib import Path

sys.dont_write_bytecode = True
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('log', type=Path)
parser.add_argument('--out', type=Path, required=True)
parser.add_argument('--order', choices=['ABBA', 'AB', 'A', 'B'], default='ABBA')
args = parser.parse_args()
import sustained_reading as owner

expected = {'ABBA': ['A1', 'B1', 'B2', 'A2'], 'AB': ['A1', 'B1'], 'A': ['A1'], 'B': ['B1']}[args.order]
events = {key: {} for key in expected}
passed = Counter()
seen = []
blocks = []
phrase = 'warm Next, exact history and withdrawal across a sustained published Book session '
pass_line = re.compile(r'^\(pass\) (?:.* > )?' + phrase + r'([AB][12])(?:\s|$)')
with args.log.open(errors='replace') as log:
    for line in log:
        mark = pass_line.match(line)
        if mark:
            if mark[1] not in events:
                raise ValueError('Unexpected J3 pass outside the selected sequence')
            passed[mark[1]] += 1
        if not line.startswith('j3-observation '):
            continue
        item = json.loads(line.partition(' ')[2])
        key = item.pop('trial', None)
        event = item.pop('event')
        if key not in events:
            raise ValueError('Unlabelled or duplicate selection outside the selected J3 sequence')
        if not blocks or blocks[-1] != key:
            blocks.append(key)
        if event == 'plan':
            seen.append(key)
        events[key].setdefault(event, []).append(item)


def percentile(items, probability):
    return round(sorted(items)[math.ceil(len(items) * probability) - 1], 3) if items else None


def save(path, rows):
    if not rows:
        return
    with path.open('x', newline='') as output:
        writer = csv.DictWriter(output, fieldnames=list(rows[0]), lineterminator='\n')
        writer.writeheader()
        writer.writerows(rows)


args.out.mkdir(parents=True, exist_ok=False)
manifest = []
prices = []
for key, data in events.items():
    folder = args.out / key
    folder.mkdir()
    plan = data.get('plan', []) == [owner.PLAN]
    turns = data.get('turn', [])
    path = data.get('path-price', [])
    counts = Counter(t['action'] for t in turns)
    if counts - Counter(owner.ACTIONS) or passed[key] > 1 or any(
        len(data.get(k, [])) > 1 for k in ('plan', 'complete', 'total', 'checkpoint')
    ):
        raise ValueError('Repeated J3 session or excess turns')
    recorded = [row['action'] for row in path] == [t['action'] for t in turns]
    measured = sum(p['measured'] and p['flushed'] for p in path)
    completion = data.get('complete', [{}])[0].get('valid') is True
    correct = sum(t.get('valid') is True for t in turns)
    eligible = (blocks == seen == expected and plan and passed[key] == 1 and completion and counts == Counter(owner.ACTIONS)
                and recorded and measured == sum(owner.ACTIONS.values()) and correct == len(turns))
    manifest.append(dict(trial=key, order_ok=blocks == seen == expected,
                         actual_order='-'.join(seen), plan=plan, pass_seen=passed[key],
                         completion=completion, turns=len(turns), correct=correct, matched=recorded,
                         measured=measured, eligible=eligible))
    for label, planned in {'all': sum(owner.ACTIONS.values()), **owner.ACTIONS}.items():
        paid = [p for p in path if label == 'all' or p['action'] == label]
        timed = [p for p in paid if p['measured'] and p['flushed'] and p['confirmed'] == 1]
        data_row = dict(trial=key, action=label, planned=planned, observed=len(paid), timed=len(timed),
                        submitted=sum(p['submitted'] for p in paid), confirmed=sum(p['confirmed'] for p in paid),
                        sql=sum(p['sql'] for p in paid), closed_sql=sum(p['closedSql'] for p in paid))
        for field in ('closedSql', 'readMs', 'handleMs'):
            values = [r[field] for r in timed]
            for p in (50, 95, 100):
                data_row[f'{field}_p{p}'] = percentile(values, p / 100)
        prices.append(data_row)
    # The original functions still price 50 offers even when no J3 session ever started.
    save(folder / 'reading_turns.csv', list(owner.measurements(turns)))
    save(folder / 'reading_calls.csv', list(owner.descriptions(turns)))
    save(folder / 'reading_components.csv', list(owner.components(turns)))
    save(folder / 'reading_waves.csv', list(owner.wave_prices(turns)))
    save(folder / 'reading_session.csv', [owner.session(data, passed[key])])
    fields = ('cycle', 'nodes', 'bodies', 'blocks', 'usedHeap', 'allNodes', 'listeners', 'documents')
    save(folder / 'reading_memory.csv', [{k: r.get(k) for k in fields} for r in data.get('memory', [])])
save(args.out / 'path_price.csv', prices)
save(args.out / 'manifest.csv', manifest)
