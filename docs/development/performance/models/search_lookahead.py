"""Price returning Book visits separately from speculative Firsts in a sealed trace."""
import csv
import re
import sys
from pathlib import Path

from listener_overlap import PIT, SEARCH, SEAL, read, reused, score, visits


def prices(rows, seconds):
    """A completed Next and a sibling credited to the same rank pay different bills.

    >>> from listener_overlap import Visit
    >>> row = Visit(1, 'next', 1, 100, 95, 80, 35, 200, {}, {}, None, [SEAL])
    >>> peer = row._replace(calls=0, decisions=[], data=0, normal=0)
    >>> warm = row._replace(calls=2, decisions=['book_rank/next/session_reused'])
    >>> cost = prices([row, peer, warm, row._replace(status=503)], 1)
    >>> cost['heavy'], cost['sealed'], cost['sealed_pg'], cost['total_pg']
    (1, 1, 0.08, 0.24)
    """
    reads = [r for r in rows if r.kind in SEARCH]
    paid = [r for r in reads if r.status == 200 and not reused(r) and r.calls >= 30]
    first = [r for r in paid if r.kind == 'first']
    heavy = [r for r in paid if r.kind == 'next']
    sealed = [r for r in heavy if SEAL in (r.decisions or ())]
    unpaid = [r for r in reads if r.kind == 'first' and r.status == 200 and not reused(r) and not r.data]

    def load(group, field):
        return round(sum(getattr(r, field) for r in group) / (1000 * seconds), 5)

    return dict(first=len(first), paid_openings=sum(PIT in (r.decisions or ()) for r in first),
                unpaid=len(unpaid), unpaid_zero_sql=sum(not r.calls for r in unpaid),
                unpaid_one_sql=sum(r.calls == 1 for r in unpaid), unpaid_over_500ms=sum(r.elapsed > 500 for r in unpaid),
                heavy=len(heavy), sealed=len(sealed),
                all_seal_events=sum((r.decisions or []).count(SEAL) for r in reads),
                **{k + '_calls': sum(r.calls for r in group)
                   for k, group in [('total', reads), ('heavy', heavy), ('sealed', sealed)]},
                **{k + '_' + unit: load(group, field)
                   for k, group in [('total', reads), ('first', first), ('heavy', heavy), ('sealed', sealed)]
                   for unit, field in [('pg', 'data'), ('normal', 'normal')]})


def reduce_series(label, path):
    if not re.fullmatch('[A-Za-z][A-Za-z0-9_-]*', label):
        raise ValueError('Use an anonymous series label')
    arms = sorted((score(label, p.parent) for p in path.glob('book-*/proof.json')), key=lambda row: row[0])
    if len({arm['listeners'] for _, arm in arms}) != 1:
        raise ValueError('Expected one listener topology')
    observed = visits(read(path / 'visits.json'), arms[0][1]['listeners'])
    stop = 0
    for index, (start, arm) in enumerate(arms):
        if start < stop:
            raise ValueError('Overlapping offer windows')
        stop = start + 1000 * arm['seconds']
        if arm['profile'] != 'book-journey':
            continue
        rows = [v for v in observed if start <= v.at < stop]
        if not any(v.kind == 'first' for v in rows):
            raise ValueError('No observed First arrivals')
        yield dict(series=label, arm=index, rate=arm['rate'], seconds=arm['seconds'], listeners=arm['listeners'],
                   **prices(rows, arm['seconds']))


def main(args):
    rows = []
    for arg in args:
        label, path = arg.split('=', 1)
        rows.extend(reduce_series(label, Path(path)))
    if not rows or len({(r['series'], r['arm']) for r in rows}) != len(rows):
        raise ValueError('Expected distinct series labels and mixed offers')
    out = csv.DictWriter(sys.stdout, rows[0].keys(), lineterminator='\n')
    out.writeheader()
    out.writerows(rows)


if __name__ == '__main__':
    main(sys.argv[1:])
