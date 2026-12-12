"""Compare reference, fixed and contemporaneous prices on the same whole 12 s releases."""
import csv
import sys
from math import sqrt

from forum_budget import rows


def estimates():
    ratio, = {float(r['scale']) for r in rows('forum_prediction') if r['arm'] == 'both'}
    arms = ['r1-paired-1-base', 'r1-paired-2-both', 'r1-paired-3-both', 'r1-paired-4-base']
    if [r['arm'] for r in rows('voting_arms')] != arms:
        raise ValueError('Need both orders')
    series = {}
    for row in rows('voting_windows'):
        if row['label'] not in {'0', '1', '2', '3', '4', '5'} or row['role'] not in {'feed', 'guest', 'page'}:
            continue
        key = (row['arm'], int(row['label']), row['role'])
        count = 48 if row['role'] == 'guest' else 12
        if key in series or any(int(row[k]) != count for k in ('planned', 'issued', 'received', 'full', 'due_n')):
            raise ValueError('Incomplete ordinary window')
        series[key] = row
    if len(series) != len(arms)*6*3:
        raise ValueError('Missing observation')
    for order, a, b in [('base_first', arms[0], arms[1]), ('both_first', arms[3], arms[2])]:
        def price(i):
            def scale(role):
                return float(series[b, i, role]['due_p50']) / float(series[a, i, role]['due_p50'])
            return sqrt(scale('feed') * scale('guest'))

        for i, shape in enumerate(('idle', 'hot', 'spread', 'spread', 'hot', 'idle')):
            for q in ('p50', 'p95'):
                base = float(series[a, i, 'page']['due_' + q])
                obs = float(series[b, i, 'page']['due_' + q])
                fixed = base * ratio
                current = fixed * price(i)
                prior = fixed * price(i-1) if i else None
                yield dict(order=order, window=i, traffic=shape, clock=q, pages=12,
                           base_ms=base, both_ms=obs, fixed_ms=round(fixed, 3),
                           companion_ratio=round(price(i), 6),
                           same_window_ms=round(current, 3), prior_ms=round(prior, 3) if i else None,
                           base_error_ms=round(abs(base - obs), 3),
                           fixed_error_ms=round(abs(fixed - obs), 3),
                           same_window_error_ms=round(abs(current - obs), 3),
                           prior_error_ms=round(abs(prior - obs), 3) if i else None)


if __name__ == '__main__':
    results = list(estimates())
    out = csv.DictWriter(sys.stdout, fieldnames=list(results[0]), lineterminator='\n')
    out.writeheader()
    out.writerows(results)
