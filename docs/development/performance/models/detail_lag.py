"""Price bounded holder reconstruction between the setup barrier and release."""
import csv
import sys
from pathlib import Path

from command_boundary import statements
from origin_work import measure
from window_service import read, score

HOLDER = ['core.partition', 'core.outbox', 'core.consumer_checkpoint', 'dbos.workflow_writer_fence_domain',
          'semantic.outbound_link', 'semantic.title_input_home_revision', 'semantic.acceptance_current',
          'semantic.account_agent_subject']
DISPLAY = ['dbos.workflow_writer_fence_domain', 'semantic.outbound_link', 'core.partition',
           'semantic.title_input_home_revision', 'semantic.acceptance_current', 'semantic.account_agent_subject',
           'semantic.fact', 'semantic.subject']


def shape(q):
    if q['verb'] == 'WITH' and not q['procedures']:
        if q['relations'] == HOLDER:
            return 'holder'
        if q['relations'] == DISPLAY:
            return 'display'


def prices(before, after):
    a, b = before['statements'], after['statements']
    epoch, costs = statements(a, b, shape)
    if epoch != 'stable' or costs.keys() != {'holder', 'display'}:
        raise ValueError('Need both holder and display in one intact counter epoch')

    def holder(snapshot):
        full = [r for r in snapshot['queries'] if r['toplevel'] and shape(r) == 'holder']
        if len(full) != 1:
            raise ValueError('Ambiguous holder shape')
        return full[0]

    x, y = holder(a), holder(b)
    if (x['id'], x['userid']) != (y['id'], y['userid']):
        raise ValueError('Holder identity changed')
    count, elapsed = costs['holder']
    custom, generic, planning = (y[k] - x[k] for k in ('custom', 'generic', 'planning'))
    if min(custom, generic, planning) < 0 or custom + generic != count or not count:
        raise ValueError('Incomplete holder plan accounting')

    def home(sample):
        row, = (r for r in sample['tables'] if (r['schemaname'], r['relname']) == ('core', 'partition'))
        return row

    x, y = home(before), home(after)
    scans, rows = (int(y[k]) - int(x[k]) for k in ('seq_scan', 'seq_tup_read'))
    if min(scans, rows) < 0:
        raise ValueError('Home statistics went backwards')
    return dict(holders=count, custom=custom, generic=generic, planning_ms=round(planning, 3),
                execution_ms=round(elapsed - planning, 3), displays=costs['display'][0],
                display_ms=round(costs['display'][1], 3), home_scans=scans, home_rows=rows)


def observe(label, root):
    arms = sorted((*score(label, p.parent), p.parent) for p in root.glob('book-*/proof.json'))
    for index, (start, arm, path) in enumerate(arms):
        if arm['profile'] != 'book-journey':
            continue
        trial = measure(label, path, index, start, arm)
        if not arm['statements'] or arm['wrong']:
            raise ValueError('Need a scored offer with correct answers and statement counts')
        steps = read(path / 'steps.json')

        def overload(step):
            return steps.get(step + '/503/overloaded/false', {}).get('count', 0)

        yield dict(series=label, arm=index, mode=trial['mode'], seconds=trial['seconds'], missed=arm['missed'],
                   subject_overload=overload('subject'), visit_detail_overload=overload('detail'),
                   **prices(read(path / 'tables-ready.json'), read(path / 'tables-closed.json')))


if __name__ == '__main__':
    result = []
    for arg in sys.argv[1:]:
        series, directory = arg.split('=', 1)
        result.extend(observe(series, Path(directory)))
    if not result or len({(x['series'], x['arm']) for x in result}) != len(result):
        raise ValueError('Supply distinct label=directory pairs')
    writer = csv.DictWriter(sys.stdout, result[0], lineterminator='\n')
    writer.writeheader()
    writer.writerows(result)
