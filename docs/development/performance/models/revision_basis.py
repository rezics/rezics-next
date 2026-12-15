"""Compare standalone Semantic disclosures with enclosing statement and CPU totals."""
import csv
import math
import re
import sys
from pathlib import Path

from capacity_service import service
from detail_span import POINT, top_level
from parallel_service import price_rank_interval
from window_service import read, score

# The observer retains at most eight relation names per statement in reference order.
INPUTS = ['semantic.definition_activation', *POINT[1:]]
SOURCES = ['semantic.subject', 'semantic.identity_epoch_mapping', 'semantic.identity_epoch_dirty', 'semantic.redirect']
GROUPS = ['semantic.identity_epoch_group', 'semantic.identity_epoch_original',
          'semantic.identity_epoch_native_commit', 'semantic.redirect']


def select(before, after, relations, top, verb=None):
    """Never attribute a shared prefix if it matches multiple statement counters.

    >>> row = dict(id='x', userid='a', toplevel=False, verb='SELECT', relations=GROUPS,
    ...            calls=1, planning=0.1, execution=1.2)
    >>> select([], [row], GROUPS, False)
    (1, 0.1, 1.2)
    >>> select([], [row, dict(row, id='y')], GROUPS, False)
    Traceback (most recent call last):
    ...
    ValueError: Missing or ambiguous statement
    """
    def rows(source):
        return [q for q in source if q['toplevel'] is top and q['relations'] == relations
                and q['verb'] == (verb or ('WITH' if top else 'SELECT'))]

    old, new = rows(before), rows(after)
    if len(old) > 1 or len(new) != 1:
        raise ValueError('Missing or ambiguous statement')
    right = new[0]
    left = old[0] if old else {}
    if left and (left['id'], left['userid']) != (right['id'], right['userid']):
        raise ValueError('Changed statement')
    values = tuple(right[k] - left.get(k, 0) for k in ('calls', 'planning', 'execution'))
    if values[0] <= 0 or any(v < 0 or not math.isfinite(v) for v in values):
        raise ValueError('Missing work or reset payment')
    return values


def series(label, root):
    if not re.fullmatch('[a-zA-Z][a-zA-Z0-9_-]*', label):
        raise ValueError('Use an anonymous label')
    arms = sorted((*score(label, p.parent), p.parent) for p in root.glob('book-*/proof.json'))
    for index, (start, arm, path) in enumerate(arms):
        if arm['profile'] != 'book-journey':
            continue
        if not (arm['statements'] and arm['drained'] and arm['stable']):
            raise ValueError('Expected a stable recovery with statement metering')
        samples = read(path / 'samples.json')
        _, _, cpu = service(samples, start, samples[-1]['time'])
        before, after = [read(path / f'tables-{cut}.json')['statements'] for cut in ('before', 'drained')]
        state, rank = price_rank_interval(before, after)
        row = dict(series=label, arm=index, rate=arm['rate'], seconds=arm['seconds'],
                   total_cpu_ms=round(cpu['total']/1000, 3), postgres_cpu_ms=round(cpu['postgres']/1000, 3),
                   statements=state)
        work = {}
        if rank:
            status, detail = top_level(before, after)
            if status != 'stable':
                raise ValueError('Unpriced Detail')
            for name, sample in (('detail', detail), ('rank', rank)):
                work[name] = tuple(sample[k] for k in ('calls', 'planning', 'execution'))
            for name, relations in [('inputs', INPUTS), ('mapping', SOURCES), ('directory', GROUPS)]:
                work[name] = select(before['queries'], after['queries'], relations, name == 'inputs')
            # Dispatch counts support a one-row sensitivity. Links can change
            # several rows in one call or leave the outward range untouched.
            for name, top, verb, relations in (
                ('selected', False, 'INSERT', ['semantic.search_selected']),
                ('links', True, 'WITH', ['semantic.outbound_link', 'semantic.outbound_link_count']),
            ):
                work[name] = select(before['queries'], after['queries'], relations, top, verb)
        for key in ('detail', 'rank', 'inputs', 'mapping', 'directory', 'selected', 'links'):
            for i, unit in enumerate(('calls', 'plan_ms', 'execute_ms')):
                row[key+'_'+unit] = round(work[key][i], 3) if work else ''
        yield row


if __name__ == '__main__':
    result = []
    for arg in sys.argv[1:]:
        name, directory = arg.split('=', 1)
        result.extend(series(name, Path(directory)))
    if not result or len({(r['series'], r['arm']) for r in result}) != len(result):
        raise ValueError('Provide distinct labelled series')
    writer = csv.DictWriter(sys.stdout, result[0].keys(), lineterminator='\n')
    writer.writeheader()
    writer.writerows(result)
