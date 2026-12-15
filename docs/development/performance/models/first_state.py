"""Price a change of representation separately from eliminating a submission.

Input tables contain aggregate observations. The signed, database and clone
timings overlap. Only the unrepresented signed interval is added to the clone.
The output is a conditional transfer to a distinct mixed-workload budget.
"""
import csv
import math
import sys
from pathlib import Path

DIRECTORY = Path(__file__).parent


def rows(name):
    with (DIRECTORY / (name + '.csv')).open(newline='') as stream:
        return list(csv.DictReader(stream))


def cost(row, key):
    value = float(row[key])
    if not math.isfinite(value) or value < 0:
        raise ValueError('Expected a nonnegative measurement for ' + key)
    return value


def projection(control, candidate, signed, budget):
    # Charge assembly even if it took place outside the native transaction.
    residual = max(0, cost(signed, 'gate_body') - cost(control, 'gate_body'))
    base = residual + cost(control, 'gate_body') + cost(control, 'prepare')
    billed = residual + cost(candidate, 'gate_body') + cost(candidate, 'prepare')
    fraction = billed / base
    gap = cost(budget, 'gap_ms') - cost(budget, 'eligible_ms') * (1 - fraction)
    return fraction, gap


def calculate(records, budgets):
    measurements = {(r['kind'], r['arm'], int(r['width']), int(r['labels'])): r for r in records}
    if len(measurements) != len(records):
        raise ValueError('Duplicate observation')
    controls = {r['series']: r for r in budgets if r['arm'] == 'pooled'}
    for width in (1, 4):
        for labels in (1, 2):
            def birth(arm):
                return measurements['birth', arm, width, labels]

            signed, native, split, one = map(birth, ('signed', 'native', 'split', 'one'))
            for row in (signed, native, split, one):
                if not 0 < int(row['clean']) <= int(row['n']) == int(native['n']) <= int(row['opens']):
                    raise ValueError('Mismatched birth cohort')
            composition = cost(native, 'body') - cost(split, 'body')
            last_call = cost(split, 'body') - cost(one, 'body')
            for arm, variant in [('split', split), ('one', one)]:
                def duty(kind, mode=arm):
                    return cost(measurements[kind, mode, 1, labels], 'cpu_ms')

                # Add the whole first expansion and both physical edit transitions,
                # without credit for any native edit/expansion they might replace.
                remaining = (cost(native, 'cpu_ms') - cost(variant, 'cpu_ms')
                             + duty('observe', 'native') - duty('observe')
                             - duty('expand') - duty('change') - duty('copy-change'))
                for series in ('slotSplitA', 'txColdA'):
                    retained, gap = projection(native, variant, signed, controls[series])
                    yield (series, width, labels, arm, composition, last_call, retained, gap, remaining)


if __name__ == '__main__':
    writer = csv.writer(sys.stdout, lineterminator='\n')
    writer.writerow(('series', 'width', 'labels', 'arm', 'composition_ms', 'last_call_ms',
                     'retained', 'remaining_gap_ms', 'after_first_change_cpu_ms'))
    for result in calculate(rows('first_state'), rows('creation_budget')):
        writer.writerow([round(v, 5) if isinstance(v, float) else v for v in result])
