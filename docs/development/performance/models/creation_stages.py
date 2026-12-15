"""Separate complete signed requests from the interval spent installing state.

A body slot can be released at COMMIT submission only in the experiment.
The outer permit, transaction, home, accounting and deadline remain live.
Report the usable ceiling only at fixed measured prices and timely share.
"""
import csv
import math
import sys
from pathlib import Path

from window_service import read, score


def bounds(outer, inner, births, timely, paid, bodies):
    """Include all failed and retried work, including idle slots on abort.

    >>> bounds(6, 4, 1000, 950, 57000, 38000)
    {'request_ms': 57.0, 'body_ms': 38.0, 'outer_room_ms': 0.0, 'inner_room_ms': 0.0, 'ceiling_s': 100.0}
    >>> bounds(6, 4, 1000, 950, 58000, 39000)['inner_room_ms']
    -1.0
    >>> bounds(4, 6, 1000, 950, 57000, 38000)
    Traceback (most recent call last):
        ...
    ValueError: Invalid nested service
    """
    if (not 0 < inner <= outer or not 0 < timely <= births or
            not 0 < bodies <= paid < math.inf):
        raise ValueError('Invalid nested service')
    return dict(request_ms=round(paid / births, 5), body_ms=round(bodies / births, 5),
                outer_room_ms=round((10 * outer * timely - paid) / births, 5),
                inner_room_ms=round((10 * inner * timely - bodies) / births, 5),
                ceiling_s=round(1000 * timely * min(outer / paid, inner / bodies), 5))


def proposed(name, root=Path(__file__).parent):
    """Use the existing disjoint command phases for a pre-trial prediction."""
    def series(filename):
        with (root / (filename + '.csv')).open() as data:
            return [r for r in csv.DictReader(data) if r['series'] == name]

    offers = series('writer_admission')
    records = series('writer_phases')
    indices = {r['arm'] for r in offers}
    if not indices or len(indices) != len(offers) or {r['arm'] for r in records} != indices:
        raise ValueError('Missing or duplicate writer arms')
    for offer in offers:
        i = offer['arm']
        arms = [r for r in records if r['arm'] == i]
        if (len({r['cohort'] for r in arms}) != len(arms)
                or any(any(r[k] != offer[k] for k in ('births', 'ceiling', 'mode')) or
                       r['count'] != offer[r['cohort']] for r in arms)
                or sum(int(r['count']) for r in arms) != int(offer['starts'])):
            raise ValueError('Mismatched cohort')
        births, timely = int(offer['births']), int(offer['timely'])
        bodies = sum(int(r['count']) * float(r['transaction_body_ms']) for r in arms)
        paid = births * float(offer['ms_per_birth'])
        if not math.isclose(sum(int(r['count']) * float(r['paid_ms']) for r in arms),
                            paid, abs_tol=0.0001 * int(offer['starts'])):
            raise ValueError('Mismatched total command cost')
        yield dict(series=name, arm=i, actual_width=offer['ceiling'], outer=6, inner=4,
                   births=births, timely=timely, **bounds(6, 4, births, timely, paid, bodies))


def split_price(a_count, a_paid, a_total, b_count, b_paid, b_total):
    """Price the change in body residence per original in either order.

    >>> split_price(10, 50, 10, 15, 90, 10)
    (2.75, 1.25)
    >>> split_price(15, 90, 10, 10, 50, 10)
    (-2.75, -1.25)
    >>> split_price(10, 50, 10, 15, 75, 15)
    (0.0, 0.0)
    """
    if min(a_total, b_total, a_count, b_count, a_paid, b_paid) <= 0:
        raise ValueError('Empty body or missing cohort')
    ac, bc = a_count / a_total, b_count / b_total
    ap, bp = a_paid / a_count, b_paid / b_count
    return (bc - ac) * (ap + bp) / 2, (bp - ap) * (ac + bc) / 2


def owner_overlap(s, n):
    """Earlier owner calls must settle even on an aborted attempt."""
    out = dict(overlap=None, ready=None, staged=None, issued=None, rejected=None,
               discarded=None, outstanding_at_join=None, compose_ms=None, submit_ms=None)
    if 'ownerReady' not in s:
        return out
    ready, staged, issued = (s[k] for k in ('ownerReady', 'ownerStaged', 'ownerIssued'))
    failed, early, pending = (s[k] for k in ('ownerFailed', 'ownerEarlyDiscard', 'ownerStillOpen'))
    if (not 0 <= pending <= staged <= ready or not 0 <= failed <= issued or
            issued != s['ownerDone'] or issued != (ready if s['overlap'] else 0) or
            issued != early + (staged if s['overlap'] else 0) or
            not 0 <= s['ownerDuringComposeMs'] <= s['composeMs'] + .001):
        raise ValueError('Missing or unaccounted owner submission')
    return dict(overlap=int(s['overlap']), ready=ready, staged=staged, issued=issued,
                rejected=failed, discarded=early, outstanding_at_join=pending,
                compose_ms=round(s['composeMs'] / n, 5), submit_ms=round(s['ownerIssueMs'] / n, 5))


def actual(name, root, *, diagnostic=False, matched=False):
    """Counters come from one create executor. A COMMIT error can be uncertain."""
    arms = sorted((*score(name, f.parent), f.parent) for f in root.glob('book-*/proof.json'))
    if len(arms) != 5:
        raise ValueError('Need the warmup and both orders')
    for i, (_, a, path) in enumerate(arms):
        s = read(path / 'writer-width.json')
        if matched and i and a['profile'] == 'book-reads':
            if (s['arm'] != i or s['index'] != 2 * i + 1 or a['births'] or
                    any(s[k] for k in ('total', 'paid', 'paidBody', 'entries', 'active', 'pending'))):
                raise ValueError('Creation in read-only control')
            continue
        if (a['wrong'] or (a['missed'] and not diagnostic) or not a['stable'] or not a['drained'] or
                a['profile'] != ('book-journey' if i else 'create-only') or
                s['arm'] != i or s['index'] != 2 * i + 1):
            raise ValueError('Wrong arm or unreconciled offer')
        n, timely = a['births'], a['durable_acks']
        outer, inner = s['width'], s['body']
        if (not all(type(x) is int and x >= 0 for x in (*s['widths'], *s['depths'])) or
                any(s[k] for k in ('active', 'pending', 'queuedAtEnd', 'people')) or
                any(s['widths'][outer + 1:]) or any(s['depths'][inner + 1:]) or
                s['widths'][0] or s['depths'][0] or not 0 < s['peak'] <= inner <= outer <= 6 or
                s['total'] != sum(s['widths']) or s['entries'] != sum(s['depths']) or
                not timely <= s['clean'] + s['retried'] <= n <= s['total'] or
                s['entries'] + s['expired'] != s['entered'] or
                s['passedCommit'] != s['commits'] + s['failedCommits'] or
                s['entries'] != s['passedCommit'] + s['passedAbort']):
            raise ValueError('Unsettled or missing admission')
        paid, bodies, final, wait = (s[k] for k in ('paid', 'paidBody', 'finalMs', 'paidWait'))
        # COMMIT dispatch is included in both the body and the final timer.
        # Never subtract the overlapping prefix twice.
        if (not 0 <= wait <= paid - bodies or not 0 <= final <= paid or
                not math.isclose(bodies, s['msCommitBody'] + s['msAbortBody'], abs_tol=1e-4)):
            raise ValueError('Invalid phase charges')
        prices = bounds(outer, inner, n, timely, paid, bodies)
        if a['missed'] or a['both_15'] != n:
            # Keep censoring visible. Never extrapolate a capacity for this arm.
            prices.update(outer_room_ms=None, inner_room_ms=None, ceiling_s=None)
        yield dict(series=name, arm=i, outer=outer, inner=inner, seconds=a['seconds'],
                   births=n, timely=timely, both=a['both_15'], missed=a['missed'], requests=s['total'],
                   transitions=s['entries'], rollbacks=s['passedAbort'], errors=s['failedCommits'],
                   reported=s['clean'] + s['retried'], conflicts=s['conflicts'],
                   waited=s['queued'], expired=s['expired'], wait_ms=round(wait / n, 5),
                   final_ms=round(final / n, 5), body_abort_ms=round(s['msAbortBody'] / n, 5),
                   other_ms=round((paid - wait - bodies) / n, 5), detail=a['subject_rps'],
                   search=a['search_rps'], create=a['create_rps'], pre_body_ms=round(s['before'] / n, 5),
                   **prices, **owner_overlap(s, n))


if __name__ == '__main__':
    out = None
    for arg in sys.argv[2:]:
        if sys.argv[1] == 'project':
            rows = proposed(arg)
        elif sys.argv[1] in ('observe', 'diagnose'):
            name, directory = arg.split('=', 1)
            rows = actual(name, Path(directory), diagnostic=sys.argv[1] == 'diagnose')
        else:
            raise ValueError('Choose project, observe or diagnose')
        for row in rows:
            if out is None:
                out = csv.DictWriter(sys.stdout, row.keys(), lineterminator='\n')
                out.writeheader()
            out.writerow(row)
