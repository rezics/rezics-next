"""Separate composed page preparation cost from user-visible arrivals and their redirects."""
from __future__ import annotations

import argparse
import csv
import json
import statistics
import sys
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path

from journey_stages import distribution
from offer_routes import public_statement_window
from public_visits import public_visits
from single_a_demand import read_file


def ledger(arm):
    page = next(r for r in public_visits(arm, 120) if r['journey'] == 'page')
    trace = read_file(arm, 'request-work')
    start, end, window = public_statement_window(arm, trace)
    rows = [r for r in trace['requests'] if r['surface'] == 'page' and start <= r['at'] < end]
    if len(rows) != page['http'] or len([r for r in rows if r['status'] == 308]) != page['redirects']:
        raise ValueError('Incomplete page or redirect population')
    for r in rows:
        r['window'] = window
        r['holds'] = sorted((p for p in r['permits'] if p[0] == 'normal'), key=lambda p: p[3])
    return rows, trace['summaries']


def pair(source, candidates, predicate):
    """Give no credit for missing or ambiguous joins, including many-to-one matches."""
    links = {id(s): [c for c in candidates if predicate(s, c)] for s in source}
    uses = Counter(id(c) for group in links.values() for c in group)
    return {k: v[0] for k, v in links.items() if len(v) == 1 and uses[id(v[0])] == 1}


def clocks(arm):
    out = defaultdict(list)
    with (arm / 'public-series.json').open() as stream:
        for line in stream:
            item = json.loads(line)
            if item['type'] != 'Point' or item['metric'] not in ('public_journey_ms', 'http_req_duration'):
                continue
            point = item['data']
            if point['tags'].get('journey') != 'page':
                continue
            end = datetime.fromisoformat(point['time'].replace('Z', '+00:00')).timestamp() * 1000
            out[item['metric']].append(dict(end=end, start=end - point['value'], ms=point['value'],
                                             status=int(point['tags'].get('status', 0))))
    return out['public_journey_ms'], out['http_req_duration']


def earlier_cost(arm):
    rows, signatures = ledger(arm)
    # The two original hot statements, keyed by their recorded text fingerprints.
    def index(summary):
        return str(signatures.index(summary))

    activation = index('SELECT presentation.profile_activation,presentation.profile 194816308750246941')
    release = index('SELECT semantic.definition_activation 16248722498392336037')
    collection = index('WITH library.collection 3437111419605591544')

    def gap(r):
        h = r['holds']
        return max(0, h[4][3] - h[3][3] - h[3][4]) if len(h) > 4 else 0

    def account(r):
        return r['status'] == 200 and len(r['holds']) == 28 and collection in r['sql']

    if any(r['status'] not in (200, 308) or len(r['holds']) not in (4, 23, 28, 34) for r in rows):
        raise ValueError('Historical price model requires the original page plan')
    first = min(r['at'] for r in rows)
    initial_account = min(r['at'] for r in rows if account(r))
    reference = statistics.median(gap(r) for r in rows if len(r['holds']) == 34)
    for r in rows:
        prior = sum(r['sql'].get(key, (0, 0))[1] for key in (activation, release))
        opening = r['holds'][1][4]
        profile = min(20, max(0, opening - prior - 5)) if r['at'] > first else 0
        projection = min(12, max(0, gap(r) - reference)) if account(r) and r['at'] > initial_account else 0
        r['savings'] = dict(observed=0, profile=profile, projection=projection,
                            both=profile + projection, remove_both_intervals=opening + gap(r))
    visits, calls = clocks(arm)
    if len(visits) != 240 or len(calls) != len(rows):
        raise ValueError('Changed page schedule')
    completed = pair(visits, [c for c in calls if c['status'] == 200], lambda v, c: 0 <= v['end'] - c['end'] < 12)
    redirects = pair(visits, [c for c in calls if c['status'] == 308],
                     lambda v, c: abs(v['start'] - c['start']) < 20 and c['end'] <= v['end'])
    for tolerance in (2, 5, 30):
        links = pair(calls, rows, lambda c, r: c['status'] == r['status'] and abs(c['start'] - r['at']) <= tolerance)
        for model in rows[0]['savings']:
            savings = {k: max(0, min(r['elapsed'], r['savings'][model])) for k, r in links.items()}
            changes = {id(c): min(c['ms'], savings.get(id(c), 0)) for c in calls}
            for clock, sample in (
                ('http', [c['ms'] - changes[id(c)] for c in calls]),
                ('visit', [max(0, v['ms'] - sum(changes.get(id(part.get(id(v))), 0)
                                                 for part in (completed, redirects))) for v in visits]),
            ):
                yield dict(arm=arm.name, tolerance_ms=tolerance, model=model, clock=clock, n=len(sample),
                           http=len(calls), joined=len(links), final=len(completed), redirect=len(redirects),
                           under100=sum(v < 100 for v in sample), **distribution('ms', sample))


def measured(arm):
    rows, _ = ledger(arm)
    groups = defaultdict(list)
    for r in rows:
        groups[r['status'], len(r['holds'])].append(r)
    for (status, width), requests in sorted(groups.items()):
        profiles = [p for r in requests for p in r.get('profiles', [])]
        closures = [p for r in requests for p in r.get('types', [])]
        if status == 200 and (not profiles or not closures):
            raise ValueError('Missing page preparation counters')
        yield dict(arm=arm.name, window=requests[0]['window'], status=status, normal_holds=width, http=len(requests),
                   sql=sum(v[0] for r in requests for v in r['sql'].values()),
                   profile_reads=len(profiles), profile_hits=sum(p[2] for p in profiles),
                   max_extra_bytes=max((p[3] for p in profiles), default=None),
                   projections=len(closures), projection_hits=sum(p[2] for p in closures),
                   profile_total_ms=round(sum(p[1] for p in profiles), 3),
                   projection_total_ms=round(sum(c[1] for c in closures), 3),
                   **distribution('profile_ms', [p[1] for p in profiles]),
                   **distribution('projection_ms', [p[1] for p in closures]),
                   **distribution('listener_ms', [r['elapsed'] for r in requests]))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('arms', type=Path, nargs='+')
    parser.add_argument('--measured', action='store_true')
    args = parser.parse_args()
    result = [r for arm in args.arms for r in (measured if args.measured else earlier_cost)(arm)]
    writer = csv.DictWriter(sys.stdout, fieldnames=list(result[0]), lineterminator='\n')
    writer.writeheader()
    writer.writerows(result)
