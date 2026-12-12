"""Price the original 50 sustained reading offers and their complete surrounding session."""
import argparse
import csv
import json
from collections import Counter
from pathlib import Path

from browser_receipts import timings

ACTIONS = dict(next=20, previous=20, keyboard=1, back=1, forward=1, language=2)
ACTIONS.update({'saved-previous': 1, 'old-next': 1, 'old-previous': 1, 'denied': 1, 'current-next': 1})
PLAN = dict(next=20, previous=20, keyboard=1, back=1, forward=1, languages=2, saved=1,
            afterSave=1, oldRelease=2, denied=1, changed=1, depth=15, width=5)


def receipt(path):
    groups = {}
    passed = 0
    for line in path.read_text(errors='replace').splitlines():
        if line.startswith('(pass) warm Next, exact history and withdrawal across a sustained published Book session'):
            passed += 1
        if not line.startswith('j3-observation '):
            continue
        item = json.loads(line.partition(' ')[2])
        groups.setdefault(item.pop('event'), []).append(item)
    if groups.get('plan') != [PLAN]:
        raise ValueError('Expected the original five cycles and full independent offers')
    observed = Counter(x['action'] for x in groups.get('turn', []))
    if observed - Counter(ACTIONS):
        raise ValueError('Unexpected or duplicated reader action')
    if passed > 1 or any(len(groups.get(k, [])) > 1 for k in ('complete', 'total', 'checkpoint')):
        raise ValueError('Repeated session receipts')
    return groups, passed


def counted(records, field, key):
    return sum(r[field][key] for r in records)


def descriptions(turns):
    """Ceiling at two redundant descriptions per eligible visit in the original five-read path."""
    keys = ('all', 'catalogue', 'title', 'metadata', 'exactBody', 'previous', 'next', 'path', 'privateRead',
            'languages', 'openingHead', 'closingHead', 'openingPinned', 'closingPinned')
    for action, planned in ACTIONS.items():
        issued = [r for r in turns if r['action'] == action]
        total = {k: counted(issued, 'cost', k) if issued and all(k in r['cost'] for r in issued) else None
                 for k in keys}
        gross = 2 * sum(r['valid'] and r['activation'] and action not in ('old-next', 'old-previous', 'denied')
                        and 'openingHead' not in r['cost'] and r['cost']['title'] == r['cost']['exactBody'] == 1
                        and r['cost']['catalogue'] >= 5 for r in issued)
        yield dict(action=action, planned=planned, reached=len(issued), **total, original_call_ceiling=gross)


def pairs(turns, action):
    """Use only a single ordered visit and body. Keep missing turns in the planned divisor."""
    for row in turns:
        if row['action'] != action or not row['valid'] or not row['activation']:
            continue
        frame = row['frames']
        t = frame['transport']
        if t['visits'] != 1 or t['bodies'] != 1:
            continue
        a, b, c = (t[k] for k in ('admissionEndMs', 'bodyStartMs', 'bodyEndMs'))
        first = frame['firstUsefulMs']
        if 0 <= a <= b <= c <= first:
            yield a, b - a, c - b, first - c, first, frame['stableMs']


def components(turns):
    """Subtract exposed time within each paired sample, never a marginal percentile."""
    for action in ('next', 'previous'):
        measured = {name: [] for name in ('admission', 'gap', 'body', 'render', 'first', 'fixed')}
        model = {change: [] for change in (0, 10, 25, 50, 75, 100, 125, 150)}
        for admission, gap, body, render, first, _ in pairs(turns, action):
            for key, value in zip(measured, (admission, gap, body, render, first, admission + render), strict=True):
                measured[key].append(value)
            for change, values in model.items():
                values.append(first - gap - min(body, 2 * change))
        for sample, label, elapsed in ((measured, 'observed', True), (model, 'no_gap', False)):
            for key, values in sample.items():
                yield dict(action=action, kind=label, metric=key if elapsed else 'first',
                           exposed_ms_per_pair=None if elapsed else key, planned=ACTIONS[action],
                           within_500=sum(ms <= 500 for ms in values), **timings(values, ACTIONS[action]))


def wave_prices(turns):
    """Keep the gap, render and stabilization. One wave is priced independently in each interval."""
    for action in ('next', 'previous'):
        samples = list(pairs(turns, action))
        n = ACTIONS[action]
        for label, column in [('first', 4), ('stable', 5)]:
            for dose in (0, .25, .5, .75, 1):
                prices = [r[column] - dose * (r[0] / 2 + r[2] / 4) for r in samples]
                yield dict(action=action, metric=label, admission_fraction=dose / 2, body_fraction=dose / 4,
                           planned=n, within_500=sum(p <= 500 for p in prices), **timings(prices, n))


def measurements(turns):
    for key, n in ACTIONS.items():
        observed = [x for x in turns if x['action'] == key]
        good = [x for x in observed if x['valid'] and x['activation']]
        first, stable, gaps = [], [], []
        for row in good:
            frame = row['frames']
            if key != 'denied' and not frame['firstParagraph']:
                raise ValueError('Missing visible first paragraph')
            first.append(frame['firstUsefulMs'])
            stable.append(frame['stableMs'])
            t = frame['transport']
            if t['visits'] == t['bodies'] == 1 and t['bodyStartMs'] >= t['admissionEndMs'] >= 0:
                gaps.append(t['bodyStartMs'] - t['admissionEndMs'])
        prices = {}
        for name, sample in [('first', first), ('stable', stable), ('admission_gap', gaps),
                             ('controls', [r['throughControlsMs'] for r in good])]:
            prices.update({name + '_' + k: v for k, v in timings(sample, n).items()})
        yield dict(action=key, planned=n, reached=len(observed), invalid=len(observed)-len(good),
                   missing=n-len(observed), valid=len(good), first_500=sum(t <= 500 for t in first),
                   stable_500=sum(t <= 500 for t in stable), **prices,
                   initial_paragraph=counted(good, 'frames', 'firstParagraph'),
                   fallback_seen=sum(x['frames']['pendingFrames'] > 0 for x in good),
                   fallback_frames=counted(good, 'frames', 'pendingFrames'),
                   blank_frames=counted(good, 'frames', 'blankFrames'),
                   kernel=counted(observed, 'cost', 'all'), web=counted(observed, 'browser', 'submissions'),
                   duplicate_body=sum(max(0, x['cost']['exactBody']-1) for x in observed),
                   refusals=counted(observed, 'cost', 'refusals'),
                   documents=counted(observed, 'browser', 'documents'),
                   failed=counted(observed, 'browser', 'failed'))


def session(data, passed):
    turns = data.get('turn', [])
    total = data.get('total', [{}])[0]
    checkpoint = data.get('checkpoint', [{}])[0]
    browser = total.get('browser', {})
    counts = ('documents', 'submissions', 'finished', 'failed', 'badStatus', 'errors')
    missing = not data.get('complete')
    return dict(host_pass=passed, completed=False if missing else data['complete'][0]['valid'],
                actions=len(turns), offered=sum(ACTIONS.values()), opens=len(data.get('open', [])),
                kernel=total.get('kernel'), fixture=total.get('fixture'), puts=total.get('puts'),
                ordinary=total.get('ordinaryProgress'), saved=checkpoint.get('exact'),
                ack_ms=checkpoint.get('ackMs'), owner_ms=checkpoint.get('readMs'),
                **{k: browser.get(k) for k in counts})


def save(path, rows):
    if not rows:
        return
    with path.open('w', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=rows[0], lineterminator='\n')
        writer.writeheader()
        writer.writerows(rows)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('log', type=Path)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    data, passed = receipt(args.log)
    args.out.mkdir(parents=True, exist_ok=True)
    save(args.out / 'reading_turns.csv', list(measurements(data.get('turn', []))))
    save(args.out / 'reading_calls.csv', list(descriptions(data.get('turn', []))))
    save(args.out / 'reading_components.csv', list(components(data.get('turn', []))))
    save(args.out / 'reading_waves.csv', list(wave_prices(data.get('turn', []))))
    save(args.out / 'reading_session.csv', [session(data, passed)])
    metrics = ('cycle', 'nodes', 'bodies', 'blocks', 'usedHeap', 'allNodes', 'listeners', 'documents')
    save(args.out / 'reading_memory.csv', [{k: r.get(k) for k in metrics} for r in data.get('memory', [])])
