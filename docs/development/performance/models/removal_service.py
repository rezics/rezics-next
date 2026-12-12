"""Partition a completed C2 range ledger's steady clean service, keeping opposite orders separate."""

import json
from math import isfinite
from pathlib import Path
import sys

from fleet_placement import HERE, load
from removal_receipt import RANGE, need, read, write
from retirement_projection import elapsed, GRACE, threshold


def service(path):
    # Validate all 16 rotations, including the small, mixed, terminal and physical work
    # omitted from this conditional price. Keep those in the original range tables.
    read(path, RANGE)
    fleet = {int(r['objects']): int(r['pages']) for r in load(HERE, 'fleet_retirement')
             if r['case'] == 'all_roots'}
    large = fleet[10**10]
    limit = threshold(large)
    with path.open() as stream:
        for sample in map(json.loads, stream):
            if sample['tag'] != 'trial' or sample['arm'] != 'range' or sample['shape'] not in ('clean', 'long'):
                continue
            turns = [t for t in sample['turns'] if not (t['deletes'] or t['mixed'] or t['empty'])]
            need(bool(turns))
            for t in turns:
                need(t['removed'] == t['selected'] == 100*t['pages'] and t['gets'] == t['pages'])
                need(t['sql'] == 1+5*t['pages'] and t['checkouts'] == 1+t['pages'])
                need(not (t['single'] or t['access'] or t['finalCommits']))
                need(all(isfinite(t[k]) and t[k] >= 0
                         for k in ('ms', 'pageSqlMs', 'sqlMs', 'getMs', 'heldMs')))

            def total(key):
                return sum(t[key] for t in turns)

            pages = total('pages')
            ms = total('ms')/pages
            page = total('pageSqlMs')/pages
            physical = total('getMs')/pages
            other = total('sqlMs')/pages - page
            residual = ms - total('sqlMs')/pages - physical
            need(min(other, residual) >= 0 and page+physical > 0)

            def hours(service_ms, n=large):
                return elapsed(n, service_ms)/3_600_000

            # GET runs between the two SQL regions. The connection and lock spans
            # overlap both, so never add either one to the service estimate.
            yield dict(shape=sample['shape'], slot=sample['slot'], turns=len(turns), pages=pages,
                       sql=total('sql'), gets=total('gets'), service_ms=ms, page_ms=page, get_ms=physical,
                       other_sql_ms=other, residual_ms=residual, inclusive_hold_ms=total('heldMs')/pages,
                       h_1b=hours(ms, fleet[10**9]), h_3b=hours(ms, fleet[3*10**9]), h_10b=hours(ms),
                       h_free_page=hours(ms-page), h_free_get=hours(ms-physical),
                       h_no_delays=(GRACE+large*ms)/3_600_000, h_free_both=hours(other+residual),
                       limit_ms=limit, page_get_budget_ms=limit-other-residual,
                       page_get_reduction_pct=100*(ms-limit)/(page+physical))


if __name__ == '__main__':
    if len(sys.argv) != 3:
        raise SystemExit('removal_service.py RETIREMENT_JSONL NEW_CSV')
    rows = list(service(Path(sys.argv[1])))
    need(len(rows) == 4)
    write(Path(sys.argv[2]), rows)
