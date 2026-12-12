"""Price Changes, Why this value and Sources. Never emit a response, URL, free text or identity."""
from __future__ import annotations

import argparse
import csv
from collections import Counter
import json
import math
from pathlib import Path
import re
import sys

from browser_receipts import timings

VIEWS = [(False, False), (True, True), (True, False), (False, True)]
STEPS = {
    'accepted': ['history', 'inherited'],
    'published': ['history', 'value', 'inherited', 'pinned', 'local-value'],
    'withdrawn': ['history', 'value', 'inherited', 'global', 'pinned', 'local-value'],
}
SLOTS = [(phase, step, phone, member) for phase, group in STEPS.items()
         for phone, member in VIEWS for step in group]
# The editor must not select a proposal just because it was accepted.
REQUESTS = [
    ('accept', 200), ('candidates', 200), ('select', 200),
    ('grant', 201), ('grant', 201), ('attribute', 201), ('propose', 200),
    ('selected', 200), ('proposal-reading', 200), ('accept', 200),
    ('selected', 200), ('selected', 200),
    ('candidates', 200), ('select', 200), ('selected', 200), ('selected', 200), ('current-reading', 200),
    ('takedown', 200), ('selected', 200), ('selected', 200), ('withdrawn-reading', 404), ('associations', 200),
]
EVENT = re.compile(r'\bcorrection-(plan|visit|request|slot|ledger)\s+({.*})')


def check(ok):
    if not ok:
        raise ValueError('Unexpected correction observation or accounting')


def valid(x):
    return type(x) in (int, float) and math.isfinite(x) and x >= 0


def decode(log):
    visits, slots, requests = {}, {}, []
    total = plan = None
    for line in log.read_text(errors='replace').splitlines():
        if not (match := EVENT.search(line)):
            continue
        tag, raw = match.groups()
        row = json.loads(raw)
        if tag == 'plan':
            check(plan is None and row['count'] == len(SLOTS) and row['steps'] == STEPS)
            check(row['views'] == [dict(phone=p, member=m) for p, m in VIEWS])
            plan = row
        elif tag == 'request':
            check(len(requests) < len(REQUESTS))
            check((row['step'], row['status']) == REQUESTS[len(requests)] and valid(row['ms']))
            check(type(row['actual']) is int and 0 <= row['actual'] < 600)
            requests.append(row)
        elif tag == 'ledger':
            check(total is None and all(type(row[k]) is int and row[k] >= 0 for k in ('total', 'gap', 'refused', 'pending')))
            total = row
        else:
            key = row['phase'], row['step'], row['view']['phone'], row['view']['member']
            table = slots if tag == 'slot' else visits
            check(plan is not None)
            supported = row['step'] != 'local-value' or plan.get('localExplanation') is True
            check(key in SLOTS and key not in table and row['supported'] is supported)
            check(type(row['ok']) is bool)
            if tag == 'visit':
                check(row['stage'] in ('document', 'explanation', 'reader', 'complete') and valid(row['elapsed']))
                check(all(valid(row[k]) for k in ('bodies', 'exposed', 'unread')))
                check(all(valid(row[k]) for k in ('visibleMs', 'readyMs', 'fromAckAtStart') if k in row))
                if 'drainMs' in row:
                    check(valid(row['drainMs']) and type(row['quiet']) is bool)
                    check(all(type(row[k]) is int and row[k] >= 0
                              for k in ('started', 'aborted', 'pending', 'lost', 'missing', 'unfinished')))
                    check(row['aborted'] + row['pending'] <= row['started'])
                    check(row['lost'] + row['missing'] + row['unfinished'] <= row['unread'])
                    if 'snapshotRestarts' in row:
                        check(all(type(row[k]) is int and row[k] >= 0 for k in ('snapshotRestarts', 'unattributed')))
                        check(not row['ok'] or row['unattributed'] == 0)
                    if row['ok']:
                        check(row['quiet'] and not row['pending'])
                if row['ok']:
                    check(row['stage'] == 'complete' and row['status'] == 200 and
                          row['visibleMs'] <= row['readyMs'] <= row['elapsed'])
                    check(not (row['exposed'] or row['unread'] or row['domLeak']))
                    check(('fromAckAtStart' in row) == (row['phase'] != 'accepted'))
            else:
                check(all(type(row[k]) is int and row[k] >= 0 for k in ('requests', 'pending', 'refused')))
                check(type(row['issued']) is bool)
            table[key] = row

    if total is not None:
        check(list(slots) == SLOTS and total['total'] == total['gap'] + sum(r['requests'] for r in slots.values()))
        for k in ('pending', 'refused'):
            check(sum(r[k] for r in slots.values()) <= total[k])
    if visits or requests or slots:
        check(plan is not None)
    for key, row in slots.items():
        check(row['issued'] or key not in visits)
        check(row['ok'] is visits.get(key, {}).get('ok', False))
    return visits, slots, requests, total, bool(plan and plan.get('localExplanation') is True)


def commands(requests):
    for i, (step, expected) in enumerate(REQUESTS):
        r = requests[i] if i < len(requests) else {}
        yield dict(position=i+1, step=step, expected=expected, issued=int(bool(r)), status=r.get('actual'),
                   matched_http=int(r.get('actual') == expected), elapsed_ms=round(r['ms'], 3) if r else None)


def details(visits, slots, local):
    for key in SLOTS:
        phase, step, phone, member = key
        visit = visits.get(key, {})
        slot = slots.get(key, {})
        gap = step == 'local-value' and not local
        ok = bool(slot.get('ok') and visit.get('ok'))
        yield dict(phase=phase, step=step, device='phone' if phone else 'desktop',
                   viewer='member' if member else 'guest', supported=int(not gap),
                   issued=int(slot.get('issued', bool(visit))), observed=int(bool(visit)), confirmed=int(ok),
                   explicit_refusal=int(ok and gap), ready=int(ok and not gap), stage=visit.get('stage'),
                   elapsed_ms=visit.get('elapsed'), visible_ms=visit.get('visibleMs'), ready_ms=visit.get('readyMs'),
                   ack_to_issue_ms=visit.get('fromAckAtStart'),
                   requests=slot.get('requests'), pending=slot.get('pending'), refused=slot.get('refused'),
                   bodies=visit.get('bodies'), exposed=visit.get('exposed'), unread=visit.get('unread'),
                   drain_ms=visit.get('drainMs'), client_started=visit.get('started'), aborted=visit.get('aborted'),
                   client_open=visit.get('pending'), lost=visit.get('lost'), missing=visit.get('missing'),
                   unfinished=visit.get('unfinished'), snapshot_restarts=visit.get('snapshotRestarts'),
                   unattributed=visit.get('unattributed'),
                   dom_leak=int(visit['domLeak']) if visit else None)


def groups(rows, total):
    def emit(phase, step, group):
        count = Counter()
        for row in group:
            for key in ('supported', 'issued', 'observed', 'confirmed', 'explicit_refusal', 'ready'):
                count[key] += row[key]
        times = [r['ready_ms'] for r in group if r['ready']]
        return dict(phase=phase, step=step, planned=len(group), **count,
                    unissued=len(group)-count['issued'], unknown=count['issued']-count['observed'],
                    timely250=sum(ms <= 250 for ms in times), **timings(times, len(group)),
                    **{k: sum(r[k] for r in group) if all(r[k] is not None for r in group) else None
                       for k in ('requests', 'refused', 'pending', 'bodies', 'exposed', 'unread', 'dom_leak',
                                 'drain_ms', 'client_started', 'aborted', 'client_open', 'lost', 'missing', 'unfinished',
                                 'snapshot_restarts', 'unattributed')},
                    all_requests=total['total'] if total and phase == 'all' else None,
                    all_pending=total['pending'] if total and phase == 'all' else None,
                    all_refused=total['refused'] if total and phase == 'all' else None,
                    outside=total['gap'] if total and phase == 'all' else None)
    yield emit('all', 'all', rows)
    for phase, steps in STEPS.items():
        for step in steps:
            yield emit(phase, step, [r for r in rows if r['phase'] == phase and r['step'] == step])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('log', type=Path)
    parser.add_argument('--table', choices=['summary', 'visits', 'commands'], default='summary')
    args = parser.parse_args()
    visits, slots, requests, total, local = decode(args.log)
    rows = list(details(visits, slots, local))
    if args.table == 'commands':
        rows = list(commands(requests))
    elif args.table == 'summary':
        rows = list(groups(rows, total))
    writer = csv.DictWriter(sys.stdout, list(rows[0]), lineterminator='\n')
    writer.writeheader()
    writer.writerows(rows)
