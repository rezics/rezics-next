"""Categorical observations from native listeners. Group by request start, not completion."""
import csv
import math
import sys
from collections import Counter, defaultdict, namedtuple
from pathlib import Path

from window_service import read, score


Visit = namedtuple('Visit', 'listener kind at elapsed normal data calls status grants refusals rejection decisions')
SEARCH = ('first', 'next', 'probe', 'rank')
PIT = 'book_rank/first/pit_opened'


def visits(trace, listeners):
    fields = trace['fields']
    if len(set(fields)) != len(fields):
        raise ValueError('Duplicate field')
    take = [fields.index(f) for f in Visit._fields]
    counts, result = Counter(), []
    for row in trace['rows']:
        if len(row) != len(fields):
            raise ValueError('Incomplete visit')
        v = Visit(*(row[i] for i in take))
        if (v.kind not in (*SEARCH, 'birth', 'detail', 'linked', 'other') or type(v.at) is not int or
                type(v.listener) is not int or not 1 <= v.listener <= listeners or
                not all(math.isfinite(t) and t >= 0 for t in (v.elapsed, v.normal, v.data)) or
                v.at <= 0 or type(v.calls) is not int or v.calls < 0 or v.normal > v.elapsed + .001 or
                any(type(n) is not int or n <= 0 for n in v.grants.values())):
            raise ValueError('Invalid listener measurement')
        counts[v.listener] += 1
        result.append(v)
    expected = [(i, counts[i]) for i in range(1, listeners + 1)]
    if expected != [
        (r['listener'], r['rows']) for r in trace['listeners']
    ]:
        raise ValueError('Incomplete listener trace')
    return result


def reused(v):
    return any(d.endswith('/session_reused') for d in v.decisions or ())


def tails(rows):
    groups = defaultdict(list)
    for v in rows:
        if v.kind not in SEARCH:
            continue
        path = 'reused' if reused(v) else ('other-paid' if v.data else 'other-unpaid')
        groups[v.kind, v.status, path].append(v)
    for (kind, status, path), items in sorted(groups.items()):
        elapsed = sorted(v.elapsed for v in items)
        def pct(p):
            return elapsed[math.ceil(p * len(elapsed) / 100) - 1]
        yield dict(role=kind, status=status, path=path, visits=len(items), p50=pct(50), p95=pct(95), p99=pct(99),
                   over250=sum(t > 250 for t in elapsed), over500=sum(t > 500 for t in elapsed),
                   over1000=sum(t > 1000 for t in elapsed), normal_ms=round(sum(v.normal for v in items), 3),
                   data_ms=round(sum(v.data for v in items), 3))


def placements(records):
    groups = defaultdict(list)
    for visit, decision, errors in records:
        if visit.kind != 'birth':
            if decision is not None:
                raise ValueError('Non-writer placement')
            continue
        if type(errors) is not int or errors < 0:
            raise ValueError('Bad conflict count')
        if not decision:
            if visit.status == 201:
                raise ValueError('Successful write missing admission evidence')
            key = 'unobserved', 0, -1, -1
        else:
            if (not all(type(decision[k]) is bool for k in ('queued', 'nearHead', 'near')) or
                    not all(type(decision[k]) is int for k in ('width', 'skipped', 'passed')) or
                    not 1 <= decision['width'] <= 128 or not 0 <= decision['passed'] <= 2 or
                    not 0 <= decision['skipped'] < 4 or
                    (decision['skipped'] and not decision['nearHead']) or
                    (not decision['queued'] and (decision['passed'] or decision['skipped']))):
                raise ValueError('Invalid placement')
            key = ('queue' if decision['queued'] else 'direct', decision['width'],
                   int(decision['nearHead']), int(decision['near']))
        groups[key].append((visit, decision or {}, errors))
    for (mode, width, head, near), items in sorted(groups.items()):
        clean = [v for v, _, m in items if v.status == 201 and m == 0]
        retried = [v for v, _, m in items if v.status == 201 and m]
        yield dict(mode=mode, width=width, head_near=head, near=near, visits=len(items),
                   skipped=sum(bool(d.get('skipped')) for _, d, _ in items),
                   passed_twice=sum(d.get('passed') == 2 for _, d, _ in items),
                   committed=len(clean) + len(retried), retried=len(retried),
                   conflicts=sum(m for _, _, m in items),
                   clean_ms=round(sum(v.data for v in clean), 3),
                   retried_ms=round(sum(v.data for v in retried), 3),
                   total_ms=round(sum(v.data for v, _, _ in items), 3))


def search_grants(listener, room, arrivals):
    """Count actual grants at the decision, classified by the issuing visit's eventual observations."""
    kinds, counts, result = Counter(), Counter(), Counter()
    for ordinal, closed in room['search']:
        if type(ordinal) is not int or ordinal < 1 or type(closed) is not bool:
            raise ValueError('Bad search grant')
        v = arrivals.get((listener, ordinal))
        if not v or v.kind not in SEARCH:
            raise ValueError('Missing local Search visit')
        kinds[v.kind] += 1
        counts[ordinal] += 1
        if counts[ordinal] > sum(n for key, n in v.grants.items() if key.startswith('normal/')):
            raise ValueError('Grant count exceeds issuing visit')
        path = 'reused' if reused(v) else 'opened' if PIT in (v.decisions or []) else 'remaining'
        result[('returned_' if closed else 'live_') + path] += 1
    if kinds != Counter({k: room['held'].get(k, 0) for k in SEARCH}):
        raise ValueError('Incomplete Search grant snapshot')
    return result


def rooms(records, arrivals):
    """Price capacity decisions only. A displaced job did not encounter a full queue on arrival."""
    keys = ('active', 'followers', 'waiting', 'continuing', 'other', 'returning')
    categories = ('write', 'read', 'search', 'unknown')
    grants = [state + '_' + path for state in ('live', 'returned') for path in ('reused', 'opened', 'remaining')]
    groups = defaultdict(list)
    for visit, room in records:
        reason = visit.rejection or ''
        if visit.status != 503 or not reason.endswith(('/lane_queue_full', '/shared_queue_full')):
            if room is not None:
                raise ValueError('Room sample without full terminal decision')
            continue
        role = ('search' if visit.kind in SEARCH else 'write' if visit.kind == 'birth' else 'read')
        if room is None:
            # A producer share can reject a writer before a scheduler call.
            groups[role, reason, 'unsampled', 0, 0, 0].append({})
            continue
        source, width, cap, normal = (room[k] for k in ('source', 'permits', 'capacity', 'normalCapacity'))
        if (room['reason'] != reason or source not in ('check', 'acquire', 'reserve') or
                any(type(n) is not int or n < 0 for n in (width, cap, normal, *(room[k] for k in keys))) or
                room['active'] > width or source != 'reserve' and reason.startswith('normal/') and room['active'] < width):
            raise ValueError('Inconsistent admission sample')
        used = sum(room[k] for k in ('followers', 'waiting', 'continuing', 'returning'))
        if used > normal or used + room['other'] > cap or (used < normal and used + room['other'] < cap):
            raise ValueError('Missing or excessive queue occupants')
        totals = {k: room[k] for k in keys}
        for bucket, total in (('held', 'active'), ('following', 'followers')):
            parts = room[bucket]
            if (any(k not in ('detail', 'linked', 'birth', 'other', *SEARCH) or type(v) is not int or v < 0
                    for k, v in parts.items()) or sum(parts.values()) > room[total]):
                raise ValueError('Charged an unobserved grant')
            observed = (parts.get('birth', 0), parts.get('detail', 0) + parts.get('linked', 0),
                        sum(parts.get(k, 0) for k in SEARCH))
            for kind, n in zip(categories, (*observed, room[total] - sum(observed)), strict=True):
                totals[bucket + '_' + kind] = n
        totals.update(search_grants(visit.listener, room, arrivals))
        groups[role, reason, source, width, cap, normal].append(totals)
    for (role, reason, source, width, cap, normal), items in sorted(groups.items()):
        columns = [*keys, *(b + '_' + k for b in ('held', 'following') for k in categories)]
        yield dict(role=role, reason=reason, source=source, permits=width, capacity=cap, normal_capacity=normal,
                   visits=len(items), **{k: sum(row[k] for row in items) if width else '' for k in columns},
                   **{k: sum(row.get(k, 0) for row in items) if width else '' for k in grants})


def aggregate(label, root, mode):
    trace = read(root / 'visits.json')
    rows = visits(trace, len(trace['listeners']))
    if mode == 'placement':
        i = trace['fields'].index('placement')
        j = trace['fields'].index('retries')
        records = [(v, r[i], r[j]) for v, r in zip(rows, trace['rows'], strict=True)]
    if mode == 'room':
        i = trace['fields'].index('room')
        records = [(v, r[i]) for v, r in zip(rows, trace['rows'], strict=True)]
        j = trace['fields'].index('arrival')
        arrivals = {}
        for v, r in zip(rows, trace['rows'], strict=True):
            if type(r[j]) is not int or r[j] < 1 or (v.listener, r[j]) in arrivals:
                raise ValueError('Invalid local arrival')
            arrivals[v.listener, r[j]] = v
    arms = sorted(score(label, p.parent) for p in root.glob('book-*/proof.json'))
    for n, (start, arm) in enumerate(arms):
        if arm['listeners'] != len(trace['listeners']):
            raise ValueError('Listener mismatch')
        end = start + arm['seconds'] * 1000
        if mode == 'tails':
            raw = tails(v for v in rows if start <= v.at < end)
        else:
            active = (r for r in records if start <= r[0].at < end)
            raw = placements(active) if mode == 'placement' else rooms(active, arrivals)
        for row in raw:
            yield dict(series=label, arm=n, rate=arm['rate'], seconds=arm['seconds'], **row)


if __name__ == '__main__':
    mode = sys.argv[1]
    if mode not in ('tails', 'placement', 'room'):
        raise ValueError('Expected tails, placement or room')
    writer = None
    for pair in sys.argv[2:]:
        label, root = pair.split('=', 1)
        for row in aggregate(label, Path(root), mode):
            if not writer:
                writer = csv.DictWriter(sys.stdout, fieldnames=row, lineterminator='\n')
                writer.writeheader()
            writer.writerow(row)
    if not writer:
        raise ValueError('Missing observation')
