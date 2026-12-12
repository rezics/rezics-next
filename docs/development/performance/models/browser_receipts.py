"""Separate browser actions, supporting requests and overlapping timings on captured A offers."""
from __future__ import annotations

import argparse
import csv
import json
import math
import re
import sys
from collections import defaultdict
from pathlib import Path

from browser_visits import EVENT, LINKS, distribution, numbers, recorded, refused


def timings(values, planned):
    times = sorted(values)
    return dict(
        timed=len(times),
        **distribution('correct_ms', times),
        **{f'offered_ms_p{q}': round(times[k - 1], 3) if 0 < (k := math.ceil(planned * q / 100)) <= len(times)
           else None for q in (50, 95, 99)},
    )


def movement(rows):
    """Count the complete Next→Back interaction even when only one step was observed."""
    windows = defaultdict(dict)
    for key, row in rows:
        journey, action, device, member, visit, history, _ = key
        if journey == 'F2' and action in ('next-window', 'return-to-reply'):
            windows[member, device, visit, history][action] = row
    for member in (False, True):
        offered = [window for key, window in windows.items() if key[0] == member]
        if len(offered) != 8:
            raise ValueError('Unexpected discussion offer')
        actions = [r for p in offered for r in p.values() if r]
        completed = [p for p in offered if all(p.values())]
        correct = [p for p in completed if all(r['ok'] for r in p.values())]
        times = [sum(r['ms'] for r in p.values()) for p in correct]
        yield dict(member=member, planned=len(offered), completed=len(completed), correct=len(correct),
                   **timings(times, len(offered)), **refused(actions),
                   **{key: sum(numbers(actions, key)) for key in ('requests', 'readingPages', 'locations', 'threadReads')})


def waits(rows):
    """Price the readiness fence on return, without subtracting it from the visit."""
    for member in (False, True):
        windows = [r for key, r in rows if key[:2] == ('F2', 'next-window') and key[3] == member]
        known = [r for r in windows if r and r['ok'] and 0 <= r.get('memberWaitBeforeNext', -1) <= r['ms']]
        back = [r for key, r in rows if key[:2] == ('F2', 'return-to-reply') and key[3] == member]
        for name, values in (
            ('before-next', numbers(known, 'memberWaitBeforeNext')),
            ('from-ready', [r['ms'] - r['memberWaitBeforeNext'] for r in known]),
            ('return', numbers([r for r in back if r and r['ok']], 'ms')),
        ):
            yield dict(member=member, action=name, planned=len(windows), **timings(values, len(windows)))
        for label, offers in (('next', windows), ('back', back)):
            if not any(r and 'textMs' in r for r in offers):
                continue
            timed = [r for r in offers if r and r['ok'] and r.get('textMs', -1) >= 0
                     and r.get('controlsAfterTextMs', -1) >= 0
                     and r['textMs'] + r['controlsAfterTextMs'] + r.get('memberWaitBeforeNext', 0) <= r['ms'] + .01]
            for step, key in (('text', 'textMs'), ('after-text', 'controlsAfterTextMs')):
                if step == 'after-text' and not member:
                    continue
                yield dict(member=member, action=label + '-' + step, planned=len(offers),
                           **timings(numbers(timed, key), len(offers)))


def settled(path):
    """Rejoin response outcomes to their original windows, retaining work between visits."""
    counts = ('calls', 'open', 'failed', 'lateResponses', 'lateFailures', 'refusedPages')
    groups, seen, outside = defaultdict(list), {}, None
    for line in path.read_text(errors='replace').splitlines():
        if line.startswith('linked-reading-settled '):
            block = json.loads(line.partition(' ')[2])
            for slot, window in enumerate(block['windows'], block['start']):
                if slot in seen or any(type(window.get(k)) is not int or window[k] < 0 for k in counts):
                    raise ValueError('Duplicated or incomplete response accounting')
                seen[slot] = window
        if line.startswith('linked-reading-outside '):
            if outside is not None:
                raise ValueError('More than one visit matrix')
            outside = json.loads(line.partition(' ')[2])
    if not outside or outside['covered'] != sum(w['calls'] for w in seen.values()):
        raise ValueError('Cannot reconcile captured request total')
    for key, row in recorded(path):
        if key[0] in (*LINKS, 'W1-context', 'R'):
            window = seen.pop(row['interval']) if row else None
            if window and window['calls'] != row['requests']:
                raise ValueError('Request count changed after capture')
            groups[key[0]].append(window)
    if seen:
        raise ValueError('Extra response window')
    for journey, windows in groups.items():
        observed = [w for w in windows if w]
        yield dict(journey=journey, planned=len(windows), observed=len(observed),
                   **{k: sum(w[k] for w in observed) for k in counts})
    yield dict(journey='outside', calls=outside['outside'], failed=outside['failed'], open=outside['open'])


def feed(path):
    """Retain late personal Home failures on the step which started the request."""
    totals = list(settled(path))
    windows = {r['interval']: key for key, r in recorded(path)
               if r and key[0] in (*LINKS, 'W1-context', 'R')}
    windows[-1] = ('outside', None, None, None, None)
    observed, census = {}, None
    for line in path.read_text(errors='replace').splitlines():
        if line.startswith('linked-reading-feed-total '):
            if census is not None:
                raise ValueError('Repeated feed census')
            census = json.loads(line.partition(' ')[2])
        if not line.startswith('linked-reading-feed '):
            continue
        item = json.loads(line.partition(' ')[2])
        index, count, status = item['window'], item['count'], item['status']
        member, more, late = item['member'], item['continuation'], item['pendingAtSample']
        key = (index, item['stream'], member, more, status, late)
        if (type(index) is not int or index not in windows or key in observed
                or type(count) is not int or count < 1 or type(member) is not bool or type(more) is not bool
                or (late is not None if index == -1 else type(late) is not bool)
                or item['stream'] not in ('default', 'home', 'following', 'other')
                or status is not None and (type(status) is not int or not 100 <= status < 600)):
            raise ValueError('Invalid final feed group')
        observed[key] = count
    if not observed or census != dict(groups=len(observed), calls=sum(observed.values())):
        raise ValueError('Cannot reconcile the final feed requests')
    for total in totals:
        calls = [(k, count) for k, count in observed.items() if windows[k[0]][0] == total['journey']]
        if (sum(n for _, n in calls) > total['calls']
                or sum(n for k, n in calls if k[4] is None) > total['open']
                or sum(n for k, n in calls if (k[4] or 0) >= 400) > total['failed']
                or sum(n for k, n in calls if k[5] and (k[4] or 0) >= 400) > total.get('lateFailures', 0)):
            raise ValueError('Feed exceeds observed response totals')
    for (index, stream, member, more, status, late), count in observed.items():
        journey, step, device, _, visit = windows[index][:5]
        yield dict(interval=index, journey=journey, step=step, device=device, visit=visit,
                   stream=stream, member=member, continuation=more, status=status,
                   pending_at_sample=late, calls=count)


def outcomes(rows):
    cohorts = defaultdict(list)
    for key, row in rows:
        journey, action, device, member, visit, history, encoding = key
        group = 'all'
        if journey == 'J1':
            group = 'load' if history == 'none' else 'replay' if visit > 2 else 'compressed' if encoding == 'gzip' else 'actions'
        elif journey == 'resume':
            group = action
        elif journey == 'R1':
            group = 'confirmed'
        cohorts[journey, group].append(row)
    for (journey, group), planned in cohorts.items():
        issued = [r for r in planned if r]
        ok = [r for r in issued if r['ok']]
        sampled = [s for r in issued for s in r.get('searches', [])]
        threads = [request for r in issued for request in r.get('threadPaths', [])]
        yield dict(journey=journey, group=group, planned=len(planned), observed=len(issued), correct=len(ok),
                   failed=len(issued)-len(ok), missing=len(planned)-len(issued),
                   **timings(numbers(ok, 'ms'), len(planned)),
                   linked_calls=sum(numbers(issued, 'requests')) if journey in (*LINKS, 'W1-context', 'R') else None,
                   **refused(issued),
                   open_threads=sum(t.get('status') is None for t in threads),
                   open_pages=sum(t.get('status') is None and t['route'].endswith('/reading-page') for t in threads),
                   failed_threads=sum((t.get('status') or 0) >= 400 for t in threads),
                   **{key: sum(numbers(issued, key)) for key in ('readingPages', 'locations', 'threadReads')},
                   attempted_composition=sum(r.get('input') == 'early' for r in issued),
                   held=sum(r.get('held') is True for r in ok),
                   before_hydration=sum(r.get('held') is True and r.get('early') is True for r in ok),
                   search_starts=len(sampled), search_ok=sampled.count(200), search_open=sampled.count(None),
                   search_other=sum(s not in (None, 200) for s in sampled),
                   **distribution('first_frame_ms', numbers(ok, 'frameMs')),
                   **distribution('tap_result_ms', numbers(ok, 'tapToResultMs')),
                   **distribution('intent_frame_ms', numbers(ok, 'submitIntentToResultFrameMs')),
                   **distribution('private_ms', numbers(ok, 'privateMs')))


def matched(control, candidate):
    """Diagnose the price of the same successful steps. Always use outcomes for acceptance."""
    if not candidate:
        raise ValueError('A paired price needs two arms')
    cohorts = defaultdict(list)
    for (key, a), (other, b) in zip(recorded(control), recorded(candidate), strict=True):
        if key != other:
            raise ValueError('Changed original')
        if key[0] in (*LINKS, 'W1-context', 'R'):
            cohorts[key[0]].append((a, b))
    for journey, planned in cohorts.items():
        pairs = [(a, b) for a, b in planned if a and b and a['ok'] and b['ok']]
        for index, arm in enumerate(('control', 'candidate')):
            rows = [p[index] for p in pairs]
            yield dict(journey=journey, arm=arm, offered=len(planned), matched=len(rows),
                       requests=sum(numbers(rows, 'requests')), **refused(rows),
                       **distribution('matched_ms', numbers(rows, 'ms')),
                       **distribution('difference_ms', [b['ms'] - a['ms'] for a, b in pairs] if index else []))


def discovery(path):
    ordered, receipts, total = [], {}, None
    for line in path.read_text(errors='replace').splitlines():
        if (match := EVENT.search(line)) and match[1].startswith('search-startup-'):
            ordered.append(json.loads(match[2]))
        if match := re.search(r'search-startup-settled (\{.*\})', line):
            item = json.loads(match[1])
            if item['index'] in receipts:
                raise ValueError('Duplicate settled interval')
            receipts[item['index']] = item['requests']
        if match := re.search(r'search-startup-outside (\{.*\})', line):
            total = json.loads(match[1])
    if receipts:
        if set(receipts) != set(range(len(ordered))) or total is None:
            raise ValueError('Incomplete Search settlement')
        if (total['outside'] < 0 or total['covered'] != sum(map(len, receipts.values()))
                or total['covered'] + total['outside'] != total['total']):
            raise ValueError('Invalid Search request count')
    for index, sample in enumerate(ordered):
        statuses = sample['searches']
        measures = receipts.get(index, [])
        if receipts and (len(measures) != len(statuses) or any(
            status is not None and m['status'] != status for status, m in zip(statuses, measures, strict=True)
        )):
            raise ValueError('A sampled Search request was replaced')
        yield dict(ordinal=index, path=sample['path'], member=sample['member'], device=sample['device'],
                   action=sample['input'], visit=sample['visit'], encoding=sample.get('compression', 'plain'),
                   ok=sample['ok'], starts=len(statuses), early=sample.get('early'), held=sample.get('held'),
                   browser_submits=sample.get('nativeSubmits', 0) + sample.get('after', {}).get('submits', 0),
                   open_at_back=statuses.count(None), ok_at_back=statuses.count(200),
                   outside_if_first=total['outside'] if index == 0 and total else None,
                   drained=len(measures) if receipts else None,
                   ok_at_end=sum(m['status']==200 for m in measures) if receipts else None,
                   missing_at_end=sum(m['status'] is None for m in measures) if receipts else None,
                   **{k: sum(m['phase'] == k for m in measures) if receipts else None
                      for k in ('before-submit', 'waiting', 'after-result', 'unclassified')},
                   same_again=sum(m.get('sameAsPrevious') is True for m in measures[1:]) if receipts else None,
                   account=sum(m.get('actor') == 'account' for m in measures) if receipts else None,
                   continuation=sum(m.get('continuation') is True for m in measures) if receipts else None,
                   **distribution('native_ms', numbers(measures, 'ms')))


def startup(control, candidate):
    """Keep the original tap and submission clocks and match a single result to each input."""
    plans = [list(recorded(p)) for p in (control, candidate) if p]
    for pair in zip(*plans, strict=True):
        (journey, path, device, member, visit, action, encoding), _ = pair[0]
        if journey != 'J1' or action == 'none':
            continue
        first = {}
        for arm, (_, row) in zip(('control', 'candidate'), pair):
            sample = row or {}
            successful = sample.get('ok', False)
            legs = dict(tap=sample.get('tap'), compose=sample.get('tapToSubmissionMs'),
                        submit=sample.get('submissionMs'), tap_result=sample.get('tapToResultMs'),
                        intent_frame=sample.get('submitIntentToResultFrameMs'), back=sample.get('backMs'))
            if successful:
                if abs(legs['compose'] + legs['submit'] - legs['tap_result']) > 0.01:
                    raise ValueError('Tap and submission intervals do not reconcile')
                # Duration before the tap comes from the browser, the remaining duration from the driver.
                legs['navigation_result'] = legs['tap'] + legs['tap_result']
            else:
                legs['navigation_result'] = None
            if arm == 'control' and successful:
                first = legs
            record = dict(arm=arm, path=path, device=device, member=member, visit=visit, action=action,
                          encoding=encoding, observed=row is not None, correct=successful, early=sample.get('early'),
                          held=sample.get('held'))
            for name, value in legs.items():
                record[f'{name}_ms'] = round(value, 3) if value is not None else None
                record[f'delta_{name}_ms'] = (
                    round(value - first[name], 3) if arm == 'candidate' and successful and
                    value is not None and first.get(name) is not None else None
                )
            yield record


def graph(path):
    seen = set()
    for line in path.read_text(errors='replace').splitlines():
        if match := re.search(r'search-startup-graph (\{.*\})', line):
            row = json.loads(match[1])
            if row['root'] in seen:
                raise ValueError('Multiple builds in the same arm')
            seen.add(row['root'])
            yield dict(root=row['root'], files=row['files'], raw=row['bytes'], gzip6=row['gzip6'],
                       **{k: row['modules'].get(k, 0) for k in (
                           'editor', 'tiptap', 'threadComposer', 'markdownParser', 'myRealmsViews', 'typebox',
                           'typeActions', 'typeScriptParser', 'typeSchema', 'typeValue', 'publishedDocument',
                           'document', 'fullRelease', 'display', 'catalogueReaders', 'candidateReview')})


if __name__ == '__main__':
    tables = dict(actions=outcomes, discussion=movement, graph=graph, discovery=discovery,
                  linked=lambda rows: (r for r in outcomes(rows) if r['journey'] in (*LINKS, 'W1-context', 'R', 'R1')),
                  settled=settled, waits=waits, feed=feed)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('control', type=Path)
    parser.add_argument('candidate', type=Path, nargs='?')
    pair_tables = dict(startup=startup, matched=matched)
    parser.add_argument('--table', choices=[*tables, *pair_tables], default='actions')
    args = parser.parse_args()
    pair = pair_tables.get(args.table)
    results = list(pair(args.control, args.candidate)) if pair else []
    for name, path in [('control', args.control), ('candidate', args.candidate)]:
        if path and not pair:
            data = path if args.table in ('graph', 'discovery', 'settled', 'feed') else list(recorded(path))
            results.extend(dict(arm=name, **record) for record in tables[args.table](data))
    writer = csv.DictWriter(sys.stdout, fieldnames=results[0], lineterminator='\n')
    writer.writeheader()
    writer.writerows(results)
