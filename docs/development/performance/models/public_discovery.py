"""Compare physical Search coverage and a visitor actually finding a new original.

Input is the same label=directory as window_service.py. The probes are a small
separate API cohort inside the physical population. Never project their hit
ratio onto the other births. Each probe performs two independent searches.
"""
import csv
import sys
from pathlib import Path

from window_service import read, score


def check(joint, failed, rejected, unseen, families, hits):
    """An unavailable observation can belong to either or both families.

    >>> check(1, 4, 1, 3, [(4, 0), (1, 3)], 5)
    4
    >>> check(1, 4, 1, 3, [(3, 1), (2, 2)], 5)
    4
    >>> check(1, 4, 1, 3, [(4, 0), (3, 1)], 7)
    Traceback (most recent call last):
        ...
    ValueError: Inconsistent visibility observations
    """
    acknowledged = joint + unseen
    counts = [joint, failed, rejected, unseen, hits] + [n for pair in families for n in pair]
    if (any(type(n) is not int or n < 0 for n in counts) or len(families) != 2
            or failed != rejected + unseen or hits != sum(n for n, _ in families)
            or any(n + m != acknowledged or n < joint for n, m in families)
            or hits - joint > acknowledged):
        raise ValueError('Inconsistent visibility observations')
    return acknowledged


def visible(label, path):
    start, arm = score(label, path)
    if arm['profile'] != 'book-journey':
        return start, None
    proof = read(path / 'proof.json')
    report = read(path / 'report.json')
    view = report['indexVisibility']
    if (not view['measured'] or view['maxObservationMs'] != 15000 or
            proof['probesLost'] != view['failed'] or proof['published'] != view['observed']):
        raise ValueError('Expected a 15 s public observation')
    lanes = ['subject', 'discovery']
    families = [view['families'][k] for k in lanes]
    hits = [(f['observed'], f['notObservedAfterAck']) for f in families]
    counts = view['searchOutcomes']
    ack = check(view['observed'], view['failed'], view['createFailures'], view['notObservedAfterAck'],
                hits, counts['visible'])
    if sum(counts.values()) != view['searches'] or proof['allBooks'] != arm['births']:
        raise ValueError('Physical births or public polls do not reconcile')
    # One setup birth precedes the measured visits. A durable insert can
    # outlive its caller. The remaining count has no per-request attribution.
    residual = arm['births'] - proof['fresh'] - 1 - ack
    if residual < 0:
        raise ValueError('Successful originals exceed the physical census')
    # Reconcile this one offer directly. Never match two series by label or
    # decide a floor from rounded throughput. Other offers remain independent.
    replay = report['bookJourney']['publicationProbeReplay']
    complete = (
        proof['status'] == 0 and arm['drained'] and arm['stable'] and report['droppedByK6'] == 0
        and report['arrivalClock'] == 'scheduled' and not report['incompleteOperations']
        and all(report['bookJourney']['searchSteps'][step]['arrivals']['allCorrect']
                for step in ('first', 'second', 'detail'))
        and not (arm['failed'] or arm['missed'] or arm['wrong'] or arm['unconfirmed'])
        and proof['withinPublicationDeadline'] is True and arm['both_15'] == arm['births']
        and report['mixPer20Arrivals'] == {'subject': 15, 'search': 3, 'create': 2}
        and proof['referenceSha256'] == report['bookJourney']['fixtureSha256']
        and report['detailBodyChecked'] and report['searchOrderChecked'] and report['searchExhaustionChecked']
        and report['operations']['subject']['successfulInWindow'] >= 750 * arm['seconds']
        and report['operations']['search']['successfulInWindow'] >= 150 * arm['seconds']
        and arm['timely_acks_both_15'] >= 100 * arm['seconds']
        and ack > 0 and ack == view['observed'] and view['failed'] == 0
        and replay.get('passes') == ack and replay.get('fails') == 0
    )
    out = dict(series=label, complete_offer=int(complete), status=proof['status'], scheduled_failures=arm['failed'],
               missed=arm['missed'], births=arm['births'], both_15=arm['both_15'],
               scheduled_successes=proof['fresh'], unattributed_births=residual, rejected=view['createFailures'],
               probe_acks=ack, both_found=view['observed'], lost_after_ack=view['notObservedAfterAck'],
               exact_replays=replay.get('passes', 0), failed_replays=replay.get('fails', 0))
    for key, f in zip(lanes, families):
        out[key+'_found'] = f['observed']
        out[key+'_max_ms'] = (f['observedLatencyMs'] or {}).get('max', '')
    out.update(polls=view['searches'], unavailable=counts['unavailable'], missing=counts['missing'],
               other=view['searches']-counts['visible']-counts['unavailable']-counts['missing'])
    return start, out


if __name__ == '__main__':
    output = None
    for arg in sys.argv[1:]:
        label, source = arg.split('=', 1)
        rows = sorted(visible(label, p.parent) for p in Path(source).glob('book-*/proof.json'))
        if not any(r for _, r in rows):
            raise ValueError(f'No measured visits for {label}')
        for i, (_, row) in enumerate(rows):
            if row is None:
                continue
            record = dict(arm=i, **row)
            if output is None:
                output = csv.DictWriter(sys.stdout, record.keys(), lineterminator='\n')
                output.writeheader()
            output.writerow(record)
