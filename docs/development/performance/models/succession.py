"""Explain optional First capture loss on the same deployment in both orders.

Run with series=the returned capacity directory. Counts include the prepared
reader, the timed offer and its drain. Timely rates and tails use only the
ordinary timed visitors, including retries, losses and missed arrivals.
"""

from collections import Counter
import csv
import json
from pathlib import Path
import sys

from window_service import score


def reduce_series(name, source):
    root = Path(source)
    arms = sorted(score(name, path.parent) for path in root.glob('book-*/proof.json'))
    counts = [Counter() for _ in arms]
    enabled = {}
    last = None
    for line in (root / 'window-index.ndjson').read_text().splitlines():
        datum = json.loads(line)
        n = datum['arm']
        if n == -1:
            continue
        if (not 0 <= n < len(arms) or datum['enabled'] not in (0, 1)
                or enabled.setdefault(n, datum['enabled']) != datum['enabled']
                or datum['from'] > datum['end'] or last is not None and datum['from'] < last
                or n < max(enabled)):
            raise ValueError('Overlapping ownership or delivery counters')
        if any(type(v) is not int or v <= 0 for v in datum['values'].values()):
            raise ValueError('Invalid event count')
        counts[n].update(datum['values'])
        last = datum['end']
    for n, (_, m) in enumerate(arms):
        c = counts[n]
        takeover = c['nominated']
        if (not c['book_rank.first.pit_opened'] or not c['first.proposed']
                or c['next.sealed'] != c['book_rank.next.session_sealed']
                or takeover > c['vacant'] or takeover and not enabled[n]
                or takeover != c['start.succeed']
                or c['nextIssuer.sealed'] + c['nextIssuer.failed'] > takeover):
            raise ValueError(f'Inconsistent outcomes in {name} {n}')
        yield dict(series=name, arm=n, enabled=enabled[n], declined=c['decline'],
                   expired_failures=c['vacant'], successors=takeover,
                   sealed_while_active=c['nextIssuer.sealed'], second_failure=c['nextIssuer.failed'],
                   unsealed_wait_entries=c['wake.unsealed'], active_wakes=c['wake.active'],
                   opens=c['book_rank.first.pit_opened'], offers=c['first.proposed'], seals=c['next.sealed'],
                   **{field: m[field] for field in (
                       'rate', 'seconds', 'subject_rps', 'search_rps', 'create_rps',
                       'search_p95', 'search_p99', 'create_p95', 'create_p99', 'failed',
                       'missed', 'late', 'wrong', 'births', 'both_15', 'unconfirmed',
                       'last_upper_ms', 'drained', 'stable')})


def main(args):
    if not args:
        rows = list(csv.DictReader(Path(__file__).with_suffix('.csv').open()))
        for row in rows:
            print(row['series'], row['arm'], 'enabled' if int(row['enabled']) else 'control',
                  'declines', row['declined'], 'handoffs', row['successors'],
                  'opens', row['opens'], 'failed visits', row['failed'])
        return
    rows = [r for arg in args for r in reduce_series(*arg.split('=', 1))]
    writer = csv.DictWriter(sys.stdout, fieldnames=rows[0], lineterminator='\n')
    writer.writeheader()
    writer.writerows(rows)


if __name__ == '__main__':
    main(sys.argv[1:])
