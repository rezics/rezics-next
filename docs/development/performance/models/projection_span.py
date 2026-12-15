"""Price both independent publication lanes through recovery on returned Book arms.

Use label=directory arguments as in window_service.py. Export only totals. Never
add database elapsed time, client elapsed time and occupied grants together.
"""
import csv
import math
import sys
from collections import Counter
from pathlib import Path

from parallel_service import occupied
from publication_work import publisher, snapshots
from repair_routing import check_order
from window_service import read, score


OWNERS = ('subject', 'discovery')
KINDS = ('sql', 'begin', 'commit', 'rollback')
# Exact ordered procedure and relation names from the sanitized top-level census.
WITH = {
    'search.subject_birth_reserve,core.partition': 'reserve',
    'search.subject_birth_launch,core.partition': 'launch',
    'search.subject_birth_confirm,core.partition': 'confirm',
    'search.subject_birth_settle,core.partition,core.outbox': 'settle',
    'core.consumer_checkpoint,core.outbox,core.partition': 'checkpoint',
    'core.consumer_checkpoint,core.partition,core.outbox': 'shared_intake',
    'library.subject_listing': 'listing',
    'semantic.search_selection_state,semantic.redirect,semantic.revision': 'opening',
    'semantic.search_selected': 'selections',
    'semantic.candidate,semantic.hidden_candidate,semantic.record_lifecycle,semantic.statement_disclosure,'
    'semantic.retraction': 'descriptive',
    'semantic.search_selected,semantic.candidate,semantic.hidden_candidate,semantic.statement_disclosure,'
    'semantic.acceptance_current,semantic.retraction': 'relations',
    'core.partition,semantic.search_selection_state,semantic.redirect,semantic.revision': 'reanchor',
    'semantic.definition_release,semantic.search_selected,core.partition,semantic.search_selection_state,'
    'semantic.redirect,semantic.revision': 'credits',
    'search.discovery_copy,search.public_filter_repair_authority,semantic.subject,'
    'dbos.workflow_writer_fence_domain,search.identity_receiving_native_pending': 'discovery_intent',
    'search.discovery_copy,semantic.subject,dbos.workflow_writer_fence_domain,'
    'search.public_filter_repair_authority,search.identity_receiving_native_pending': 'discovery_scalar',
    'search.discovery_copy,search.public_filter_repair_authority': 'discovery_settle',
}
GROUPS = (*WITH.values(), 'discovery_keys')


def census(directory, births):
    before, after = (read(directory / f'tables-{phase}.json').get('statements') for phase in ('before', 'drained'))
    if before is None and after is None:
        return dict(pg_status='unmeasured')
    if not before or not after:
        raise ValueError('Incomplete statement evidence')
    for key in ('stats_reset', 'dealloc'):
        if before['info'][key] != after['info'][key]:
            return dict(pg_status=key)
    prior = {}
    totals = Counter()
    for stage in (before, after):
        index = set()
        for stmt in stage['queries']:
            if not stmt['toplevel']:
                continue
            key = stmt['userid'], stmt['id']
            if key in index:
                raise ValueError('Duplicate top-level statement')
            index.add(key)
            if stage is before:
                prior[key] = stmt
                continue
            old = prior.pop(key, {})
            signature = ','.join(stmt['procedures'] + stmt['relations'])
            group = WITH.get(signature) if stmt['verb'] == 'WITH' else None
            if stmt['verb'] == 'SELECT' and signature == 'semantic.subject,search.discovery_copy':
                group = 'discovery_keys'
            if group is None:
                continue
            for field in ('calls', 'rows', 'planning', 'execution', 'hits'):
                difference = stmt[field] - old.get(field, 0)
                if not math.isfinite(difference) or difference < 0:
                    raise ValueError('Statement counter reset')
                totals[group, field] += difference
    if prior:
        raise ValueError('Statement entries lost')
    result = dict(pg_status='complete')
    for name in GROUPS:
        if name == 'confirm' and not totals[name, 'calls']:
            continue  # Retain pre-confirmation arm columns for the original controls.
        for field in ('calls', 'rows', 'planning', 'execution', 'hits'):
            result[name + '_' + field] = totals[name, field] / births
    return result


def charges(points, first, last, births):
    parts = Counter()
    timing = publisher(points, first, last, parts=parts)
    rows = {r['owner']: r for r in occupied(points, first, last)}
    result = {k: timing[k] for k in ('start_error_ms', 'end_error_ms')}
    low, high = first + timing['start_error_ms'], last + timing['end_error_ms']
    engine = Counter()
    for point in points:
        if not low < point['time'] <= high:
            continue
        for key, bill in point['observations'].items():
            name, operation = key.split('/')
            if name in OWNERS and operation in ('request', 'bulk', 'refresh'):
                for field in ('calls', 'ms'):
                    value = bill[field]
                    if not math.isfinite(value) or value < 0:
                        raise ValueError('Invalid submitted transport cost')
                    engine[name, operation, field] += value
    for owner in OWNERS:
        row = rows[owner]
        result[owner + '_active_ms'] = (row['active'] + row['page']) * row['span_ms'] / births
        result[owner + '_conflicts'] = timing[owner + '_conflicts']
    active = sum(result[owner + '_active_ms'] for owner in OWNERS)
    for kind in KINDS:
        for field in ('ms', 'calls'):
            result[kind + '_' + field] = sum(parts[o, kind, field] for o in OWNERS) / births
    if min(active, result['sql_ms'], result['sql_calls']) <= 0:
        raise ValueError('Missing active or statement charges')
    result.update(active_ms=active, total_query_ms=sum(result[k + '_ms'] for k in KINDS),
                  total_calls=sum(result[k + '_calls'] for k in KINDS),
                  body_pct_to_halve=50 * active / result['sql_ms'])
    for owner in OWNERS:
        for state in ('page', 'transport', 'ready', 'visibility', 'readmit'):
            result[f'{owner}_{state}_ms'] = rows[owner][state] * rows[owner]['span_ms'] / births
        # A transport wait returns the grant while keeping the ordinary
        # admission. A parked visibility wait keeps a separate reservation.
        for lane, states in [('ordinary', ('active', 'transport', 'ready')),
                             ('parked', ('visibility', 'readmit'))]:
            result[f'{owner}_{lane}_ms'] = (
                sum(rows[owner][k] for k in states) * rows[owner]['span_ms'] / births)
        for operation in ('request', 'bulk', 'refresh'):
            for field in ('calls', 'ms'):
                result[f'{owner}_{operation}_{field}'] = engine[owner, operation, field] / births
    return result


def series(label, root):
    arms = sorted((score(label, p.parent), p.parent) for p in root.glob('book-*/proof.json'))
    if not arms:
        raise ValueError('Missing Book offers')
    published = root / 'publisher.ndjson'
    points = snapshots(published) if published.is_file() else None
    for (_, arm), directory in arms:
        arm['proof'] = read(directory / 'proof.json').get('repairTrial')
    rows = [arm for (_, arm), _ in arms]
    if any(r['proof'] is not None for r in rows):
        check_order(rows, (rows[0]['proof'] or {}).get('order'))
    for i, ((start, arm), directory) in enumerate(arms):
        n = arm['births']
        if n <= 0 or not arm['stable'] or not arm['drained'] or arm['unconfirmed']:
            raise ValueError('Need positive originals and complete publication')
        result = dict(series=label, arm=i, width=(arm['proof'] or {}).get('width'))
        for key in ('profile', 'rate', 'seconds', 'births', 'both_15', 'subject_15', 'discovery_15',
                    'last_upper_ms', 'worker_sessions', 'relation_sessions'):
            result[key] = arm[key]
        if points and not arm['relation_sessions']:
            result.update(charges(points, start, read(directory / 'samples.json')[-1]['time'], n))
        result.update(census(directory, n))
        # The pre-intervention query templates establish the exposure, not
        # member identity. This sensitivity prices one eligible tagged cohort
        # for every matching set of calls, using this arm's average charges.
        if 'active_ms' in result and result['pg_status'] == 'complete':
            cohorts = min(result[name + '_calls'] for name in ('opening', 'credits', 'reanchor'))
            result['exposed_calls'] = 8 * cohorts
            result['exposed_query_ms'] = cohorts * sum(
                count * result[k + '_ms'] / result[k + '_calls']
                for k, count in [('sql', 4), ('begin', 2), ('commit', 2)])
        yield {k: round(v, 5) if isinstance(v, float) else v for k, v in result.items()}


if __name__ == '__main__':
    rows = [r for arg in sys.argv[1:] for label, directory in [arg.split('=', 1)] for r in series(label, Path(directory))]
    if not rows:
        raise SystemExit('Expected label=directory arguments')
    keys = list(dict.fromkeys(key for row in rows for key in row))
    writer = csv.DictWriter(sys.stdout, fieldnames=keys, lineterminator='\n')
    writer.writeheader()
    writer.writerows(rows)
