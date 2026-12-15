"""Reconcile a committed knowledge change with settlement, propagation and CPU.

Use SERIES=PATH to the returned native capacity directories. A relay pause
is a counterfactual, including the complete recovery bill. Its offer interval
cannot establish capacity even if every visited entry happens to be fresh.
"""
import csv
import math
import sys
from pathlib import Path

from capacity_service import service
from window_service import read, score

BIRTH = 'com.rezics.subject.created.v1'
LINK = 'com.rezics.semantic.links.projected.v1'
PAGE = 'com.rezics.semantic.subject_page.work_committed.v1'
SEARCH = 'com.rezics.search.identity_writer.changed.v1'


def counter(rows, key, value):
    result = {}
    for row in rows:
        label = row[key]
        if label in result or int(row[value]) < 0:
            raise ValueError('Duplicate or negative native counter')
        result[label] = int(row[value])
    return result


def changes(before, after, kind, key, value):
    a = counter(before[kind], key, value)
    b = counter(after[kind], key, value)
    if any(b.get(k, -1) < n for k, n in a.items()):
        raise ValueError('Lost or reset native counter')
    return {k: v - a.get(k, 0) for k, v in b.items()}


def fanout(before, after, births):
    # Only sequence zero allocates a position. A notification carrying
    # several other event slots must not count as several positions.
    slots = changes(before, after, 'changes', 'type', 'events')
    heads = changes(before, after, 'changes', 'type', 'originals')
    cursors = changes(before, after, 'checkpoints', 'consumer', 'positions')
    if heads.get(BIRTH, 0) != births or any(heads[k] > slots[k] for k in heads):
        raise ValueError('Different original cohort')
    n = sum(heads.values())
    advances = sum(cursors.values())
    full = sum(d == n for d in cursors.values() if d)
    return dict(events=sum(slots.values()), positions=n, links=heads.get(LINK, 0), page=heads.get(PAGE, 0),
                search=heads.get(SEARCH, 0), other=sum(v for k, v in heads.items() if k not in (BIRTH, LINK, PAGE, SEARCH)),
                consumers=full, partial=sum(d != n for d in cursors.values() if d), advances=advances)


def wal(prior, final):
    def groups(rows):
        result = {}
        for r in rows:
            k = (r['backend_type'], r['context'])
            if k in result or r['timing'] != 'on' or not r['stats_reset']:
                raise ValueError('Missing timing or ambiguous WAL counters')
            result[k] = r
        return result

    a, b = groups(prior), groups(final)
    if not a or a.keys() != b.keys():
        raise ValueError('Changed WAL reporting population')
    totals = dict(writes=0, write_time=0., fsyncs=0, fsync_time=0.)
    for k, r in a.items():
        if r['stats_reset'] != b[k]['stats_reset']:
            raise ValueError('WAL counters reset')
        for field, value in totals.items():
            first, last = r[field], b[k][field]
            if first is None and last is None:
                continue
            diff = type(value)(last) - type(value)(first)
            if not math.isfinite(diff) or diff < 0 or float(first) < 0:
                raise ValueError('Invalid WAL increment')
            if k[0] == 'client backend':
                totals[field] += diff
    if not any(key[0] == 'client backend' for key in a):
        raise ValueError('No client backend')
    return {key: round(value, 3) for key, value in totals.items()}


def settlements(snapshot, births, mode=None):
    keys = ('holders', 'confirmations', 'both')
    ack = '' if snapshot is None else snapshot.get('holderAcknowledgements', '')
    if snapshot is not None and 'holderAcknowledgements' in snapshot:
        if type(ack) is not int or not 0 <= ack <= births or (mode in ('O', 'S') and ack):
            raise ValueError('Invalid sender acknowledgement count')
    # The sender counter measures returns, not distinct recipients. A consumed
    # holder can already be gone at the time of the retained-state census.
    result = dict(holder_acknowledgements=ack)
    if snapshot is None:
        return {**{f'retained_{k}': '' for k in keys}, **result}
    counts = [snapshot.get(k) for k in ('births', *keys)]
    if any(type(n) is not int or n < 0 or n > births for n in counts):
        raise ValueError('Invalid private settlement counters')
    n, h, s, overlap = counts
    if n != births or overlap > min(h, s) or h + s - overlap > n:
        raise ValueError('Inconsistent private settlement cohort')
    return {**{f'retained_{k}': snapshot[k] for k in keys}, **result}


def verify_pause(before, ready, closed, births, setup):
    # The signed mixed issuer commits and verifies a setup Book before
    # reaching its barrier. Earlier write-only captures had no setup.
    if setup and ready is None:
        raise ValueError('Missing post-setup checkpoint census')
    if ready is not None:
        fanout(before, ready, setup)
    paid = fanout(ready if ready is not None else before, closed, births - setup)
    if paid['advances'] or paid['positions'] != births - setup:
        raise ValueError('A receiver advanced or allocated a position under full relay pause')


def measure(series, directory, ordinal, start, arm):
    samples = read(directory / 'samples.json')
    before, closed, drained = (read(directory / f'tables-{k}.json') for k in ('before', 'closed', 'drained'))
    if not arm['stable'] or not arm['drained']:
        raise ValueError('Missing stable drain')
    seconds = arm['seconds']
    release = directory / 'release.json'
    trial = read(release) if release.exists() else dict(mode='ordinary', index=ordinal)
    if trial['index'] != ordinal:
        raise ValueError('Different trial order')
    end = start + seconds * 1000
    if release.exists() and not end <= trial['released'] <= samples[-1]['time']:
        raise ValueError('Release outside recovery')
    births = arm['births']
    size = fanout(before, drained, births)
    offer = fanout(before, closed, births)
    if trial['mode'] == 'all':
        ready = directory / 'tables-ready.json'
        verify_pause(before, read(ready) if ready.is_file() else None, closed, births,
                     int(arm['profile'] == 'book-journey'))
    error, span, cpu = service(samples, start, end)
    _, wall, total = service(samples, start, samples[-1]['time'])
    fields = ('writes', 'write_time', 'fsyncs', 'fsync_time')
    emit = dict(series=series, arm=ordinal, profile=arm['profile'], mode=trial['mode'], rate=arm['rate'],
                seconds=seconds, timely=arm['on_time'], failed=arm['failed'], late=arm['late'],
                missed=arm['missed'], wrong=arm['wrong'], births=births, both=arm['both_15'],
                latest_ms=arm['last_upper_ms'], **size, close_positions=offer['positions'],
                close_advances=offer['advances'], start_error=error[0], end_error=error[1],
                offer_ms=span, through_ms=wall)
    for k in ('total', 'application', 'postgres', 'remaining'):
        emit['offer_' + k + '_ms'] = round(cpu[k] / 1000, 3)
        emit['through_' + k + '_ms'] = round(total[k] / 1000, 3)
    for epoch, data in [('closed', closed), ('drained', drained)]:
        paid = wal(before['wal'], data['wal']) if 'wal' in before else {}
        for k in fields:
            emit[epoch + '_' + k] = paid.get(k, '')
    retained = directory / 'settlements.json'
    emit.update(settlements(read(retained) if retained.is_file() else None, births, trial['mode']))
    return emit


def rows(series, root):
    arms = sorted((*score(series, p.parent), p.parent) for p in root.glob('book-*/proof.json'))
    if not arms:
        raise ValueError('No completed offer')
    for index, (start, arm, directory) in enumerate(arms):
        yield measure(series, directory, index, start, arm)


if __name__ == '__main__':
    out = None
    for arg in sys.argv[1:]:
        name, path = arg.split('=', 1)
        for row in rows(name, Path(path)):
            if not out:
                out = csv.DictWriter(sys.stdout, fieldnames=row, lineterminator='\n')
                out.writeheader()
            out.writerow(row)
    if not out:
        raise ValueError('No series')
