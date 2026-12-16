"""Compare paid rank observations with the independent full-service bill.

Use one name=returned_directory argument per deployment, as in writer_grants.
No creator scheduling estimates are needed for this comparison.
"""
import csv
import json
import sys
from collections import Counter
from pathlib import Path

from capacity_service import interval, pressure, service
from cohort_service import PUBLIC_RANK, cohort
from window_service import read, score
from writer_grants import measure as grants


def measure(label, root):
    path = root / 'data'
    arms = sorted((*score(label, f.parent), f.parent) for f in path.glob('book-*/proof.json'))
    bins = [json.loads(line) for f in path.glob('cost-*.ndjson') for line in f.read_text().splitlines()]
    if any(b['counts'].get(k) for b in bins for k in ('extra', 'lost', 'unmatched', 'missed')):
        raise ValueError('Incomplete flight observation')
    funding = list(grants(label, root))
    if [b['gather'] for b in funding] not in ([0, 1, 0, 0, 1], [0, 0, 1, 1, 0]):
        raise ValueError('Missing opening or reversal')
    for g, (start, a, folder) in zip(funding, arms, strict=True):
        if (g['width'] != 6 or a['profile'] != 'book-journey' or a['rate'] != 1010 or a['wrong']
                or not 0 < g['timely'] <= g['births']):
            raise ValueError('Unexpected offer')
        trace = read(folder / 'samples.json')
        end = start + a['seconds'] * 1000
        lo, _, _ = interval(trace, start, end)
        last = trace[-1]['time']
        if last < end:
            raise ValueError('Missing offer end')
        errors, _, cpu = service(trace, start, last)
        c, bill = Counter(), Counter()
        for b in bins:
            role = b['role']
            if not trace[lo]['time'] < b['time'] <= last:
                continue
            bill[role + '_lost'] += b['counts'].get('gone', 0)
            if role == 'search':
                c.update(b['counts'])
            for k, (n, sends, run, wait, _, ms) in b['rows']:
                if not (sends >= n > 0 and min(run, wait, ms) >= 0):
                    raise ValueError('Invalid group')
                bill[role] += run / 1e6
                if role == 'search' and k == PUBLIC_RANK:
                    if sends != n or run > ms * 1e6:
                        raise ValueError('Invalid rank service')
                    bill.update(checks=n, pg=run / 1e6)
        shared = g['gather']
        result = cohort(c, 'rank', shared)
        sizes = {int(k[9:]): v for k, v in c.items() if k.startswith('rank.size')}
        if (not sizes or min(sizes) < 1 or max(sizes) > (16 if shared else 8)
                or bill['create_lost'] != g['interrupted']
                or sum(k * n for k, n in sizes.items()) != result['rank_members']
                or sum(sizes.values()) != result['rank_groups']
                or not 0 < bill['checks'] <= result['rank_groups']
                or not 0 < sum(bill[role] for role in ('entry', 'create', 'search', 'pub', 'rel')) <= cpu['postgres'] / 1000
                or not sum(n for k, n in sizes.items() if k > 8) <= c['paid.cut']
                or not 0 <= c['paid.cut'] <= shared * result['rank_groups']):
            raise ValueError('Inconsistent disclosure counts')
        yield dict(series=label, arm=g['arm'], shared=shared, seconds=a['seconds'], **result,
                   busy=c['paid.cut'], above_eight=sum(n for k, n in sizes.items() if k > 8),
                   largest=max(sizes), renewals=bill['checks'], renewal_cpu_ms=round(bill['pg'], 3),
                   search_lost=c['gone'], search_pg_ms=round(bill['search'], 3),
                   create_lost=g['interrupted'], create_pg_ms=round(bill['create'], 3),
                   delivery_pg_ms=round(bill['pub'] + bill['rel'], 3),
                   start_error_ms=errors[0], total_cpu_ms=cpu['total'] / 1000,
                   pg_ms=cpu['postgres'] / 1000, app_ms=cpu['application'] / 1000,
                   remaining_ms=cpu['remaining'] / 1000,
                   pressure=pressure(trace, start, end)['cpu_some_pct'],
                   held_ms=g['held_ms'], conflicts=g['conflicts'], timely=g['timely'], births=g['births'],
                   failed=a['failed'], late=a['late'], search_p95=a['search_p95'], create_p95=a['create_p95'],
                   fixed_mix=a['mix_lower'])


if __name__ == '__main__':
    out = None
    for arg in sys.argv[1:]:
        name, directory = arg.split('=', 1)
        for row in measure(name, Path(directory)):
            if out is None:
                out = csv.DictWriter(sys.stdout, row.keys(), lineterminator='\n')
                out.writeheader()
            out.writerow(row)
