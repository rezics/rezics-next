"""Reconcile paired Character visits, including the fixed selection and withdrawal controls."""
from __future__ import annotations

import argparse
import csv
import hashlib
import itertools
import json
import math
import sys
from collections import defaultdict
from pathlib import Path

from journey_stages import distribution

BASE = "59db2b7c6db50ab4bb2938f667fd838d1c811bfa"
ARMS = ("reference", "candidate")
STAGES = (*ARMS, "fixed")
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


def visits(arms):
    orders = list(itertools.permutations(arms))
    for width in WIDTHS:
        for direction in DIRECTIONS:
            forward = direction == "forward"
            for viewer, language in (CELLS if forward else CELLS[::-1]):
                for round_no in range(WARM + 1):
                    order = orders[CELLS.index((viewer, language))] if arms == STAGES else arms
                    for arm in (order if forward else order[::-1]):
                        for route in ROUTES:
                            yield dict(stage="visit", width=width, direction=direction, viewer=viewer,
                                       language=language, arm=arm, round=round_no, route=route,
                                       bodies="cold" if not round_no else "warm")
    for viewer in VIEWERS:
        for arm in arms:
            yield dict(stage="before", width=24, viewer=viewer, arm=arm, route="relation")
    for viewer, language in CELLS:
        for arm in arms:
            for route in ("overview", "direct", "missing"):
                yield dict(stage="withdrawn", width=23, viewer=viewer, language=language, arm=arm, route=route)


CONTROL = 'c36d24ed31dc2746a374f2ffd7905d426d7f848a179f55d36f8fcf463dfa4d93'
COMPOSITION = 'a39f68746e6449c890a21131efba4f281e7eef05ed1c770c9c1b5ae3f1130b79'


def audit(file, treatment=CONTROL, *, diagnose=False):
    plan = [dict(id=i, **item) for i, item in enumerate(visits(STAGES if treatment == COMPOSITION else ARMS))]
    pin = hashlib.sha256(json.dumps(plan, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    events = [json.loads(line) for line in file.read_text().splitlines()]
    header, end = events[0], events[-1]
    if (header.get('event') != 'begin' or header.get('base') != BASE or header.get('plan') != pin
            or header.get('treatment') != treatment
            or header.get('background') != BACKGROUND or header.get('budgetMs') != BUDGET
            or header.get('offered') != len(plan)):
        raise ValueError('Different schedule or source')
    if (end.get('event') != 'end' or end['issued'] != len(plan) or end['finished'] != len(plan)
            or end['unissued'] or end['pricingErrors'] or end['mismatched']
            or end['observed']['outside'] or end['observed']['late']):
        raise ValueError('Incomplete ledger. Resolve missing and changed observations before pairing.')
    passed = events[-2]['event'] == 'passed'
    if (not diagnose and not passed) or passed != (end['failed'] == 0):
        raise ValueError('Failed observations cannot qualify a paired comparison')
    if [e['width'] for e in events if e['event'] == 'ready'] != list(WIDTHS):
        raise ValueError('Background settlement missing')
    if len([e for e in events if e['event'] == 'withdrawal']) != 1:
        raise ValueError('Missing live withdrawal')
    calls = [e for e in events if e['event'] in ('dispatch', 'complete')]
    expected = [(i, label) for i in range(len(plan)) for label in ('dispatch', 'complete')]
    if [(r['id'], r['event']) for r in calls] != expected:
        raise ValueError('Issued schedule differs')
    if end['failed'] != sum(not r['correct'] for r in calls[1::2]):
        raise ValueError('Incorrect failure total')
    for slot, done in zip(plan, calls[1::2], strict=True):
        failed_child = (diagnose and not done['correct'] and slot['stage'] == 'visit'
                        and slot['route'] == 'overview' and done['failure'] == 'shape'
                        and 503 in done['nested'] and done['selection'] is None)
        if ((not done['correct'] and not failed_child) or not done['costOK'] or done['outside'] or done['lateCalls']
                or done['poolCalls'] != done['sql']['calls'] or done['selection'] not in (0, None)
                or done['status'] != (404 if slot['route'] == 'missing' else 200)):
            raise ValueError('Incorrect selection, control or unaccounted cost')
        if slot['stage'] == 'visit':
            if (done['selection'] != 0 and not failed_child) or not done['cacheAfter']['base']:
                raise ValueError('Missing selection or release')
            if slot['bodies'] == 'cold' and any(done['cacheBefore'].values()):
                raise ValueError('Cold body still resident')
            if slot['bodies'] == 'warm' and not done['cacheBefore']['base']:
                raise ValueError('Warm body evicted')
        yield {**slot, **done}


def losses(file, breakdown):
    """Charge every visit. Compare timings only on triples with three correct selections."""
    groups = defaultdict(list)
    for row in audit(file, COMPOSITION, diagnose=True):
        key = (row['stage'], row['route'], row.get('bodies'), *(row.get(k) for k in breakdown))
        groups[key].append(row)
    for key, items in groups.items():
        cohorts = {arm: [r for r in items if r['arm'] == arm] for arm in STAGES}
        matched = []
        for triple in zip(*cohorts.values(), strict=True):
            if len({tuple(r.get(k) for k in ('width', 'viewer', 'language', 'round', 'direction')) for r in triple}) != 1:
                raise ValueError('Different matched visits')
            if all(r['correct'] for r in triple):
                matched.append(triple)
        for i, (arm, rows) in enumerate(cohorts.items()):
            valid = [r['elapsedMs'] for r in rows if r['correct']]
            missed = [r['elapsedMs'] for r in rows if not r['correct']]
            paired = [triple[i]['elapsedMs'] for triple in matched]
            diff = [t[i]['elapsedMs'] - t[0]['elapsedMs'] for t in matched]
            yield dict(zip(('stage', 'route', 'bodies', *breakdown), key, strict=True),
                       arm=arm, offered=len(rows), correct=len(valid), nested_503=len(missed),
                       within=sum(t <= BUDGET for t in valid) if key[0] == 'visit' else None,
                       wall_ms=round(sum(valid) + sum(missed), 3),
                       process_ms=round(sum(r['userUs'] + r['systemUs'] for r in rows) / 1000, 3),
                       sql=sum(r['poolCalls'] for r in rows),
                       failed_sql=sum(r['poolCalls'] for r in rows if not r['correct']),
                       **distribution('valid', valid), **distribution('failed', missed),
                       matched=len(paired), faster=sum(d < 0 for d in diff) if i else None,
                       **distribution('matched', paired), **distribution('delta', diff))


def report(file, breakdown, treatment=CONTROL):
    groups = defaultdict(list)
    for row in audit(file, treatment):
        if row['stage'] == 'visit':
            key = tuple(row[k] for k in ('route', 'bodies', *breakdown))
            groups[key].append(row)
    for key, items in sorted(groups.items()):
        choices = STAGES if treatment == COMPOSITION else ARMS
        arms = {arm: [r for r in items if r['arm'] == arm] for arm in choices}
        for a, *others in zip(*arms.values(), strict=True):
            if any(a[k] != b[k] for b in others
                   for k in ('width', 'viewer', 'language', 'round', 'direction', 'route', 'bodies')):
                raise ValueError('Changed visit position')
        for arm, rows in arms.items():
            ms = [r['elapsedMs'] for r in rows]
            cpu = [(r['userUs'] + r['systemUs']) / 1000 for r in rows]
            delta = [v - r['elapsedMs'] for v, r in zip(ms, arms['reference'], strict=True)]
            prior = [v - r['elapsedMs'] for v, r in zip(ms, arms['candidate'], strict=True)]
            yield dict(zip(('route', 'bodies', *breakdown), key, strict=True),
                       arm=arm, offered=len(rows), correct=len(rows), late=sum(t > BUDGET for t in ms),
                       faster=sum(d < 0 for d in delta) if arm != 'reference' else None,
                       wall_ms=round(sum(ms), 3), process_ms=round(sum(cpu), 3),
                       sql=sum(r['poolCalls'] for r in rows),
                       commands_at_least=sum(r['sql']['callsPlusKnownExtraCommands'] for r in rows),
                       heads=sum(r['sql']['globalPairs'] for r in rows),
                       setups=sum(r['sql']['rrPairs'] for r in rows),
                       **distribution('ms', ms), **distribution('delta', delta), **distribution('cpu', cpu),
                       **distribution('calls', [r['poolCalls'] for r in rows]),
                       **(dict(faster_candidate=sum(d < 0 for d in prior), **distribution('vs_candidate', prior))
                          if treatment == COMPOSITION else {}))


def price(timing, stage):
    count, duration = timing.get(stage, (0, 0))
    if not isinstance(count, int) or count < 0 or not math.isfinite(duration) or duration < 0:
        raise ValueError('Bad phase charge')
    return count, duration


def phase_costs(file):
    """Durations can nest. Remove at most one measured phase from each original visit."""
    groups = defaultdict(list)
    for row in audit(file, COMPOSITION):
        if row['stage'] == 'visit':
            groups[row['route'], row['bodies'], row['arm']].append(row)
    for (route, bodies, arm), rows in sorted(groups.items()):
        for stage in sorted({stage for r in rows for stage in r['phases']}):
            sample = [price(r['phases'], stage) for r in rows]
            costs = [ms for count, ms in sample if count]
            # Missing phases supply no credit. Keep every original in the residual.
            remainder = [max(0, r['elapsedMs'] - ms) for r, (_, ms) in zip(rows, sample, strict=True)]
            yield dict(route=route, bodies=bodies, arm=arm, stage=stage, offered=len(rows), reached=len(costs),
                       calls=sum(count for count, _ in sample), summed_ms=round(sum(costs), 3),
                       **distribution('charged', costs), **distribution('without', remainder),
                       late_without=sum(ms > BUDGET for ms in remainder))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('ledger', type=Path)
    parser.add_argument('--by', choices=('route', 'width', 'direction', 'cell', 'phase'), default='route')
    parser.add_argument('--composition', action='store_true', help='profile and type metadata experiment')
    parser.add_argument('--losses', action='store_true', help='diagnose nested 503s without qualifying the comparison')
    args = parser.parse_args()
    by = {'route': (), 'width': ('width',), 'direction': ('direction',), 'cell': ('width', 'viewer', 'language')}
    if args.by == 'phase' and not args.composition:
        parser.error('Only the composition experiment records phase costs')
    if args.losses and (not args.composition or args.by == 'phase'):
        parser.error('Only the composition visit ledger can diagnose nested failures')
    if args.losses:
        result = list(losses(args.ledger, by[args.by]))
    else:
        result = list(phase_costs(args.ledger) if args.by == 'phase' else
                      report(args.ledger, by[args.by], COMPOSITION if args.composition else CONTROL))
    output = csv.DictWriter(sys.stdout, fieldnames=list(result[0]), lineterminator='\n')
    output.writeheader()
    output.writerows(result)
