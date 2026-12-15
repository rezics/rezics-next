"""Price one change to a paid writer at fixed concurrency and timely share.

Each row is a sensitivity, never a qualifying rate. Substitution only changes
the body of a successful, unretried command. Uncertain, refused and retried
work still consumes its original time. A separate waiting-only calculation
gives back every sampled idle-in-transaction interval, including retries.
An explicitly unsampled run has no estimate of waiting time.
"""
import csv
import math
import sys
from pathlib import Path


def sensitivity(*, seats, births, timely, paid, clean_body, opened):
    if (not 0 < timely <= births or not 0 < seats or not 0 < clean_body <= paid < math.inf
            or (opened is not None and not 0 <= opened < paid)):
        raise ValueError('Inconsistent writer budget')
    available = 1000 * seats * timely / 100
    return dict(
        paid_ms=paid / births, limit_ms=available / births, gap_ms=(paid - available) / births,
        eligible_ms=clean_body / births, retained_fraction=1 - (paid - available) / clean_body,
        waiting_ms=opened / births if opened is not None else None,
        without_waiting_s=1000 * seats * timely / (paid - opened) if opened is not None else None,
        body_100x_s=1000 * seats * timely / (paid - 0.99 * clean_body),
    )


def estimates(name, root=Path(__file__).parent, *, unsampled=False):
    def indexed(file, include):
        with (root / (file + '.csv')).open() as stream:
            rows = [r for r in csv.DictReader(stream) if r['series'] == name and include(r)]
        result = {int(row['arm']): row for row in rows}
        if len(rows) != len(result):
            raise ValueError('Duplicate writer arm')
        return result

    offers = indexed('writer_admission', lambda r: True)
    phases = indexed('writer_phases', lambda r: r['cohort'] == 'clean')
    samples = indexed('session_states', lambda r: r['role'] == 'create')
    if not offers or offers.keys() != phases.keys() or samples.keys() != (set() if unsampled else offers.keys()):
        raise ValueError('Incomplete writer arms')
    mixed = [arm for arm, offer in offers.items() if int(offer['rate']) == 1050]
    if not mixed:
        raise ValueError('Missing 1050/s offers')
    for label, cohort in [(str(a), [a]) for a in mixed] + [('pooled', mixed)]:
        def same(*sources):
            keys = {rows[i][k] for rows, k in sources for i in cohort}
            if len(keys) != 1:
                raise ValueError('Changing placement or budget')
            return keys.pop()
        inputs = (offers, phases) if unsampled else (offers, phases, samples)
        mode = same(*((source, 'mode') for source in inputs))
        seats = int(same(*((source, 'ceiling') for source in inputs)))
        paid = eligible = waiting = 0.
        timely = births = 0
        for arm in cohort:
            a, p = offers[arm], phases[arm]
            if a['births'] != p['births'] or a['clean'] != p['count']:
                raise ValueError('Mismatched writer observations')
            if not unsampled:
                s = samples[arm]
                if (a['births'] != s['births'] or a['seconds'] != s['seconds']
                        or int(s['above_limit']) or not int(s['samples'])):
                    raise ValueError('Mismatched writer session observations')
                waiting += float(s['opened']) * int(s['seconds']) * 1000
            n = int(a['births'])
            births += n
            timely += int(a['timely'])
            paid += float(a['ms_per_birth']) * n
            eligible += float(p['transaction_body_ms']) * int(p['count'])
        stats = sensitivity(seats=seats, births=births, timely=timely, paid=paid, clean_body=eligible,
                            opened=None if unsampled else waiting)
        yield dict(series=name, arm=label, mode=mode, seats=seats, births=births, timely=timely,
                   **{k: round(v, 5) if v is not None else None for k, v in stats.items()})


if __name__ == '__main__':
    out = None
    unsampled = sys.argv[1:2] == ['--unsampled']
    for name in sys.argv[2 if unsampled else 1:]:
        for row in estimates(name, unsampled=unsampled):
            if out is None:
                out = csv.DictWriter(sys.stdout, row.keys(), lineterminator='\n')
                out.writeheader()
            out.writerow(row)
