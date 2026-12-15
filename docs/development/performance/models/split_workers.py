"""Separate the active budgets of the main and relation executors on one host."""
import csv
import sys
from pathlib import Path

from parallel_service import occupied, scheduler_interval
from publication_work import publisher, snapshots
from window_service import read, score


def inventory(executor, rows):
    expected = dict(publisher={'subject', 'discovery'}, relation={'semantic_links', 'semantic_subject_page_publication'})
    labels = [r['owner'] for r in rows]
    if executor not in expected or len(labels) != len(set(labels)):
        raise ValueError('Unknown executor or duplicate owner')
    owners = {row['owner'] for row in rows if row['owner'] != 'other' and row['active'] + row['page'] > 0}
    if owners != expected[executor] or set(labels) - expected[executor] - {'other'}:
        raise ValueError('Wrong executor or incomplete active grant observation')


def summarize(points, executor, start, end, births):
    if not births:
        raise ValueError('Expected durable originals')
    bill = publisher(points, start, end)
    rows = list(occupied(points, start, end))
    inventory(executor, rows)
    timeline = [[p['time'], *p['scheduler']] for p in points]
    runtime = scheduler_interval(timeline, start, end)
    active = sum(r['active'] + r['page'] for r in rows)
    span = runtime['span_ms']
    if any(r['span_ms'] != span for r in rows) or abs(bill['sampled_s'] * 1000 - span) > 0.01:
        raise ValueError('Different worker windows')
    # Process cpuUsage includes the other isolate. Sum the two serving
    # threads separately and keep the independent cgroup for host charges.
    summary = dict(**runtime, grants=round(active, 5), grant_ms=round(active * span / births, 3),
                   cpu_per_birth=round(runtime['cpu_ms'] / births, 4))
    for k in ('sql', 'sql_ms', 'conflicts', 'engine', 'engine_ms'):
        summary[k] = bill[k]
        summary[k + '_per_birth'] = round(bill[k] / births, 5)
    for owner, prefix in [('subject', 'subject'), ('discovery', 'discovery'),
                          ('semantic_links', 'links'), ('semantic_subject_page_publication', 'page'), ('other', 'other')]:
        row = next((r for r in rows if r['owner'] == owner), None)
        for group, fields in [('busy', ('active', 'page')), ('ordinary', ('active', 'page', 'transport', 'ready')),
                              ('visibility', ('visibility', 'readmit'))]:
            summary[prefix + '_' + group] = round(sum(row[k] for k in fields), 5) if row else ''
    return summary


def reduce(name, root):
    samples = {k: snapshots(root / (k + '.ndjson')) for k in ('publisher', 'relation')}
    arms = sorted((*score(name, f.parent), f.parent) for f in root.glob('book-*/proof.json'))
    if not arms:
        raise ValueError('No completed offer')
    for i, (at, arm, path) in enumerate(arms):
        trial = read(path / 'release.json')
        if not arm['relation_sessions'] or trial['index'] != i or not arm['drained'] or not arm['stable']:
            raise ValueError('Unconfirmed worker population')
        for period, end in [('offer', at + arm['seconds'] * 1000), ('through', read(path / 'samples.json')[-1]['time'])]:
            for executor, points in samples.items():
                yield dict(series=name, arm=i, rate=arm['rate'], mode=trial['mode'], period=period,
                           executor=executor, births=arm['births'], **summarize(points, executor, at, end, arm['births']))


def copy_counts(mode, counters):
    if mode not in ('G', 'H') or len(counters) != 6 or any(type(v) is not int or v < 0 for v in counters):
        raise ValueError('Unknown copy price or counters')
    offered, inputs, installed, holders, verified, returned = counters
    if mode == 'H' and any(counters[2:]):
        raise ValueError('Grouped copy activity in the individual arm')
    # A group returns all sources or none. Re-offered inputs and successful
    # returns are work, never a count of distinct current Subjects.
    for groups, sources in [(offered - installed, inputs - holders),
                            (installed - verified, holders - returned), (verified, returned)]:
        if groups < 0 or not 2 * groups <= sources <= 32 * groups:
            raise ValueError('Partial or impossible holder group')
    return dict(offers=offered, inputs=inputs, committed=installed, copies=holders,
                confirmed=verified, returned=returned, unconfirmed=holders-returned)


def copy_groups(name, root):
    arms = sorted((*score(name, f.parent), f.parent) for f in root.glob('book-*/proof.json'))
    if not arms:
        raise ValueError('Missing copy observations')
    for i, (_, arm, path) in enumerate(arms):
        trial = read(path / 'release.json')
        detail = read(path / 'settlements.json')
        births = arm['births']
        returns = detail['holderAcknowledgements']
        if (trial['index'] != i or not arm['stable'] or not arm['drained'] or detail['births'] != births
                or type(returns) is not int or not 0 <= returns <= births):
            raise ValueError('Different copy cohort')
        yield dict(series=name, arm=i, mode=trial['mode'], births=births, scalar=returns,
                   **copy_counts(trial['mode'], detail['pageWindow']))


if __name__ == '__main__':
    out = None
    groups = sys.argv[1:2] == ['--copies']
    reader = copy_groups if groups else reduce
    for arg in sys.argv[2 if groups else 1:]:
        series, root = arg.split('=', 1)
        for row in reader(series, Path(root)):
            if not out:
                out = csv.DictWriter(sys.stdout, row.keys(), lineterminator='\n')
                out.writeheader()
            out.writerow(row)
    if not out:
        raise ValueError('No series')
