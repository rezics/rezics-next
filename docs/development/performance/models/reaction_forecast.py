"""Apply the pre-existing discussion model to matched A visits with votes, in both orders."""
import csv
import sys

from forum_budget import rows


def forecasts():
    sample = rows('forum_prediction')
    ratios = {float(r['scale']) for r in sample if r['arm'] == 'both'}
    if len(ratios) != 1:
        raise ValueError('Need the original, common disclosure fraction')
    ratio, = ratios
    sql = {s['family']: s for s in rows('forum_sql') if s['shape'] == 'member' and s['arm'] == 'both'}
    wall = float(sql['all']['wall_ms'])
    sql_share = float(sql['all']['union_ms']) / wall
    public_share = float(sql['content.reaction_total']['union_ms']) / wall
    expected = {(order, phase) for order in ('base_first', 'both_first')
                for phase in ('ordinary', 'idle', 'hot', 'spread')}
    for r in rows('voting_pairs'):
        phase = r['phase']
        if r['role'] != 'page' or phase not in ('ordinary', 'idle', 'hot', 'spread'):
            continue
        expected.remove((r['order'], phase))
        n = 72 if phase == 'ordinary' else 24
        if not all(int(r[k]) == n for k in ('planned', 'paired', 'base_n', 'both_n', 'base_full', 'both_full')):
            raise ValueError('No latency transfer for incomplete evidence')
        for q in ('p50', 'p95', 'p99'):
            base, later = (float(r[k + '_' + q]) for k in ('base', 'both'))
            target = base * ratio
            needed = max(0, 1 - 250 / later)
            # Prior observations contain no p99 forecast. Do not assign one an error range.
            limit = (max(abs(float(x['transferred_' + q]) / float(x[q]) - 1) for x in sample)
                     if q != 'p99' else None)
            residual = 1 - target / later
            yield dict(order=r['order'], pressure=phase, visits=n, clock=q,
                       base_ms=base, predicted_ms=round(target, 3), observed_ms=later,
                       error_pct=round(100 * residual, 3),
                       earlier_limit_pct=round(100 * limit, 3) if limit is not None else None,
                       outside=int(abs(residual) > limit) if limit is not None else None,
                       unchanged_error_ms=round(abs(later - base), 3),
                       model_error_ms=round(abs(later - target), 3),
                       even_free_public_ms=round(later * (1 - public_share), 3),
                       required_wall_pct=round(100 * needed, 3),
                       required_sql_pct=round(100 * needed / sql_share, 3))
    if expected:
        raise ValueError('Missing pressure pair')


if __name__ == '__main__':
    values = list(forecasts())
    writer = csv.DictWriter(sys.stdout, fieldnames=list(values[0]), lineterminator='\n')
    writer.writeheader()
    writer.writerows(values)
