"""Reduce real fixed-arrival Book series, including failures and publisher recovery.

Each argument is label=directory. Use the returned capacity directory directly.
A partial series can still describe completed arms. Do not credit the missing arms.
The data file contains counts and timings only. No event, account or subject identifiers.
"""
import csv
import json
import math
import sys
from pathlib import Path


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def rate(count, seconds):
    return round(count / seconds, 3)


def fixed_mix(timely, creates, seconds):
    """Feasible proportional throughput at this cut, without exchanging actions."""
    return rate(min(timely['subject'] / .75, timely['search'] / .15, creates / .10), seconds)


def verify_admission(proof):
    """Reconcile the finite listener budgets before crediting a capacity run.

    The two entries and their executors share one ingress reservation. Only
    the grants, sessions and waiting places can be added across listeners.

    >>> lane = dict(permits=2, connections=3, bearer=2, reserved=2, returning=1, queue=16, ingressSlots=36)
    >>> case = dict(admission=[lane, lane], httpPermits=4, listeners=2, sessions=6, placement='shared')
    >>> verify_admission(case)
    >>> verify_admission(dict(case, sessions=5))
    Traceback (most recent call last):
        ...
    ValueError: Inconsistent connections budget
    >>> verify_admission(dict(case, admission=[lane, dict(lane, ingressSlots=72)]))
    Traceback (most recent call last):
        ...
    ValueError: Inconsistent shared ingress budget
    """
    if 'admission' not in proof and 'httpPermits' not in proof:
        return  # Historical captures do not prove an individual allocation.
    lanes = proof.get('admission')
    permits = proof.get('httpPermits')
    if type(permits) is not int or not 1 <= permits <= 128 or not isinstance(lanes, list):
        raise ValueError('Missing listener budget')
    if proof['listeners'] == 1 and not lanes and proof['placement'] == 'shared':
        return  # No worker split.
    if not lanes or len(lanes) != proof['listeners'] or not all(isinstance(lane, dict) for lane in lanes):
        raise ValueError('Missing listeners')
    totals = dict(permits=permits, connections=proof['sessions'], bearer=4, reserved=4, returning=2)
    for name, total in totals.items():
        minimum = 0 if name == 'returning' else 1
        if (any(type(lane.get(name)) is not int or lane[name] < minimum for lane in lanes)
                or sum(lane[name] for lane in lanes) != total):
            raise ValueError(f'Inconsistent {name} budget')
    ingress = lanes[0].get('ingressSlots')
    if type(ingress) is not int or not 32 < ingress <= permits + 32 or any(
            lane.get('ingressSlots') != ingress for lane in lanes):
        raise ValueError('Inconsistent shared ingress budget')
    if any(type(lane.get('queue')) is not int or lane['queue'] < 0 for lane in lanes) or sum(
            lane['queue'] for lane in lanes) > 512:
        raise ValueError('Inconsistent queue budget')
    if proof['placement'] == 'subjects':
        if [lane.get('placement') for lane in lanes] != ['entry', 'entry', 'search', 'create']:
            raise ValueError('Missing Subject executor')
        if [lane['returning'] for lane in lanes] != [0, 0, 2, 0]:
            raise ValueError('Inconsistent Search return grants')
        if any(type(lane.get('transfers')) is not int or lane['transfers'] < 1 for lane in lanes[:2]):
            raise ValueError('Missing entry transfer budget')
    elif proof['placement'] != 'shared':
        raise ValueError('Unrecognized listener placement')


def acknowledged(issued, delivered, originals, matched=None):
    """Old samples retain only margins. New observations match both native addresses."""
    lower, upper = max(0, issued + delivered - originals), min(issued, delivered)
    if not 0 <= lower <= upper <= originals:
        raise ValueError('Impossible acknowledgement or publication count')
    if matched is None:
        return lower, upper
    if not lower <= matched <= upper:
        raise ValueError('Matched originals outside the observed margins')
    return matched, matched


def score(label, path):
    proof = read(path / 'proof.json')
    report = read(path / 'report.json')
    evidence = read(path / 'publication.json')
    samples = read(path / 'samples.json')
    times = ['eventSha256', 'earliestMs', 'presentByMs', 'subjectByMs', 'discoveryByMs']
    matched = evidence['fields'] == times + ['timelyDurable']
    if (not matched and evidence['fields'] != times
            or report['windowStartMs'] <= 0 or proof['rate'] != report['offeredRps']
            or proof['seconds'] != report['durationSeconds']
            or proof['profile'] != report['profile']):
        raise ValueError(f'Inconsistent series {label}')
    seen, by_lane, both = set(), [0, 0], []
    paid = joined = 0
    for identity, earliest, present, subject, discovery, *ack in evidence['rows']:
        if len(ack) != int(matched) or matched and type(ack[0]) is not bool:
            raise ValueError('Invalid acknowledgement observation')
        paid += matched and ack[0]
        if identity in seen or earliest > present:
            raise ValueError('Duplicate birth or inverted observation')
        seen.add(identity)
        for i, point in enumerate((subject, discovery)):
            if point is not None:
                if point < earliest:
                    raise ValueError('Publication before earliest birth')
                by_lane[i] += point - earliest <= 15_000
        if subject is not None and discovery is not None:
            both.append(max(subject, discovery) - earliest)
            joined += matched and ack[0] and both[-1] <= 15_000
    if len(seen) != proof['allBooks'] or by_lane != [
        proof['publication'][lane]['within'] for lane in ('subject', 'discovery')
    ]:
        raise ValueError(f'Cannot reconcile both publication families for {label}')
    start = report['windowStartMs']
    seconds = report['durationSeconds']
    end = start + seconds * 1000
    if not samples or samples[-1]['time'] < end:
        raise ValueError('No final sample')
    counts = report['operations']
    offered = report['planned']
    timely = {key: row['successfulInWindow'] for key, row in counts.items()}
    durable = proof.get('durable', 0)
    if durable != timely.get('create', 0) or matched and durable != paid:
        raise ValueError('Unreconciled HTTP acknowledgements')
    finished = sum(row['successful'] + row['failed'] for row in counts.values())
    if offered != proof['rate'] * seconds or finished + report['missedArrivals'] != offered:
        raise ValueError('Issuance gap')
    first = min(samples, key=lambda row: abs(row['time'] - start))
    final = min(samples, key=lambda row: abs(row['time'] - end))
    span = (final['time'] - first['time']) / 1000
    overall = (samples[-1]['time'] - start) / 1000
    # This is the elapsed time through the last observed quiet sample.
    # It charges all paid work and the two-sample check, not a steady-state capacity estimate.
    # Older captures had a hard-coded 40-session aggregate data pool.
    sessions = proof.get('sessions', 40)
    if type(sessions) is not int or not proof['listeners'] <= sessions <= 40:
        raise ValueError('Invalid aggregate session count')
    verify_admission(proof)
    policy = proof.get('poolPolicy', 'unrecorded')
    if policy not in ('shared', 'separate', 'unrecorded') or (policy == 'separate' and sessions < 4 * proof['listeners']):
        raise ValueError('Invalid HTTP pool policy')
    worker = proof.get('workerSessions')
    if worker is not None and (type(worker) is not int or not 3 <= worker <= 100):
        raise ValueError('Invalid worker session count')
    relations = proof.get('relationSessions', 0)
    if type(relations) is not int or (relations and (worker is None or not 2 <= relations <= worker - 3)):
        raise ValueError('Invalid relation session allocation')
    writers = report['accounts']
    if type(writers) is not int or not 1 <= writers <= 400:
        raise ValueError('Invalid signed writer count')
    row = dict(
        series=label, profile=proof['profile'], listeners=proof['listeners'], sessions=sessions, pool_policy=policy,
        worker_sessions=worker or 'unrecorded', relation_sessions=relations, writers=writers,
        buffers=proof['settings']['shared_buffers'], statements=int(proof['statements']),
        rate=proof['rate'], seconds=seconds, on_time=rate(sum(timely.values()), seconds),
        missed=report['missedArrivals'], failed=report['failed'], late=report['successfulAfterWindow'],
        wrong=proof['errors']['wrong_result'],
    )
    for key in ('subject', 'search', 'create'):
        latency = counts.get(key, {}).get('successfulLatencyMs') or {}
        row[key + '_rps'] = rate(timely[key], seconds) if key in timely else ''
        for percentile in (95, 99):
            value = latency.get(f'p({percentile})')
            row[key + f'_p{percentile}'] = round(value, 2) if value is not None else ''
    if not math.isclose(row['on_time'], proof['throughput'], abs_tol=0.001):
        raise ValueError('Timely throughput mismatch')
    row.update(
        durable_acks=proof.get('durable', ''), births=len(seen),
        subject_15=by_lane[0], discovery_15=by_lane[1],
        both_15=sum(age <= 15_000 for age in both), unconfirmed=len(seen) - len(both),
        last_upper_ms=max(both, default=''),
        drained=int(proof['drained']), stable=int(proof['stable']),
        observed_s=round(overall, 2),
        drained_births_s=rate(len(seen), overall) if seen and proof['drained'] else '',
        listener_cores=round((final['ticks'] - first['ticks']) / 100 / span, 3),
    )
    for lane in ('subject', 'discovery', 'effects', 'links', 'page'):
        points = [q['pending'] for s in samples for q in s['queues'] if q['lane'] == lane]
        row[lane + '_peak'] = max(points, default='')
    lower, upper = acknowledged(durable, row['both_15'], len(seen), joined if matched else None)
    mixed = proof['profile'] == 'book-journey'
    row.update(
        native_join=int(matched), ack_both_lower=lower, ack_both_upper=upper,
        http_mix=fixed_mix(timely, durable, seconds) if mixed else '',
        mix_lower=fixed_mix(timely, lower, seconds) if mixed else '',
        mix_upper=fixed_mix(timely, upper, seconds) if mixed else '',
    )
    return start, row


def main(inputs):
    output = None
    for arg in inputs:
        name, directory = arg.split('=', 1)
        arms = sorted(score(name, p.parent) for p in Path(directory).glob('book-*/proof.json'))
        if not arms:
            raise ValueError(f'No finished arms in {name}')
        for _, row in arms:
            if output is None:
                output = csv.DictWriter(sys.stdout, row.keys(), lineterminator='\n')
                output.writeheader()
            output.writerow(row)


if __name__ == '__main__':
    main(sys.argv[1:])
