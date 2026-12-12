"""A Home refusal belongs to the opening interval even when Following has appeared."""
import json
import tempfile
import unittest
from pathlib import Path

from browser_receipts import feed


class FeedWindows(unittest.TestCase):
    def read(self, *, late=1, calls=2):
        start = dict(journey='F1', device='desktop', visit=1, member=True, requests=1, elapsed=10)
        settled = dict(calls=1, open=0, failed=0, lateResponses=0, lateFailures=0, refusedPages=0)
        events = [
            ('step', dict(start, interval=0, action='open-home')),
            ('step', dict(start, interval=1, action='following')),
            ('settled', dict(start=0, windows=[
                dict(settled, failed=1, lateResponses=1, lateFailures=late), settled,
            ])),
            ('feed', dict(window=0, stream='default', member=True, continuation=False,
                          status=403, pendingAtSample=True, count=1)),
            ('feed', dict(window=1, stream='following', member=True, continuation=False,
                          status=200, pendingAtSample=False, count=1)),
            ('feed-total', dict(groups=2, calls=calls)),
            ('outside', dict(outside=0, failed=0, open=0, covered=2)),
        ]
        with tempfile.TemporaryDirectory() as directory:
            log = Path(directory) / 'visits'
            log.write_text(''.join(f'linked-reading-{tag} {json.dumps(row)}\n' for tag, row in events))
            return list(feed(log))

    def test_delayed_home_failure_is_not_a_following_failure(self):
        home, following = self.read()
        self.assertEqual((home['step'], home['status'], home['pending_at_sample']), ('open-home', 403, True))
        self.assertEqual((following['step'], following['status'], following['pending_at_sample']),
                         ('following', 200, False))

    def test_missing_response_or_inconsistent_census(self):
        with self.assertRaises(ValueError):
            self.read(late=0)
        with self.assertRaises(ValueError):
            self.read(calls=3)
