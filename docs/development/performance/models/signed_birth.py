"""Contrasts per accepted original, including all attempted work.

Deliver, expand and edit are independent samples at width one. Expansion
and first edit are alternative scenarios, not two transitions on one Book.
"""
import csv
from pathlib import Path
import sys


def bill(rows):
    grouped = {}
    for row in rows:
        name = row['side']
        width, labels = int(row['width']), int(row['labels'])
        key = name, width, labels
        if key in grouped or int(row['n']) != 256:
            raise ValueError('Repeated or incomplete signed cohort')
        members = int(row['first_members']) + int(row['separate_members'])
        if members != labels + 2 or int(row['roles']) != 4 * members + 11:
            raise ValueError('Source census disagrees with logical role coverage')
        expected = labels == 1 or (name != 'prior' and labels <= 4)
        if bool(int(row['original'])) != expected:
            raise ValueError('Unexpected native capture shape')
        if (int(row['scalar_roles']) != (0 if expected else int(row['roles']))
                or int(row['extra_images']) != (2 * (labels - 1) if expected else 0)
                or int(row['first_members']) != (members if expected and name == 'inline' else 0)):
            raise ValueError('First-state count mismatch')
        grouped[key] = row
    for before, after in [('prior', 'continued'), ('continued', 'inline')]:
        for width in (1, 4):
            for labels in (1, 2, 4, 5):
                previous = grouped[before, width, labels]
                candidate = grouped[after, width, labels]

                def saved(metric):
                    return float(previous[metric]) - float(candidate[metric])

                creation = saved('cpu_ms')
                delivered = creation + saved('locator_cpu')
                yield (before, after, width, labels, creation, delivered,
                       delivered + saved('expansion_cpu'), delivered + saved('edit_cpu'))


if __name__ == '__main__':
    with Path(__file__).with_name('signed_birth.csv').open() as data:
        writer = csv.writer(sys.stdout, lineterminator='\n')
        writer.writerow(('before', 'after', 'width', 'labels', 'birth_cpu_ms',
                         'including_locator', 'with_expansion', 'with_first_edit'))
        for result in bill(csv.DictReader(data)):
            writer.writerow([round(v, 5) if isinstance(v, float) else v for v in result])
