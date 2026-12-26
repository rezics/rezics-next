"""Count visible publication work and time in the ordinary worker through the last sample.

Use the returned series directories from window_service.py. The worker preload records
completions per interval. Elapsed query times overlap. Host counters include other jobs
on this database and may lag application observations.
"""
import csv
import json
import math
import sys
from collections import Counter
from pathlib import Path

from window_service import read, score


def snapshots(path):
    # The sampler appends a newline per interval. A stopped worker can leave an
    # incomplete last append. Require coverage by complete records on both ends.
    with path.open('rb') as source:
        rows = [json.loads(line) for line in source if line.endswith(b'\n')]
    if len(rows) < 2 or any(a['time'] >= b['time'] for a, b in zip(rows, rows[1:])):
        raise ValueError('Missing or non-monotone publisher clock')
    return rows


def publisher(points, start, end, sites=None, parts=None):
    a, b = [min(range(len(points)), key=lambda i: abs(points[i]['time'] - at)) for at in (start, end)]
    errors = [points[a]['time'] - start, points[b]['time'] - end]
    if a >= b or max(map(abs, errors)) > 2100:
        raise ValueError('Publisher does not cover this interval')
    span = (points[b]['time'] - points[a]['time']) / 1000
    cpu = 0
    counters = Counter()
    for previous, point in zip(points[a:b], points[a + 1:b + 1]):
        for clock in ('user', 'system'):
            delta = point['usage'][clock] - previous['usage'][clock]
            if delta < 0:
                raise ValueError('Publisher CPU counter reset')
            cpu += delta
        for key, charges in point['observations'].items():
            owner, kind = key.split('/')
            if kind in ('bulk', 'request', 'refresh'):
                counters['engine'] += charges['calls']
                counters['engine_ms'] += charges['ms']
                continue
            if kind not in ('sql', 'begin', 'commit', 'rollback'):
                raise ValueError('Unclassified operation')
            if not 0 <= charges['conflicts'] <= charges['calls']:
                raise ValueError('Invalid serialization conflict count')
            attribution = {'subject': 'subject', 'discovery': 'discovery', 'semantic_links': 'links',
                           'semantic_subject_page_publication': 'page'}.get(owner, 'other')
            if parts is not None:
                if (type(charges['calls']) is not int or charges['calls'] <= 0 or
                        not math.isfinite(charges['ms']) or charges['ms'] < 0):
                    raise ValueError('Invalid completed worker charge')
                for key in ('calls', 'ms', 'conflicts'):
                    parts[attribution, kind, key] += charges[key]
            if sites is not None:
                counts = charges.get('sites', {})
                if sum(counts.values()) != charges['conflicts']:
                    raise ValueError('Missing serialization conflict sites')
                for site, count in counts.items():
                    reason, phase = site.split('/')
                    allowed = ('sql', 'freshness', 'authority', 'reserve', 'launch', 'settle', 'inbound',
                               'outbound', 'fence', 'checkpoint') if kind == 'sql' else (kind,)
                    if (reason not in ('dependency', 'concurrent', 'unknown') or phase not in allowed
                            or type(count) is not int or count < 1):
                        raise ValueError('Invalid serialization conflict site')
                    sites[attribution, reason, phase] += count
            counters[attribution + '_conflicts'] += charges['conflicts']
            if owner not in ('discovery', 'subject', 'other'):
                owner = 'relay'
            counters['sql'] += charges['calls']
            counters[owner + '_sql'] += charges['calls']
            counters['sql_ms'] += charges['ms']
            counters['conflicts'] += charges['conflicts']
    return dict(start_error_ms=errors[0], end_error_ms=errors[1], sampled_s=round(span, 3),
                worker_cpu_ms=round(cpu / 1000, 2), **{key: round(counters[key], 2) for key in (
                    'sql', 'sql_ms', 'conflicts', 'subject_sql', 'discovery_sql', 'relay_sql', 'other_sql',
                    'engine', 'engine_ms', 'subject_conflicts', 'discovery_conflicts',
                    'links_conflicts', 'page_conflicts', 'other_conflicts')})


def costs(snapshot):
    counters = Counter()
    for item in snapshot['changes']:
        family = {
            'com.rezics.search.identity_writer.changed.v1': 'writer',
            'com.rezics.subject.created.v1': 'create',
            'com.rezics.semantic.links.projected.v1': 'links',
            'com.rezics.semantic.subject_page.work_committed.v1': 'page',
            'com.rezics.semantic.canonical-generation.delivered.v1': 'canonical',
        }.get(item['type'], 'other')
        counters[family + '_originals'] += item['originals']
        counters['originals'] += item['originals']
        counters['events'] += item['events']
    for item in snapshot['tables']:
        key = item['schemaname'] + '.' + item['relname']
        touched = sum(int(item[name]) for name in ('n_tup_ins', 'n_tup_upd', 'n_tup_del'))
        counters['touched'] += touched
        if key == 'core.consumer_checkpoint':
            counters['checkpoint_touches'] += touched
        if key == 'library.follow_count_health':
            counters['follow_health_touches'] += touched
    return counters


def work(label, path, points, sites=None):
    start, row = score(label, path)
    if row['relation_sessions']:
        raise ValueError('The main worker sampler cannot account for a separate relation executor')
    end = read(path / 'samples.json')[-1]['time']
    previous, final = [costs(read(path / ('tables-' + cut + '.json'))) for cut in ('before', 'drained')]
    final.subtract(previous)
    if any(value < 0 for value in final.values()):
        raise ValueError('Negative counter delta')
    selected = ('series', 'profile', 'rate', 'seconds', 'births', 'both_15', 'observed_s', 'drained')
    result = {key: row[key] for key in selected}
    result.update(publisher(points, start, end, sites))
    result.update({key: final[key] for key in (
        'events', 'originals', 'create_originals', 'writer_originals', 'links_originals',
        'page_originals', 'canonical_originals', 'other_originals', 'touched', 'checkpoint_touches',
        'follow_health_touches')})
    return start, result


def rows(label, root, breakdown=False):
    points = snapshots(root / 'publisher.ndjson')
    observations = []
    for f in root.glob('book-*/proof.json'):
        sites = Counter() if breakdown else None
        start, row = work(label, f.parent, points, sites)
        observations.append((start, row, sites))
    if not observations:
        raise ValueError(f'Missing completed arms in {label}')
    for arm, (_, row, sites) in enumerate(sorted(observations)):
        if not breakdown:
            yield dict(arm=arm, **row)
            continue
        for (owner, reason, phase), count in sorted(sites.items()):
            yield dict(series=label, arm=arm, rate=row['rate'], births=row['births'], owner=owner,
                       reason=reason, phase=phase, conflicts=count)


def main(inputs):
    out = None
    breakdown = inputs[:1] == ['--sites']
    for arg in inputs[int(breakdown):]:
        label, directory = arg.split('=', 1)
        for row in rows(label, Path(directory), breakdown):
            if out is None:
                out = csv.DictWriter(sys.stdout, fieldnames=row.keys(), lineterminator='\n')
                out.writeheader()
            out.writerow(row)


if __name__ == '__main__':
    main(sys.argv[1:])
