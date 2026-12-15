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


def price_limits(times, allocation):
    """Conditional drain rate at frozen costs. Visibility can spill to ordinary, never the reverse."""
    relation, publisher, so, sv, do, dv = allocation
    if (relation + publisher != 16 or so + sv + do + dv != 62 or
            any(type(v) is not int or v <= 0 for v in allocation) or
            any(not 0 <= v < float('inf') for v in times.values())):
        raise ValueError('Invalid worker prices or allocation')
    base = [times['relation'] / relation, times['publisher'] / publisher,
            times['subject'] / so, times['discovery'] / do]
    writers = [times['subject_visibility'] / sv, times['discovery_visibility'] / dv]
    shared = [(times['subject'] + times['subject_visibility']) / (so + sv),
              (times['discovery'] + times['discovery_visibility']) / (do + dv)]
    if not max(base + writers):
        raise ValueError('No delivery demand')
    return round(1000 / max(base + writers), 3), round(1000 / max(base + shared), 3)


def price_rows(name, root):
    # A receiver page uses a grant independently of ordinary scalar admission.
    # Only scalar Search is priced here. Count pages from other owners in the pool total.
    samples = {k: snapshots(root / (k + '.ndjson')) for k in ('publisher', 'relation')}
    arms = sorted((*score(name, f.parent), f.parent) for f in root.glob('book-*/proof.json'))
    if not arms:
        raise ValueError('No worker observations')
    for i, (start, arm, path) in enumerate(arms):
        end = read(path / 'samples.json')[-1]['time']
        trial = read(path / 'release.json')
        births = arm['births']
        if (not births or trial['index'] != i or not arm['stable'] or not arm['drained']
                or arm['worker_sessions'] != 18 or not arm['relation_sessions']):
            raise ValueError('Incompatible worker accounting')
        price, waits = {}, {}
        for pool, points in samples.items():
            rows = list(occupied(points, start, end))
            inventory(pool, rows)
            price[pool] = sum((r['active'] + r['page']) * r['span_ms'] / births for r in rows)
            for row in rows:
                key = row['owner']
                if key not in ('subject', 'discovery'):
                    continue
                if row['page']:
                    raise ValueError('Unpriced Search page')
                k = row['span_ms'] / births
                price[key] = (row['active'] + row['transport'] + row['ready']) * k
                price[key + '_visibility'] = (row['visibility'] + row['readmit']) * k
                waits[key] = row['ready'] * k
                waits[key + '_visibility'] = row['readmit'] * k
        immediate = {key: value - waits.get(key, 0) for key, value in price.items()}
        record = dict(series=name, arm=i, mode=trial['mode'], births=births)
        for suffix, data in (('_ms', price), ('_waiting_ms', waits)):
            record.update((key + suffix, round(value, 4)) for key, value in sorted(data.items()))
        for model, limits in [('original', (6, 10, 10, 32, 10, 10)), ('shift', (3, 13, 14, 22, 15, 11))]:
            record[model + '_fixed'], record[model + '_spill'] = price_limits(price, limits)
            record[model + '_immediate'] = price_limits(immediate, limits)[1]
        yield record


if __name__ == '__main__':
    out = None
    modes = {'--copies': copy_groups, '--prices': price_rows}
    reader = modes.get(sys.argv[1] if len(sys.argv) > 1 else None, reduce)
    for arg in sys.argv[1 if reader is reduce else 2:]:
        series, root = arg.split('=', 1)
        for row in reader(series, Path(root)):
            if not out:
                out = csv.DictWriter(sys.stdout, row.keys(), lineterminator='\n')
                out.writeheader()
            out.writerow(row)
    if not out:
        raise ValueError('No series')
