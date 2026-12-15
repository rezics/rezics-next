"""Split the paid foreground from a stopped receiver cohort and its full recovery."""
import csv
import math
import sys
from collections import Counter
from pathlib import Path

from origin_work import changes, measure
from parallel_service import writer_intervals
from window_service import read, score


def classify(consumer):
    return 'search' if consumer.startswith('search_') else consumer


RELATIONS = {'semantic_links', 'semantic_subject_page_publication'}
ALL = RELATIONS | {'search', 'effects', 'semantic_provider_review', 'rating_classification_ballot'}
PAUSED = {'on': set(), 'all': ALL, 'links': RELATIONS, 'index': {'search'}, 'effects': {'effects'},
          'other': ALL - RELATIONS - {'search'}, 'deps': ALL - {'search'}, 'projections': RELATIONS | {'search'}}


def verify(mode, before, closed, drained, positions, births):
    expected = PAUSED[mode]
    close = changes(before, closed, 'checkpoints', 'consumer', 'positions')
    full = changes(before, drained, 'checkpoints', 'consumer', 'positions')
    by_consumer = Counter(classify(name) for name, amount in full.items() if amount > 0)
    if births <= 0 or positions < births or by_consumer != Counter([*ALL, 'search']):
        raise ValueError('Unexpected delivery cohort')
    for name, distance in full.items():
        observed = close.get(name, 0)
        if distance not in (0, positions) or observed > distance:
            raise ValueError('Incomplete drain or untracked receiver')
        if distance and (classify(name) in expected) != (observed == 0):
            raise ValueError('Unconfirmed active or stopped receiver')


def mutation(snapshot):
    fields = ('n_tup_ins', 'n_tup_upd', 'n_tup_del')
    rows = snapshot['tables']
    by_name = {(r['schemaname'], r['relname']): sum(int(r[f]) for f in fields) for r in rows}
    if len(by_name) != len(rows):
        raise ValueError('Ambiguous table counters')
    return by_name


def physical(before, after):
    first, last = mutation(before), mutation(after)
    if any(last.get(k, -1) < n for k, n in first.items()):
        raise ValueError('Lost or reset table counter')
    return sum(last.values()) - sum(first.values())


def rows(series, root):
    trace = read(root / 'visits.json')
    arms = sorted((*score(series, p.parent), p.parent) for p in root.glob('book-*/proof.json'))
    if not arms:
        raise ValueError('No complete offers')
    for i, (start, arm, d) in enumerate(arms):
        row = measure(series, d, i, start, arm)
        if row['profile'] != 'create-only':
            raise ValueError('Cannot attribute read traffic to writes')
        n, seconds = row['births'], row['seconds']
        before, closed, drained = (read(d / f'tables-{t}.json') for t in ('before', 'closed', 'drained'))
        verify(row['mode'], before, closed, drained, row['positions'], n)
        release = read(d / 'release.json')['released']
        w = sum(writer_intervals(trace, arm['listeners'], start, seconds).values(), Counter())
        clean = w['clean_data'] / w['clean']
        paid = w['data'] / w['created']
        p = dict(series=series, arm=i, mode=row['mode'], rate=arm['rate'], seconds=seconds, births=n,
                 timely=arm['on_time'], p95=arm['create_p95'], ok=w['created'], retries=w['retries'],
                 clean_ms=clean, all_ms=paid, held=w['data'] / (1000 * seconds),
                 retry_ms=(w['retried_data'] - w['retried'] * clean) / w['created'],
                 other_ms=(w['data'] - w['paid']) / w['created'],
                 close_updates=physical(before, closed) / n, total_updates=physical(before, drained) / n,
                 release_offset=release - start - seconds * 1000,
                 tail_ms=start + row['through_ms'] + row['start_error'] - release)
        if p['tail_ms'] <= 0 or not math.isclose(paid, clean + p['retry_ms'] + p['other_ms'], abs_tol=0.001):
            raise ValueError('Unaccounted service')
        for k in ('total', 'application', 'postgres', 'remaining'):
            a, b = row['offer_' + k + '_ms'], row['through_' + k + '_ms']
            p[k + '_offer'] = a / n
            p[k + '_after'] = (b - a) / n
        p['through_cpu'] = row['through_total_ms'] / n
        for k in ('fsyncs', 'fsync_time'):
            p[k + '_close'] = row['closed_' + k] / n
            p[k + '_through'] = row['drained_' + k] / n
        yield {k: round(v, 4) if isinstance(v, float) else v for k, v in p.items()}


if __name__ == '__main__':
    out = None
    for arg in sys.argv[1:]:
        name, path = arg.split('=', 1)
        for row in rows(name, Path(path)):
            if not out:
                out = csv.DictWriter(sys.stdout, fieldnames=row, lineterminator='\n')
                out.writeheader()
            out.writerow(row)
    if not out:
        raise ValueError('No series')
