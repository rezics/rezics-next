"""What must a cheaper first revision remove from the paid mixed workload?

Use only top-level wall time. Separate statements may overlap on different
connections. Shape groups do not assign a statement to a particular user.
"""
import csv
import sys
from pathlib import Path

from command_boundary import statement_family, statements
from detail_span import POINT
from window_service import read, score

NATIVE = {
    ('WITH', (), ('core.partition', 'core.outbox', 'editorial.write_basis', 'core.receipt')): 'fence',
    ('SELECT', ('semantic.prepare_birth_holder',), ()): 'holder',
    ('WITH', (), tuple(POINT)): 'detail',
    **{('WITH', ('search.subject_birth_' + phase,), ('core.partition',)): 'publisher'
       for phase in ('reserve', 'launch', 'confirm')},
}


def family(q):
    if q.get('operation') == 'book-rank':
        return 'rank'
    shape = q['verb'], tuple(q['procedures']), tuple(q['relations'])
    return NATIVE.get(shape) or statement_family(q) or 'remainder'


def observe(label, directory):
    arms = sorted((*score(label, p.parent), p.parent) for p in directory.glob('book-*/proof.json'))
    for i, (_, arm, path) in enumerate(arms):
        if not arm['statements'] or not arm['drained'] or not arm['stable'] or arm['wrong']:
            raise ValueError('Need a settled, correct statement run')
        status, values = statements(*(read(path / f'tables-{t}.json')['statements']
                                      for t in ('before', 'drained')), classify=family)
        if not values:
            yield label, i, arm['profile'], status, '', '', ''
        for name, (calls, ms) in sorted(values.items()):
            if calls or ms:
                yield label, i, arm['profile'], status, name, calls, round(ms, 3)


if __name__ == '__main__':
    rows = []
    for arg in sys.argv[1:]:
        series, root = arg.split('=', 1)
        rows.extend(observe(series, Path(root)))
    if not rows or len({(r[0], r[1], r[4]) for r in rows}) != len(rows):
        raise ValueError('Supply distinct label=directory pairs')
    writer = csv.writer(sys.stdout, lineterminator='\n')
    writer.writerow(('series', 'arm', 'profile', 'counters', 'shape', 'calls', 'elapsed_ms'))
    writer.writerows(rows)
