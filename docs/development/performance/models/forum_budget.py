"""Conditional page effects. The same amount of SQL occupancy may overlap different work under load."""
import csv
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def rows(name):
    with (ROOT / (name + '.csv')).open() as src:
        return list(csv.DictReader(src))


def price():
    records = rows('forum_prediction')
    if len(records) != 6 or len({(x['offer'], x['arm']) for x in records}) != 6:
        raise ValueError('Incomplete member controls')
    sql = {s['family']: s for s in rows('forum_sql') if s['shape'] == 'member' and s['arm'] == 'both'}
    wall = float(sql['all']['wall_ms'])
    if int(sql['all']['calls']) != 677 or wall != 289.041:
        raise ValueError('Changed source trace')
    # Each alternative is costed alone. Even the theoretical free cases must not be summed.
    scenarios = {
        'unchanged': 0,
        'free public total': float(sql['content.reaction_total']['union_ms']),
        'free general formula': float(sql['access.principal_assignment']['union_ms']),
        'half SQL coverage': float(sql['all']['union_ms']) / 2,
        'three quarters SQL coverage': 0.75 * float(sql['all']['union_ms']),
        'free SQL': float(sql['all']['union_ms']),
    }
    for q in ('p50', 'p95'):
        # This is a stress range from the three earlier interventions, not a probability interval.
        stress = max(abs(float(r['transferred_' + q]) / float(r[q]) - 1) for r in records)
        for control in [x for x in records if x['arm'] == 'both']:
            value = float(control[q])
            required = max(0, 1 - 250 / value)
            for scenario, released in scenarios.items():
                estimate = value*(1-released/wall)
                deviation = stress if released else 0
                yield dict(offer=control['offer'], quantile=q, scenario=scenario, budget=250,
                           observed_ms=value, wall_ms=wall, coverage_ms=float(sql['all']['union_ms']),
                           required_wall_pct=round(100*required, 3),
                           required_sql_pct=round(100*wall*required/float(sql['all']['union_ms']), 3),
                           removed_ms=round(released, 3), predicted_ms=round(estimate, 3),
                           stress_pct=round(100*deviation, 3),
                           optimistic_ms=round(estimate/(1+deviation), 3),
                           adverse_ms=round(estimate/(1-deviation), 3))


if __name__ == '__main__':
    entries = list(price())
    writer = csv.DictWriter(sys.stdout, fieldnames=entries[0], lineterminator='\n')
    writer.writeheader()
    writer.writerows(entries)
