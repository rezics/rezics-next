"""Separate measured Detail work from the frequency of reaching each path."""
import csv
import math
import re
import sys
from pathlib import Path

from listener_overlap import visits
from repair_routing import check_order
from window_service import read, score

# The collector keeps only the first eight distinct table names. A title
# stamp by itself also matches the compact holder and the display reader.
POINT = ['dbos.workflow_writer_fence_domain', 'core.consumer_checkpoint', 'semantic.outbound_link',
         'core.partition', 'semantic.title_input_home_revision', 'semantic.subject',
         'semantic.merge_member', 'semantic.redirect']
COSTS = ('calls', 'rows', 'planning', 'execution', 'hits', 'reads', 'generic', 'custom')


def top_level(before, after):
    """A deallocation invalidates even a plausible counter delta.

    >>> top_level({'info': {'dealloc': '0'}}, {'info': {'dealloc': '1'}})
    ('changed', {})

    Both the current and the delayed statement can have the same recorded prefix.

    >>> point = dict(toplevel=True, verb='WITH', relations=POINT)
    >>> before = dict(queries=[point], info=dict(stats_reset=1))
    >>> after = dict(queries=[point, point], info=before['info'])
    >>> top_level(before, after), top_level(after, before)
    (('ambiguous', {}), ('ambiguous', {}))
    """
    if before['info'] != after['info'] or after['info']['stats_reset'] is None:
        return 'changed', {}

    def find(sample):
        return [q for q in sample['queries'] if q['toplevel'] and q['verb'] == 'WITH' and q['relations'] == POINT]

    start, end = find(before), find(after)
    if len(start) > 1 or len(end) > 1:
        return 'ambiguous', {}
    left, right = next(iter(start), None), next(iter(end), None)
    if right is None or left and (left['id'], left['userid']) != (right['id'], right['userid']):
        raise ValueError('Missing or changed public Detail statement')
    cost = {k: right[k] - (left[k] if left else 0) for k in COSTS}
    if (any(v < 0 or not math.isfinite(v) for v in cost.values()) or
            cost['calls'] != cost['generic'] + cost['custom']):
        raise ValueError('Inconsistent Detail counters')
    return 'stable', {k: round(v, 3) for k, v in cost.items()}


def linked_burst(linked):
    """Choose the busiest cluster of multi-statement arrivals by count.

    >>> from types import SimpleNamespace as V
    >>> linked_burst([V(at=t, calls=n, data=3, normal=4) for t, n in [(5,3), (6,1), (505,4), (1006,9)]])
    {'burst_many': 2, 'burst_all': 3, 'burst_ms': 500, 'burst_pg_ms': 6, 'burst_normal_ms': 8}
    """
    clusters = []
    for v in sorted(linked, key=lambda v: v.at):
        if v.calls <= 1:
            continue
        if not clusters or v.at > clusters[-1][-1].at + 500:
            clusters.append([])
        clusters[-1].append(v)
    peak = max(clusters, key=len, default=[])
    return dict(burst_many=len(peak),
                burst_all=sum(peak[0].at <= v.at <= peak[-1].at for v in linked) if peak else 0,
                burst_ms=peak[-1].at - peak[0].at if peak else 0,
                burst_pg_ms=round(sum(v.data for v in peak), 3),
                burst_normal_ms=round(sum(v.normal for v in peak), 3))


def observe(series, root):
    if not re.fullmatch('[A-Za-z][A-Za-z0-9_-]*', series):
        raise ValueError('Use an anonymous series label')
    arms = []
    for proof in root.glob('book-*/proof.json'):
        start, arm = score(series, proof.parent)
        arm['proof'] = read(proof).get('repairTrial')
        arms.append((start, arm, proof.parent))
    arms.sort(key=lambda row: row[0])
    if len({a['listeners'] for _, a, _ in arms}) != 1:
        raise ValueError('Require one listener group')
    if any(a['proof'] is not None for _, a, _ in arms):
        check_order([a for _, a, _ in arms], (arms[0][1]['proof'] or {}).get('order'))
    observed = visits(read(root / 'visits.json'), arms[0][1]['listeners'])
    for i, (start, a, path) in enumerate(arms):
        if a['profile'] != 'book-journey':
            continue
        if read(path / 'report.json')['bookJourney']['queryCases'] != 1:
            raise ValueError('Unidentified selected results')
        seconds = a['seconds']
        rows = [v for v in observed if start <= v.at < start + 1000 * seconds]
        details = [v for v in rows if v.kind in ('detail', 'linked')]
        linked = [v for v in details if v.kind == 'linked']
        writers = [v for v in rows if v.kind == 'birth']
        if not details or not writers:
            raise ValueError('Missing mixed trace')
        charges = {}
        for label, part in [('single', [v for v in details if v.calls == 1]),
                            ('many', [v for v in details if v.calls > 1]),
                            ('linked_many', [v for v in linked if v.calls > 1])]:
            charges[label] = len(part)
            charges[label + '_calls'] = sum(v.calls for v in part)
            for field, key in [('data', 'pg'), ('normal', 'normal')]:
                charges[label + '_' + key] = round(sum(getattr(v, field) for v in part) / (1000 * seconds), 4)
        status, pg = 'off', {}
        if a['statements']:
            status, pg = top_level(*(read(path / f'tables-{t}.json')['statements'] for t in ('before', 'drained')))
        yield dict(series=series, arm=i, rate=a['rate'], seconds=seconds, timely=a['create_rps'],
                   with_publication=a['ack_both_lower'], detail_ok=sum(v.status == 200 for v in details),
                   detail_grants=sum(n for v in details for k, n in v.grants.items() if k.startswith('normal/')),
                   writer_pg=round(sum(v.data for v in writers) / (seconds * 1000), 4),
                   **charges, **linked_burst(linked), statements=status, **{'point_' + k: pg.get(k, '') for k in COSTS})


def main(args):
    output = []
    for arg in args:
        label, root = arg.split('=', 1)
        output.extend(observe(label, Path(root)))
    if not output or len({(r['series'], r['arm']) for r in output}) != len(output):
        raise ValueError('Supply distinct label=directory arguments')
    writer = csv.DictWriter(sys.stdout, output[0].keys(), lineterminator='\n')
    writer.writeheader()
    writer.writerows(output)


if __name__ == '__main__':
    main(sys.argv[1:])
