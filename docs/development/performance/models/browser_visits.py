"""Reconcile the full production browser matrix with a captured host log. Emit no URLs or text."""
from __future__ import annotations

import argparse
import csv
import json
import math
import re
import sys
from collections import Counter, defaultdict, deque
from pathlib import Path

from journey_stages import distribution

LINKS = {
    'W1': ('after-adoption', 'source', 'back-to-character', 'appearances', 'linked-work', 'characters',
           'cast-credit', 'return-to-appearances', 'realm-discussion'),
    'F2': ('exact-reply', 'parent-context', 'earlier-parent', 'back-to-reply', 'next-window', 'return-to-reply'),
    'F1': ('open-home', 'following', 'next', 'previous', 'thread', 'thread-upvote', 'back-to-voted-thread'),
}
CONTEXTS = (('original', 'second'), ('fallback', 'retained', 'global'))
DEVICES = ('desktop', 'phone')
CONTINUE = ('to exact Continue link', 'Continue to exact paragraph', 'Continue to chapter heading',
            'chapter heading to paragraph alignment')
STEPS = ('title to exact work result', 'result to Work', 'Back to exact result', 'Forward to Work',
         'Work to both Editions', 'selected Edition', 'Edition to original Work',
         'Work to available catalogues', 'catalogue to chapter link', 'chapter to first readable paragraph',
         'Back to chapter list', 'Forward to exact chapter', 'save to acknowledgement',
         'acknowledgement to exact private readback')
EVENT = re.compile(r'\b(search-startup-(?:sample|compressed|replay)|linked-reading-(?:step|reaction|return)|reader-step)\s+({.*})')


def schedules():
    """One entry per scheduled action. Retain device, viewer, input, reuse and reply history."""
    for path in ('home', 'books'):
        for compression in ('plain', 'gzip'):
            for _ in range(3):
                yield 'J1', path, 'desktop', False, 1, 'none', compression
        for device in DEVICES:
            for member, action in ((False, 'early'), (True, 'early'), (False, 'ready'), (False, 'enter')):
                for visit in (1, 2):
                    yield 'J1', path, device, member, visit, action, 'plain'
            for visit in (1, 2):
                yield 'J1', path, device, False, visit, 'early', 'gzip'
    for visit in range(3, 11):
        yield 'J1', 'home', 'desktop', False, visit, 'early', 'plain'
    yield 'W1', 'before-adoption', 'desktop', False, 1, None, None
    for device in DEVICES:
        for member in (False, True):
            for visit in (1, 2):
                for journey, actions in LINKS.items():
                    if journey == 'F1' and not member:
                        continue
                    for history in ((0, 1) if journey == 'F2' else (None,)):
                        for action in actions:
                            yield journey, action, device, member, visit, history, None
                for action in CONTEXTS[visit - 1]:
                    yield 'W1-context', action, device, member, visit, None, None
        yield 'R', 'set-change-clear', device, True, None, None, None
        for action in ('set', 'change', 'clear'):
            yield 'R1', action, device, True, None, None, None
    for step in STEPS:
        yield 'reader', step, 'phone', True, 1, None, None
    for device in DEVICES:
        for step in CONTINUE:
            yield 'resume', step, device, True, 1, None, None


def recorded(path):
    rows = defaultdict(deque)
    returns = {}
    feed = False
    for line in path.read_text(errors='replace').splitlines():
        # The independent Home visit reuses the Following interaction. Its four
        # return marks belong to its own anchor ledger, even in the same host log.
        if line.startswith('feed-visit-plan '):
            feed = True
        elif line.startswith(('feed-visit-totals ', 'tests/native/')):
            feed = False
        if not (match := EVENT.search(line)):
            continue
        tag, value = match.groups()
        r = json.loads(value)
        if tag.startswith('search-startup-'):
            key = ('J1', r['path'], r['device'], r['member'], r['visit'], r['input'], r.get('compression', 'plain'))
            if r['locale'] != ('en' if r['input'] in ('enter', 'none') else 'zh-Hant'):
                raise ValueError('Search language differs from the scheduled visit')
            r['ms'] = r.get('hydration' if r['input'] == 'none' else 'submissionMs')
            if r.get('firstInput') is not None and r.get('firstPaint') is not None:
                r['frameMs'] = r['firstPaint'] - r['firstInput']
        elif tag == 'linked-reading-step':
            key = (*[r.get(k) for k in ('journey', 'action', 'device', 'member', 'visit', 'history')], None)
            r['ms'] = r['elapsed']
        elif tag == 'linked-reading-reaction':
            key = ('R1', r['action'], r['device'], True, None, None, None)
            r['ok'] = r['correct'] and r['structuredKey'] and r['statuses'] == [204 if r['action'] == 'clear' else 200]
            r['ms'] = r['acknowledgementMs']
        elif tag == 'linked-reading-return':
            if feed:
                continue
            k = (r['device'], r['visit'])
            if k in returns:
                raise ValueError('Unmatched duplicate position')
            returns[k] = abs(r['deltaPx'])
            continue
        else:
            step = r['step']
            if ' sign-in ' in step and not step.startswith('new desktop sign-in '):
                continue
            if step in STEPS:
                key = ('reader', step, 'phone', True, 1, None, None)
            else:
                device = 'phone' if step.startswith('new phone tab ') else 'desktop'
                step = step.removeprefix('new phone tab ').removeprefix('new desktop sign-in ')
                key = ('resume', step, device, True, 1, None, None)
            # The case-level result separately verifies the navigation contract after alignment.
            r['ok'], r['ms'] = True, r['elapsedMs']
        rows[key].append(r)
    expected = Counter(schedules())
    if any(len(values) > expected[key] for key, values in rows.items()):
        raise ValueError('Unrecognized or duplicated offer. Inspect the matrix before pairing.')
    for key in schedules():
        item = rows[key].popleft() if rows[key] else None
        if key[0:2] == ('F1', 'back-to-voted-thread') and item:
            item['offset'] = returns.get((key[2], key[4]))
        yield key, item


def numbers(rows, key):
    return [v for r in rows if type(v := r.get(key)) in (float, int) and math.isfinite(v)]


def refused(rows):
    """Bound labels to four known endpoints. Keep refusals from failed steps within each observation interval."""
    paths = Counter()
    sample = {
        '/v1/subjects/:id/offers': 'offers',
        '/v1/subjects/:id/ratings/:id/vote': 'rating',
        '/v1/libraryEntries/:id': 'entry',
        '/v1/follows': 'following',
    }
    for r in rows:
        paths['refusals'] += len(r.get('failures', []))
        for request in r.get('paths', []):
            if request.get('status') == 403 and request.get('method') == 'GET':
                paths[sample.get(request.get('route'), 'other')] += 1
    return {k: paths[k] for k in ('refusals', 'offers', 'rating', 'entry', 'following', 'other')}


def report(arms, detail=False, by_visit=False, by_action=False):
    groups = defaultdict(list)
    offered = [list(recorded(path)) for path in arms]
    for pair in zip(*offered, strict=True):
        journey, action, device, member, visit, variant, encoding = pair[0][0]
        if journey == 'J1':
            visit = 'replay' if visit > 2 else 'repeat' if visit == 2 else 'cold'
        key = (journey, action, variant, encoding, visit, device, member)
        if by_action:
            # Preserve the number of prior visits. Group devices, readers and history widths
            # for this presentation only, after matching the original positions above.
            if journey == 'F2':
                variant = None
            key = (journey, action, variant, encoding, visit, None, None)
        elif not detail:
            key = (*key[:5], None, None) if journey == 'J1' or by_visit else (*key[:3], None, None, None, None)
        groups[key].append(tuple(r for _, r in pair))
    for key, pairs in groups.items():
        for idx, arm in enumerate(('control', 'candidate')[:len(arms)]):
            issued = [p[idx] for p in pairs if p[idx]]
            ok = [r for r in issued if r['ok']]
            times = numbers(ok, 'ms')
            diffs = [pair[idx]['ms'] - pair[0]['ms'] for pair in pairs
                     if idx and all(r and r['ok'] and r.get('ms') is not None for r in pair)]
            tap_diffs = [pair[idx]['tapToResultMs'] - pair[0]['tapToResultMs'] for pair in pairs
                         if idx and all(r and r['ok'] and r.get('tapToResultMs') is not None for r in pair)]
            docs = [r.get('document') or {} for r in ok]
            yield dict(zip(('journey', 'action', 'variant', 'encoding', 'visit', 'device', 'member'), key, strict=True),
                       arm=arm, planned=len(pairs), observed=len(issued), missing=len(pairs)-len(issued),
                       failed=len(issued)-len(ok), correct=len(ok), timed=len(times),
                       **distribution('ms', times), pairs=len(diffs), faster=sum(t < 0 for t in diffs),
                       **distribution('difference', diffs),
                       **distribution('failure_ms', numbers([r for r in issued if not r['ok']], 'ms')),
                       **refused(issued), requests_all=sum(numbers(issued, 'requests')),
                       **distribution('hydration', numbers(docs, 'hydration') or numbers(ok, 'hydration')),
                       **distribution('ttfb', numbers(docs, 'ttfb') or numbers(ok, 'ttfb')),
                       **distribution('scripts_bytes', numbers(docs, 'scriptBytes') or numbers(ok, 'encoded')),
                       **distribution('transfer_bytes', numbers(docs, 'transfer') or numbers(ok, 'transfer')),
                       **distribution('longest_task', numbers(docs, 'longestTask')),
                       **distribution('requests', numbers(ok, 'requests')),
                       **distribution('input_frame', numbers(ok, 'frameMs')),
                       **distribution('local', numbers(ok, 'localMs')),
                       **distribution('private', numbers(ok, 'privateMs')),
                       **distribution('tap_submit', numbers(ok, 'tapToSubmissionMs')),
                       **distribution('tap_result', numbers(ok, 'tapToResultMs')),
                       tap_pairs=len(tap_diffs), tap_faster=sum(t < 0 for t in tap_diffs),
                       **distribution('tap_difference', tap_diffs),
                       **distribution('intent_frame', numbers(ok, 'submitIntentToResultFrameMs')),
                       **distribution('back', numbers(ok, 'backMs')),
                       **distribution('offset_px', numbers(ok, 'offset')))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('control', type=Path)
    parser.add_argument('candidate', type=Path, nargs='?')
    view = parser.add_mutually_exclusive_group()
    view.add_argument('--detail', action='store_true')
    view.add_argument('--by-visit', action='store_true')
    view.add_argument('--by-action', action='store_true')
    args = parser.parse_args()
    result = list(report([p for p in (args.control, args.candidate) if p], args.detail, args.by_visit, args.by_action))
    output = csv.DictWriter(sys.stdout, fieldnames=result[0], lineterminator='\n')
    output.writeheader()
    output.writerows(result)
