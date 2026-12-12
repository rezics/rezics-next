"""Reconcile paired Character visits, including the fixed selection and withdrawal controls."""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import sys
from collections import defaultdict
from pathlib import Path

from journey_stages import distribution

BASE = "59db2b7c6db50ab4bb2938f667fd838d1c811bfa"
ARMS = ("reference", "candidate")
DIRECTIONS = ("forward", "reverse")
VIEWERS = ("guest", "outsider", "member")
LANGUAGES = ("zh-Hant", "en")
WIDTHS = (1, 8, 24)
ROUTES = ("direct", "overview")
BUDGET = 100
WARM = 6
BACKGROUND = 64
# The two historical viewer/language combinations come first in the forward sweep.
CELLS = (("guest", "zh-Hant"), ("outsider", "en"), ("guest", "en"),
         ("outsider", "zh-Hant"), ("member", "zh-Hant"), ("member", "en"))


def visits():
    for width in WIDTHS:
        for direction in DIRECTIONS:
            forward = direction == "forward"
            for viewer, language in (CELLS if forward else CELLS[::-1]):
                for round_no in range(WARM + 1):
                    for arm in (ARMS if forward else ARMS[::-1]):
                        for route in ROUTES:
                            yield dict(stage="visit", width=width, direction=direction, viewer=viewer,
                                       language=language, arm=arm, round=round_no, route=route,
                                       bodies="cold" if not round_no else "warm")
    for viewer in VIEWERS:
        for arm in ARMS:
            yield dict(stage="before", width=24, viewer=viewer, arm=arm, route="relation")
    for viewer, language in CELLS:
        for arm in ARMS:
            for route in ("overview", "direct", "missing"):
                yield dict(stage="withdrawn", width=23, viewer=viewer, language=language, arm=arm, route=route)


PLAN = [dict(id=i, **item) for i, item in enumerate(visits())]
PLAN_JSON = json.dumps(PLAN, sort_keys=True, separators=(",", ":"))
PIN = hashlib.sha256(PLAN_JSON.encode()).hexdigest()


def audit(file):
    events = [json.loads(line) for line in file.read_text().splitlines()]
    header, end = events[0], events[-1]
    if (header.get('event') != 'begin' or header.get('base') != BASE or header.get('plan') != PIN
            or header.get('treatment') != 'c36d24ed31dc2746a374f2ffd7905d426d7f848a179f55d36f8fcf463dfa4d93'
            or header.get('background') != BACKGROUND or header.get('budgetMs') != BUDGET
            or header.get('offered') != len(PLAN)):
        raise ValueError('Different schedule or source')
    if (end.get('event') != 'end' or end['issued'] != len(PLAN) or end['finished'] != len(PLAN)
            or end['unissued'] or end['failed'] or end['pricingErrors'] or end['mismatched']
            or events[-2]['event'] != 'passed' or end['observed']['outside'] or end['observed']['late']):
        raise ValueError('Incomplete ledger. Resolve missing and changed observations before pairing.')
    if [e['width'] for e in events if e['event'] == 'ready'] != list(WIDTHS):
        raise ValueError('Background settlement missing')
    if len([e for e in events if e['event'] == 'withdrawal']) != 1:
        raise ValueError('Missing live withdrawal')
    calls = [e for e in events if e['event'] in ('dispatch', 'complete')]
    expected = [(i, label) for i in range(len(PLAN)) for label in ('dispatch', 'complete')]
    if [(r['id'], r['event']) for r in calls] != expected:
        raise ValueError('Issued schedule differs')
    for slot, done in zip(PLAN, calls[1::2], strict=True):
        if (not done['correct'] or not done['costOK'] or done['outside'] or done['lateCalls']
                or done['poolCalls'] != done['sql']['calls'] or done['selection'] not in (0, None)
                or done['status'] != (404 if slot['route'] == 'missing' else 200)):
            raise ValueError('Incorrect selection, control or unaccounted cost')
        if slot['stage'] == 'visit':
            if done['selection'] != 0 or not done['cacheAfter']['base']:
                raise ValueError('Missing selection or release')
            if slot['bodies'] == 'cold' and any(done['cacheBefore'].values()):
                raise ValueError('Cold body still resident')
            if slot['bodies'] == 'warm' and not done['cacheBefore']['base']:
                raise ValueError('Warm body evicted')
        yield {**slot, **done}


def report(file, breakdown):
    groups = defaultdict(list)
    for row in audit(file):
        if row['stage'] == 'visit':
            key = tuple(row[k] for k in ('route', 'bodies', *breakdown))
            groups[key].append(row)
    for key, items in sorted(groups.items()):
        arms = {arm: [r for r in items if r['arm'] == arm] for arm in ARMS}
        for a, b in zip(*arms.values(), strict=True):
            if any(a[k] != b[k] for k in ('width', 'viewer', 'language', 'round', 'direction', 'route', 'bodies')):
                raise ValueError('Changed visit position')
        for arm, rows in arms.items():
            ms = [r['elapsedMs'] for r in rows]
            cpu = [(r['userUs'] + r['systemUs']) / 1000 for r in rows]
            delta = [v - r['elapsedMs'] for v, r in zip(ms, arms['reference'], strict=True)]
            yield dict(zip(('route', 'bodies', *breakdown), key, strict=True),
                       arm=arm, offered=len(rows), correct=len(rows), late=sum(t > BUDGET for t in ms),
                       faster=sum(d < 0 for d in delta) if arm != 'reference' else None,
                       wall_ms=round(sum(ms), 3), process_ms=round(sum(cpu), 3),
                       sql=sum(r['poolCalls'] for r in rows),
                       commands_at_least=sum(r['sql']['callsPlusKnownExtraCommands'] for r in rows),
                       heads=sum(r['sql']['globalPairs'] for r in rows),
                       setups=sum(r['sql']['rrPairs'] for r in rows),
                       **distribution('ms', ms), **distribution('delta', delta), **distribution('cpu', cpu),
                       **distribution('calls', [r['poolCalls'] for r in rows]))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('ledger', type=Path)
    parser.add_argument('--by', choices=('route', 'width', 'direction', 'cell'), default='route')
    args = parser.parse_args()
    by = {'route': (), 'width': ('width',), 'direction': ('direction',), 'cell': ('width', 'viewer', 'language')}
    result = list(report(args.ledger, by[args.by]))
    output = csv.DictWriter(sys.stdout, fieldnames=list(result[0]), lineterminator='\n')
    output.writeheader()
    output.writerows(result)
