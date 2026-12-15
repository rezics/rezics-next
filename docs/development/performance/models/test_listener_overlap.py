"""Counterexamples to joining by arrival order or treating elapsed time as a grant."""
import unittest

from listener_overlap import FULL, PIT, SEAL, Visit, overlaps, renewal, visits


def visit(at, elapsed, **changes):
    return Visit(1, 'first', at, elapsed, 0, 0, 0, 200, {}, {}, None, [])._replace(**changes)


class ListenerOverlap(unittest.TestCase):
    def test_only_uninterrupted_same_listener_grants_cover_the_whole_refusal(self):
        # The only certain interval is [122, 198], even for a 100 ms grant.
        held = visit(100, 120, normal=100, grants={'normal/entry': 1})
        search = [held, held._replace(decisions=['book_rank/first/session_reused']),
                  visit(50, 300, normal=300, grants={'normal/entry': 1, 'normal/return': 1}),
                  visit(50, 300, normal=300, grants={'normal/entry': 1}, listener=2)]
        quick = visit(197, 1, kind='detail', status=503, rejection=FULL, refusals={FULL: 1})
        counts = overlaps(search, [
            quick, quick._replace(at=198), quick._replace(refusals={}), quick._replace(elapsed=2),
            visit(121, 20, kind='detail'), visit(122, 20, kind='detail'),
        ])
        self.assertEqual(counts, dict(quick=2, quick_long=1, quick_remaining=1, ok=2, ok_long=1, ok_remaining=1))

    def test_a_seal_cannot_borrow_a_failing_unfinished_or_foreign_first(self):
        start = visit(1000, 300, decisions=[PIT])
        end = visit(2000, 400, kind='next', decisions=[SEAL])
        times = renewal([end, start, start._replace(at=1200, data=80, normal=100), start._replace(at=1800, elapsed=50, status=503),
                         start._replace(at=1900), start._replace(at=1800, elapsed=50, listener=2),
                         end._replace(at=9000)])
        self.assertEqual(times, dict(pit=5, overlaps=1, overlap_ok=1,
                                     overlap_pg_ms=80, overlap_normal_ms=100,
                                     seals=2, paired=1, over_1s=1, over_2s=0,
                                     gap_p50=1200, gap_p90=1200))

    def test_an_incomplete_listener_cannot_improve_the_totals(self):
        row = visit(100, 50)
        trace = dict(fields=Visit._fields, rows=[row], listeners=[dict(listener=1, rows=1)])
        self.assertEqual(visits(trace, 1), [row])
        for bad in (dict(trace, listeners=[]), dict(trace, rows=[row, row]),
                    dict(trace, fields=Visit._fields + ('at',)), dict(trace, rows=[row._replace(normal=60)])):
            with self.assertRaises(ValueError):
                visits(bad, 1)
