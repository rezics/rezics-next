"""Summarize the reader comparison without retaining locators, cursors, IDs or exact query text."""
from __future__ import annotations

import argparse
import csv
import re
import sys
from pathlib import Path

from journey_stages import distribution
from offer_routes import public_statement_window
from single_a_demand import read_file


def series(arm):
    origin = read_file(arm, 'public-control')['readWindow']
    trace = read_file(arm, 'request-work')
    if len(trace['leases']) >= 5000 or len(trace['pits']) >= 5000:
        raise ValueError('Incomplete engine trace')
    gauges = [s for s in read_file(arm, 'engine-counts') if len(s.get('stats', [])) == 1]
    snapshots = read_file(arm, 'custody')
    last = None
    for s in snapshots:
        if last is not None and s['at'] <= last:
            raise ValueError('Out of order sample')
        if any(not isinstance(s[key], list) for key in ('members', 'scheduled', 'pits')):
            raise ValueError('Missing targeted custody sample')
        if any(r['state'] not in {'owned', 'released', 'transferred'} for r in s['members']):
            raise ValueError('Unexpected membership state')
        gauge = min(gauges, key=lambda g: abs(g['at'] - s['at']))
        at = s['at']
        ok = abs(gauge['at'] - at) <= 2500
        members = {r['state']: r for r in s['members']}
        owned = members.get('owned', {})
        # Cumulative calls since the first measurement sample. A probe is not a joined SQL membership.
        tests = [r for r in trace['leases'] if origin <= r[0] < at]
        pits = [r for r in trace['pits'] if origin <= r[1] < at]
        yes = sum(r[2] == 200 and r[3] is True for r in tests)
        no = sum(r[2] == 200 and r[3] is False for r in tests)
        yield {
            'arm': arm.name, 'after_ms': at - origin, 'capture_ms': s['elapsed'],
            'contexts': gauge['stats'][0]['point_in_time_current'] if ok else None,
            'probes': len(tests), 'same': yes, 'different': no, 'errors': len(tests) - yes - no,
            'opened': sum(r[0] == 'POST' and 200 <= r[3] < 300 for r in pits),
            'rejected': sum(r[0] == 'POST' and not 200 <= r[3] < 300 for r in pits),
            'deletes': sum(r[0] == 'DELETE' for r in pits),
            'owned': owned.get('members', 0), 'physical': owned.get('physical', 0),
            'expired_owned': owned.get('expired', 0),
            'transferred': members.get('transferred', {}).get('members', 0),
            'released': members.get('released', {}).get('members', 0),
            'claims': sum(r['n'] for r in s['scheduled']),
            'scheduled': sum(r['scheduled'] for r in s['scheduled']),
            'expired': sum(r['expired'] for r in s['scheduled']),
            'uncertain': sum(r['n'] for r in s['pits'] if r['state'] == 'uncertain'),
            **distribution('probe', [r[1] for r in tests]),
        }
        last = at


def replay(arm):
    """Distinguish a consumed position from a delayed first use of the next position."""
    rows = read_file(arm, 'reader-replay')
    trace = read_file(arm, 'request-work')
    _, end, window = public_statement_window(arm, trace)
    visits = [r for r in trace['requests'] if r['at'] >= end and r['surface'] == 'discovery']
    # Only associate serial calls in the separate, post-offer audit with a unique listener request.
    issued = [r for r in rows if 'at' in r and r['status']]
    if len(issued) != len(visits) or any(
        item['status'] != request['status'] or not item['at'] <= request['at'] <= item['at'] + item['elapsed']
        for item, request in zip(issued, visits)
    ):
        raise ValueError('Cannot attribute the post-offer cursor calls')
    requests = {v['label']: r for v, r in zip(issued, visits, strict=True)}
    audit = {r['label']: r for r in rows}
    if len(audit) != len(rows) or 'first' not in audit:
        raise ValueError('Ambiguous replay ledger')
    steps = ['first', 'second', 'wrong-languages']
    if arm.name.startswith('latest'):
        steps.insert(1, 'reserve')
        steps.extend(['after-earlier-expiry', 'latest', 'delayed'])
    elif arm.name.startswith('shared'):
        steps.append('after-earlier-expiry')
    start = audit['first']['at']
    for label in steps:
        row = audit.get(label, {})
        # The first cursor has already been spent if page two succeeded. Replaying that cursor
        # MUST NOT serve page two again. It cannot establish survival of the fresh position.
        expectation, ok = {
            'first': ('page_with_cursor', row.get('complete') and row.get('continued')),
            'reserve': ('page_with_cursor', row.get('complete') and row.get('continued')),
            'second': ('strict_advance', audit.get('position', {}).get('disjoint')),
            'wrong-languages': ('reject_language_change', row.get('status') == 400),
            'after-earlier-expiry': ('reject_consumed', audit.get('second', {}).get('complete')
                                     and row.get('status') == 409 and not row.get('continued')),
            'latest': ('strict_advance', audit.get('latest-position', {}).get('disjoint')),
            'delayed': ('same_second_page', audit.get('delayed-position', {}).get('disjoint')
                        and audit.get('delayed-position', {}).get('matched')),
        }[label]
        request = requests.get(label)
        # The stop-admission UPDATE is exclusive to a physical membership close. Count attempts,
        # never infer that a specific row was changed or that the engine deleted a reader.
        stopping = None
        if request:
            if '-1' in request['sql']:
                raise ValueError('Missing cursor SQL classification')
            stopping = sum(v[0] for k, v in request['sql'].items()
                           if trace['summaries'][int(k)].rsplit(' ', 1)[0] ==
                           'UPDATE search.public_filter_pit,search.public_filter_observation')
        yield dict(arm=arm.name, probe=label, expected=expectation, issued=bool(row), status=row.get('status'),
                   at_ms=row['at'] - start if row else None, elapsed_ms=row.get('elapsed'),
                   page_complete=row.get('complete'), response_match=bool(ok) if row else None,
                   stop_attempts=stopping, window=window)


def copies(arms):
    """Compare the ordered key and complete summary of each hit. Never export keys or digests."""
    labels = {'first': 'first', 'reserve': 'first', 'second': 'second', 'delayed': 'second', 'latest': 'latest'}
    baseline = {}
    for arm in arms:
        audit = {row['label']: row for row in read_file(arm, 'reader-replay')}
        for receipt in replay(arm):
            label = receipt['probe']
            if label not in labels:
                continue
            row = audit.get(label, {})
            body = row.get('body')
            observed = bool(receipt['response_match'] and row.get('complete')
                            and isinstance(body, str) and re.fullmatch('[0-9a-f]{64}', body))
            if arm == arms[0] and label in ('first', 'second') and observed:
                baseline[label] = body
            reference = baseline.get(labels[label])
            yield dict(arm=arm.name, window=receipt['window'], probe=label, issued=receipt['issued'], valid=observed,
                       summaries=row.get('summaries'), accounts=row.get('accounts'),
                       ordered=receipt['response_match'], comparison=labels[label] if reference else None,
                       same_body=(observed and body == reference) if reference else None)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('arms', nargs='+', type=Path)
    output = parser.add_mutually_exclusive_group()
    output.add_argument('--replay', action='store_true')
    output.add_argument('--copies', action='store_true', help='use the first supplied arm as the content reference')
    args = parser.parse_args()
    rows = list(copies(args.arms)) if args.copies else [
        r for arm in args.arms for r in (replay if args.replay else series)(arm)
    ]
    if not rows:
        parser.error('No reader evidence')
    writer = csv.DictWriter(sys.stdout, fieldnames=list(rows[0]), lineterminator='\n')
    writer.writeheader()
    writer.writerows(rows)
