"""Keep user outcomes in their original order statistics, independent of accounting gaps."""
import unittest

from reading_budget import need
from reply_navigation import clock


class TripBudget(unittest.TestCase):
    def test_first_cost_is_computed_inside_each_visit(self):
        # Large waits occur on the small-body turns. Subtracting a marginal
        # p95 body duration from the p95 end time would grant the wrong saving.
        mixed = [(200, 0, 300, 20, 540)] * 18 + [(400, 0, 100, 20, 570)] * 2
        self.assertEqual(need(mixed, .95, 500, 0, 1, 0), 70)
        self.assertEqual(need(mixed, .95, 500, 1, 1, 0), 14)
        self.assertEqual(need(mixed, .95, 500, 0, 0, 1), 'unreachable')

    def test_missing_turns_never_reduce_width(self):
        records = [(200, 0, 200, 10, 450)] * 19
        self.assertEqual(need(records, .95, 500, 0, 1, 0), 0)
        self.assertIsNone(need(records, .99, 500, 0, 1, 0))
        self.assertIsNone(need(records[:-1], .95, 500, 0, 1, 0))

    def test_only_one_returned_member_page_can_own_the_clock(self):
        read = [20, 80, 1, 0, 1, 1, 1, 30, 60, 70, 1900]
        marks = [[0, 10], [2, 90, 1, 0, 1, 20], [3, 95, 1, 0, 1, 20]]
        data = dict(events=marks, reads=[read, [21, 62, 0, 0, 1, 1, 0]], sampled=110)
        visit = dict(document=dict(discussionClock=data, sameDocument=True, posts=20))
        self.assertEqual(clock(visit, False), dict(dispatch=10, read=60, fetch_first=30, transfer_ms=10,
                                                  transfer_bytes=1900, mount=10, enable=5, activated_to_enabled=85))
        self.assertEqual(clock(visit, True), {})
        data['reads'].append(read)
        self.assertEqual(clock(visit, False), {})
