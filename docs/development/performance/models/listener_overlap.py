"""Aggregate listener pressure and Book renewal timing from sealed native traces."""
import csv
import math
import re
import sys
from collections import Counter, namedtuple
from pathlib import Path

from repair_routing import check_order
from window_service import read, score

Visit = namedtuple('Visit', 'listener kind at elapsed normal data calls status grants refusals rejection decisions')
FULL = 'normal/entry/lane_queue_full'
SEARCH = ('first', 'next', 'probe', 'rank')
PIT = 'book_rank/first/pit_opened'
SEAL = 'book_rank/next/session_sealed'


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
        if (v.kind not in (*SEARCH, 'birth', 'detail', 'linked') or type(v.at) is not int or
                type(v.listener) is not int or not 1 <= v.listener <= listeners or
                not all(math.isfinite(t) and t >= 0 for t in (v.elapsed, v.normal, v.data)) or
                v.at <= 0 or type(v.calls) is not int or v.calls < 0 or v.normal > v.elapsed + .001 or
                any(type(n) is not int or n <= 0 for n in v.grants.values())):
            raise ValueError('Invalid listener measurement')
        counts[v.listener] += 1
        result.append(v)
    expected = [(i, counts[i]) for i in range(1, listeners + 1)]
    if len(counts) != listeners or expected != [
        (r['listener'], r['rows']) for r in trace['listeners']
    ]:
        raise ValueError('Incomplete listener trace')
    return result


def reused(v):
    return any(d.endswith('/session_reused') for d in v.decisions or ())


def overlaps(search, detail):
    """Count each Detail at most once per condition, only inside a single grant.

    A contiguous grant of length m within [a, b] has to cover [b-m, a+m]
    if those bounds meet. Shrink both ends by 2 ms for clock granularity.
    Exclude re-entry even when the sum of those grants is large.
    """
    holds = []
    for v in search:
        if sum(n for k, n in v.grants.items() if k.startswith('normal/')) != 1:
            continue
        lo, hi = v.at + v.elapsed - v.normal + 2, v.at + v.normal - 2
        if lo <= hi:
            holds.append((lo, hi, v.listener, v.normal >= 100, not reused(v)))
    holds.sort(reverse=True)
    farthest, cost = Counter(), Counter()
    for v in sorted(detail, key=lambda x: x.at):
        if v.status == 200:
            group, end = 'ok', v.at
        elif v.status == 503 and v.rejection == FULL and v.elapsed < 2 and v.refusals.get(FULL):
            group, end = 'quick', v.at + v.elapsed
        else:
            continue
        while holds and holds[-1][0] <= v.at:
            _, hi, listener, long, remaining = holds.pop()
            for name, match in (('long', long), ('remaining', remaining)):
                if match:
                    farthest[listener, name] = max(farthest[listener, name], hi)
        cost[group] += 1
        for name in ('long', 'remaining'):
            if farthest[v.listener, name] >= end:
                cost[group + '_' + name] += 1
    return cost


def renewal(search):
    """No request identifiers. Match the most optimistic plausible First, allowing reuse."""
    starts, prior, lags = {}, {}, []
    pits = overlapping = overlap_ok = seals = 0
    pg = normal = 0
    for v in sorted(search, key=lambda x: x.at):
        lane = v.listener
        if v.kind == 'first' and PIT in (v.decisions or ()):
            pits += 1
            # An earlier PIT-bearing visit was still open. Neither PIT dispatch
            # times nor execution identities are present in these measurements.
            before = prior.setdefault(lane, [])
            before[:] = [(a, b) for a, b in before if b > v.at + 5]
            if any(a < v.at - 5 for a, _ in before):
                overlapping += 1
                overlap_ok += v.status == 200
                pg += v.data
                normal += v.normal
            before.append((v.at, v.at + v.elapsed))
            if v.status == 200:
                starts.setdefault(lane, []).append((v.at, v.at + v.elapsed))
        if v.kind == 'next' and SEAL in (v.decisions or ()):
            seals += 1
            for a, b in reversed(starts.get(lane, ())):
                if a < v.at - 5005:
                    break
                if b <= v.at + 5:
                    lags.append(v.at + v.elapsed - a)
                    break
    lags.sort()
    return dict(pit=pits, overlaps=overlapping, overlap_ok=overlap_ok,
                overlap_pg_ms=round(pg, 3), overlap_normal_ms=round(normal, 3),
                seals=seals, paired=len(lags),
                over_1s=sum(t > 1000 for t in lags), over_2s=sum(t > 2000 for t in lags),
                **{'gap_p' + str(p): round(lags[math.ceil(len(lags)*p/100)-1], 1) if lags else ''
                   for p in (50, 90)})


def measure(arm, rows):
    search = [v for v in rows if v.kind in SEARCH]
    detail = [v for v in rows if v.kind == 'detail']
    linked = [v for v in rows if v.kind == 'linked']
    cost = overlaps(search, detail)
    seconds = arm['seconds']

    def slots(group, field):
        return round(sum(getattr(v, field) for v in group) / (seconds * 1000), 4)

    linked_ok = sum(v.status == 200 for v in linked)

    def target(field):
        if not cost['ok'] or not linked_ok:
            return ''
        return round((750 * sum(getattr(v, field) for v in detail) / cost['ok'] +
                      150 * sum(getattr(v, field) for v in linked) / linked_ok) / 1000, 4)

    return dict(detail=len(detail), refused=sum(v.rejection is not None for v in detail),
                linked=len(linked), linked_ok=linked_ok, multi_sql=sum(
                    v.status == 200 and v.calls > 1 for v in detail + linked),
                **{k: cost[k] for k in ('quick', 'quick_long', 'quick_remaining', 'ok', 'ok_long', 'ok_remaining')},
                detail_pg=slots(detail + linked, 'data'), detail_normal=slots(detail + linked, 'normal'),
                target_pg=target('data'), target_normal=target('normal'),
                search_pg=slots(search, 'data'), search_normal=slots(search, 'normal'),
                remaining_pg=slots((v for v in search if not reused(v)), 'data'),
                **renewal(search))


def aggregate(label, root):
    if not re.fullmatch('[A-Za-z][A-Za-z0-9_-]*', label):
        raise ValueError('Use an anonymous series label')
    arms = []
    for proof in root.glob('book-*/proof.json'):
        start, arm = score(label, proof.parent)
        arm['proof'] = read(proof).get('repairTrial')
        if arm['profile'] == 'book-journey' and read(proof.parent / 'report.json')['bookJourney']['queryCases'] != 1:
            raise ValueError('Cannot infer repeated First demand across predicates')
        arms.append((start, arm))
    arms.sort(key=lambda item: item[0])
    if not any(a['profile'] == 'book-journey' for _, a in arms) or len({a['listeners'] for _, a in arms}) != 1:
        raise ValueError('Need mixed offers from one listener group')
    if any(a['proof'] is not None for _, a in arms):
        check_order([a for _, a in arms], (arms[0][1]['proof'] or {}).get('order'))
    observed = visits(read(root / 'visits.json'), arms[0][1]['listeners'])
    stop = 0
    for index, (start, arm) in enumerate(arms):
        if start < stop:
            raise ValueError('Overlapping offer windows')
        stop = start + arm['seconds'] * 1000
        if arm['profile'] != 'book-journey':
            continue
        rows = [v for v in observed if start <= v.at < stop]
        if not all(any(v.kind == k for v in rows) for k in ('detail', 'first')):
            raise ValueError('Missing primary or Search visits')
        yield dict(series=label, arm=index, repair_width=(arm['proof'] or {}).get('width', ''),
                   **{k: arm[k] for k in ('rate', 'seconds', 'listeners', 'sessions', 'pool_policy',
                                          'subject_rps', 'search_rps', 'create_rps', 'mix_lower')},
                   **measure(arm, rows))


def main(args):
    output = []
    for arg in args:
        label, path = arg.split('=', 1)
        output.extend(aggregate(label, Path(path)))
    if not output or len({(r['series'], r['arm']) for r in output}) != len(output):
        raise ValueError('Supply distinct label=directory arguments')
    writer = csv.DictWriter(sys.stdout, output[0].keys(), lineterminator='\n')
    writer.writeheader()
    writer.writerows(output)


if __name__ == '__main__':
    main(sys.argv[1:])
