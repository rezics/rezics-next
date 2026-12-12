"""Reduce one native F1 offer. Only fixed labels and bounded numerical aggregates leave this process."""
import argparse
import csv
import json
import math
import re
from collections import defaultdict
from pathlib import Path

ACTIONS = ('open-home', 'home-settled', 'following', 'next', 'previous', 'thread', 'thread-upvote',
           'back-to-voted-thread', 'same-thread', 'repeat-back')
SPARSE = (*ACTIONS[:3], 'removed-thread', 'unfollow', 'back-after-removal')
DEVICES = ('phone', 'desktop')
PROOF = {'home-settled', 'following', 'next', 'previous', 'back-to-voted-thread', 'repeat-back',
         'back-after-removal', 'first-intent'}
STATE = ('ready', 'loading', 'request', 'auth', 'denied', 'closed', 'cursor', 'deadline', 'unavailable')
PHASES = ['admit', 'continue', 'public', 'follow', 'publish', 'delivery', 'sparse']
NETWORK = dict(offline=False, latency=40, downloadThroughput=1250000, uploadThroughput=250000)
TOTALS = ('planned', 'issued', 'success', 'missing', 'incomplete', 'extra', 'calls')
TAG = re.compile(r'\bfeed-visit-(plan|phase|setup|step|anchor|request|proof|totals)\s+')
PUBLIC, SIGNED, FOLLOWING = (0, 0, 1), (1, 1, 1), (0, 1, 0)


def schedule():
    for device in DEVICES:
        for mode in ('guest', 'member'):
            for visit in (1, 2):
                for action in ACTIONS[:2] if mode == 'guest' else ACTIONS:
                    yield dict(mode=mode, device=device, visit=visit, action=action)
        yield dict(mode='early', device=device, visit=3, action='first-intent')
    for action in SPARSE:
        yield dict(mode='sparse', device='desktop', visit=1, action=action)


PLAN = list(schedule())
EXPECTED = {i for i, p in enumerate(PLAN) if p['action'] in PROOF}
REPEAT = {(p['device'], p['visit']): i for i, p in enumerate(PLAN) if p['action'] == 'repeat-back'}


def num(v, low=0, high=10**10):
    return v if type(v) in (float, int) and low <= v <= high else None


def integer(v, low=0, high=10**7):
    return v if type(v) is int and low <= v <= high else None


def bit(v):
    return int(v) if type(v) is bool else None


def lanes(v):
    if isinstance(v, list) and len(v) == 3 and all(integer(x, -1, 3) is not None for x in v):
        return tuple(v)
    return None


def one(rows):
    return rows[0] if len(rows) == 1 else {}


def parse(path):
    data = defaultdict(list)
    bad = 0
    with path.open(encoding='utf-8', errors='replace') as stream:
        for line in stream:
            tag = TAG.search(line)
            if not tag:
                continue
            try:
                event = json.loads(line[tag.end():])
                if not isinstance(event, dict):
                    raise ValueError
            except ValueError:
                bad += 1
                continue
            data[tag[1]].append(event)
    return data, bad


def clocks(sample, action):
    result = dict.fromkeys(('events', 'event_cap', 'present_at', 'enabled_at', 'disabled_at',
                            'reenabled_at', 'disabled_ms', 'reenabled_click_ms', 'toolbar_at',
                            'click_ready_ms', 'click_frame_ms'))
    events = sample.get('events')
    if not isinstance(events, list) or len(events) > 16:
        return result
    for row in events:
        if (not isinstance(row, list) or len(row) not in (2, 8) or integer(row[0]) is None or
                integer(row[1], 0, 6) is None or len(row) != (8 if row[1] <= 1 else 2) or
                any(integer(x, 0, 1) is None for x in row[2:6] + row[7:]) or
                (len(row) == 8 and integer(row[6], 0, 1000) is None)):
            return result
    result.update(events=len(events), event_cap=bit(sample.get('capped')))
    if (sample.get('capped') is not False or action not in ('following', 'first-intent')
            or any(a[0] > b[0] for a, b in zip(events, events[1:]))):
        return result
    clicks = [i for i, row in enumerate(events) if row[1] == 3]
    if len(clicks) != 1:
        return result
    i, = clicks
    click = events[i][0]
    result['toolbar_at'] = click
    tail = events[i+1:]
    if not any(row[1] >= 2 for row in tail):
        for kind, k in ((0, 'click_ready_ms'), (1, 'click_frame_ms')):
            hits = [row[0] for row in tail if row[1] == kind and row[2:] == [0, 1, 0, 1, 20, 1]]
            if len(hits) == 1:
                result[k] = hits[0] - click
    if len(events) == 16 or any(row[1] >= 2 for row in events[:i]):
        return result
    states = [row for row in events[:i] if row[1] == 0]
    present = [n for n, row in enumerate(states) if row[3]]
    if not present or not all(row[3] and not row[5] for row in states[present[0]:]):
        return result
    states = states[present[0]:]
    result.update(present_at=states[0][0], enabled_at=next((r[0] for r in states if not r[4]), None))
    disabled = [n for n, row in enumerate(states) if row[4]]
    if not disabled:
        result['disabled_ms'] = 0
    elif disabled[-1] + 1 < len(states) and disabled == list(range(disabled[0], disabled[-1]+1)):
        begin, end = states[disabled[0]][0], states[disabled[-1]+1][0]
        result.update(disabled_at=begin, reenabled_at=end, disabled_ms=end-begin, reenabled_click_ms=click-end)
    return result


def request_row(seq, r):
    slot = integer(r.get('slot'), -1, len(PLAN)-1)
    owner = slot if slot in EXPECTED else None
    if slot is not None and slot >= 0 and PLAN[slot]['action'] == 'open-home':
        owner = slot + 1
    stream = next((v for v in ('home', 'following', 'other') if r.get('stream') == v), 'unknown')
    lane = lanes(r.get('lanes')) or (None,) * 3
    return dict(seq=seq, slot=slot, owner=owner, stream=stream,
                **{k: bit(r.get(k)) for k in ('member', 'cursor', 'eligible', 'gap', 'pending', 'privacy', 'next', 'signIn')},
                status=integer(r.get('status'), 100, 599), handler_ms=num(r.get('handler')),
                comparison_ms=num(r.get('comparison')), rows=integer(r.get('rows')),
                continued=lane[0], following=lane[1], discovery=lane[2])


def source(r):
    return r['continued'], r['following'], r['discovery']


def evaluate(slot, requests, sample, proof, ok):
    p = PLAN[slot]
    action = p['action']
    home = action == 'home-settled'
    early = action == 'first-intent'
    member = p['mode'] != 'guest'
    expected = (SIGNED if member else PUBLIC) if home else FOLLOWING
    private = sum(r['member'] == 1 and r['stream'] == 'home' for r in requests)
    result = dict(calls=len(requests), private_home=private, gap=sum(r['gap'] == 1 for r in requests),
                  pending=sum(r['pending'] == 1 for r in requests), unresolved=sum(r['status'] is None for r in requests),
                  refused=sum((r['status'] or 0) >= 400 for r in requests),
                  privacy_bad=sum(r['privacy'] != 1 for r in requests),
                  **{'proof_'+k: bit(proof.get(k)) for k in ('complete', 'order', 'lanes', 'transport', 'guest', 'count')})
    if slot not in EXPECTED:
        return result, None
    target = [r for r in requests if r['stream'] == ('home' if home else 'following') and
              r['member'] == int(member) and r['cursor'] == int(action == 'next')]
    public = [r for r in requests if r['stream'] == 'home' and r['member'] == 0 and r['cursor'] == 0]
    current = one(target)
    count = len(requests) == (2 if home and member else 1)
    if early:
        count = len(requests) in (2, 3) and private in (0, 1) and all(
            r['cursor'] == 0 and (r['stream'] == 'home' or (r['stream'] == 'following' and r['member'] == 1))
            for r in requests)
    wanted = 1 if action == 'back-after-removal' else 20
    transport = all(r['status'] == 200 and r['eligible'] == r['privacy'] == 1 and r['handler_ms'] is not None
                    and r['pending'] is not None and r['member'] is not None and r['gap'] is not None for r in requests)
    agrees = (ok and all(result['proof_'+k] == 1 for k in ('complete', 'order', 'lanes', 'transport', 'guest', 'count'))
              and integer(proof.get('received')) == len(requests) and integer(proof.get('privateHome')) == private
              and count and transport and (not (home or early) or (len(public) == 1 and source(public[0]) == PUBLIC))
              and len(target) == 1 and source(current) == lanes(sample.get('lanes')) == expected
              and integer(sample.get('state')) == 0 and sample.get('busy') is False
              and sample.get('following') is (not home)
              and current['rows'] is not None and current['rows'] == integer(sample.get('count'))
              and current['next'] is not None and current['next'] == bit(sample.get('next'))
              and (home or current['rows'] == wanted)
              and (action != 'next' or sample.get('activeResults') is True))
    return result, agrees


def geometry(entries):
    row = one(entries)
    def pair(key):
        value = row.get(key)
        return value if isinstance(value, dict) else {}
    before, after = pair('before'), pair('after')
    x = num(before.get('top'), -100000, 100000)
    y = num(after.get('top'), -100000, 100000)
    delta = num(row.get('delta'), -100000, 100000)
    good = (before.get('inView') is True and after.get('inView') is True and
            bit(before.get('focus')) is not None and bit(after.get('focus')) is not None and
            (not before['focus'] or after['focus']) and None not in (x, y, delta)
            and abs(y-x-delta) <= 1e-6 and abs(delta) <= 8)
    return dict(anchors=len(entries), before_focus=bit(before.get('focus')), after_focus=bit(after.get('focus')),
                before_visible=bit(before.get('inView')), after_visible=bit(after.get('inView')),
                drift_px=delta, anchor_ok=int(good) if entries else None)


def classify(action, seen, ok, sample, evidence, verified, anchor, missing):
    if seen == 0:
        return 'unissued' if missing else 'no-receipt'
    if seen != 1:
        return 'duplicate'
    if not ok:
        return 'failed'
    if action == 'repeat-back' and not anchor:
        return 'anchor-unproved'
    if verified is False:
        if action == 'home-settled':
            if sample.get('state') in (4, 5) or evidence['refused']:
                return 'home-refused'
            if sample.get('state') == 0 and lanes(sample.get('lanes')) not in (SIGNED, PUBLIC):
                return 'home-partial'
        return 'unproved'
    return 'complete'


def reduce(path):
    data, bad = parse(path)
    groups = {k: defaultdict(list) for k in ('step', 'proof', 'anchor')}
    for k, items in groups.items():
        for event in data[k]:
            if k == 'anchor':
                slot = next((i for (d, v), i in REPEAT.items() if d == event.get('device') and
                             v == integer(event.get('visit'))), None)
            else:
                slot = integer(event.get('slot'), 0, len(PLAN)-1)
            if slot is None or (k == 'proof' and slot not in EXPECTED):
                bad += 1
                continue
            items[slot].append(event)
    requested = defaultdict(list)
    calls = [request_row(n, r) for n, r in enumerate(data['request'])]
    for call in calls:
        requested[call['owner']].append(call)
    totals = one(data['totals'])
    unique = len(groups['step'])
    issued = integer(totals.get('issued'))
    missing = issued == unique and len(PLAN)-unique == integer(totals.get('missing'))
    steps = []
    for slot, p in enumerate(PLAN):
        act = p['action']
        entries = groups['step'].get(slot, [])
        s = one(entries)
        sample = s.get('sample') if isinstance(s.get('sample'), dict) else {}
        elapsed, wall = num(s.get('elapsed')), num(s.get('wall'))
        ok = (s.get('ok') is True and integer(s.get('pageErrors')) == 0 and
              elapsed is not None and wall is not None and wall >= elapsed)
        proofs = groups['proof'].get(slot, [])
        evidence, verified = evaluate(slot, requested[slot], sample, one(proofs), ok)
        anchor = geometry(groups['anchor'].get(slot, []))
        result = classify(act, len(entries), ok, sample, evidence, verified, anchor['anchor_ok'], missing)
        lane = lanes(sample.get('lanes')) or (None,)*3
        state = integer(sample.get('state'), 0, len(STATE)-1)
        reads = sample.get('reads')
        reads = reads if isinstance(reads, list) and len(reads) <= 10 else []
        spans = [r[2]-r[0] for r in reads if isinstance(r, list) and len(r) == 4 and
                 all(integer(v) is not None for v in r[:3]) and r[2] >= r[0]]
        steps.append(dict(slot=slot, **p, seen=len(entries), ok=bit(s.get('ok')), result=result,
                          account_ready=1 if ok and act in ('open-home', 'first-intent') else None,
                          page_errors=integer(s.get('pageErrors')), elapsed_ms=elapsed, wall_ms=wall,
                          evidence_ms=wall-elapsed if ok else None, proofs=len(proofs), **evidence,
                          state=STATE[state] if state is not None else 'absent', busy=bit(sample.get('busy')),
                          continued=lane[0], following=lane[1], discovery=lane[2], count=integer(sample.get('count')),
                          selected=bit(sample.get('following')), next=bit(sample.get('next')),
                          result_focus=bit(sample.get('activeResults')), **anchor, **clocks(sample, act),
                          at=num(sample.get('at')), ttfb=num(sample.get('ttfb')), hydrated=num(sample.get('hydrated')),
                          tasks=integer(sample.get('tasks')), longest=num(sample.get('longest')),
                          script_bytes=integer(sample.get('scripts'), 0, 10**9), fetch_tail_n=len(spans) if sample else None,
                          longest_tail_fetch_ms=max(spans, default=None)))
    plan = one(data['plan'])
    valid_plan = plan.get('plan') == PLAN and plan.get('network') == NETWORK
    phases = [r.get('stage') for r in data['phase']]
    setup = {}
    for initial, label in ((True, 'initial'), (False, 'sparse')):
        rows = [r for r in data['setup'] if r.get('initial') is initial]
        event = one(rows)
        observed = event.get('observed') if isinstance(event.get('observed'), dict) else {}
        for k in ('first', 'second', 'notReady', 'short', 'nonThread', 'wrongOrder', 'noNext', 'firstValid', 'secondValid'):
            setup[label+'_'+k] = integer(observed.get(k))
        setup.update({label+'_setups': len(rows), label+'_ready': bit(event.get('ready')),
                      label+'_calls': integer(event.get('calls')), label+'_ms': num(event.get('elapsed'))})
    extras = sum(r['owner'] not in groups['step'] for r in calls)
    seen = sum(r['seen'] == 1 for r in steps)
    passed = sum(r['result'] == 'complete' for r in steps)
    declared = {k: integer(totals.get(k)) for k in TOTALS}
    accounted = dict(planned=len(PLAN), issued=seen, missing=len(PLAN)-seen, calls=len(calls),
                     success=sum(r['ok'] == 1 for r in steps), incomplete=len(PLAN)-passed, extra=extras)
    duplicate = sum(sum(max(0, len(x)-1) for x in g.values()) for g in groups.values())
    terminal = (valid_plan and phases == PHASES and len(data['setup']) == 2 and len(data['totals']) == 1 and
                not bad and not duplicate and len(groups['proof']) == len(EXPECTED) and
                len(groups['anchor']) == len(REPEAT) and declared == accounted)
    complete = (terminal and passed == len(PLAN) and not extras and setup['initial_ready'] == setup['sparse_ready'] == 1
                and all(setup[label+suffix] is not None for label in ('initial', 'sparse') for suffix in ('_ms', '_calls')))
    offer = dict(plan_records=len(data['plan']), plan_and_settings=int(valid_plan), phases_ok=int(phases == PHASES),
                 latency_ms=40 if valid_plan else None, download_Bps=1250000 if valid_plan else None,
                 upload_Bps=250000 if valid_plan else None, **setup, totals_records=len(data['totals']),
                 bad_records=bad, duplicate_records=duplicate, proof_records=len(data['proof']),
                 anchor_records=len(data['anchor']), unique_steps=unique, complete_steps=passed,
                 observed_requests=len(calls), extra_requests=extras, gaps=sum(x['gap'] == 1 for x in calls),
                 sampled_pending=sum(x['pending'] == 1 for x in calls), still_open=sum(x['status'] is None for x in calls),
                 refusals=sum((x['status'] or 0) >= 400 for x in calls), headers_unproved=sum(x['privacy'] != 1 for x in calls),
                 **{'fixture_'+k: declared[k] for k in TOTALS},
                 reconciled=int(terminal), evidence_complete=int(complete))
    return steps, calls, offer


def by(items, keys):
    groups = defaultdict(list)
    for row in items:
        groups[tuple(row[k] for k in keys)].append(row)
    for values, rows in groups.items():
        yield dict(zip(keys, values)), rows


def stats(rows, key):
    durations = sorted(r[key] for r in rows if r[key] is not None)
    return {key+'_n': len(durations), key+'_sum': sum(durations) if durations else None,
            **{key+'_p'+str(q): durations[math.ceil(q*len(durations)/100)-1] if durations else None for q in (50, 95, 99)}}


def visit_rows(steps):
    for visit, group in by(steps, ('mode', 'device', 'visit')):
        index = {r['action']: r for r in group}
        def span(actions):
            if all(k in index and index[k]['result'] == 'complete' for k in actions):
                return sum(index[k]['elapsed_ms'] for k in actions)
            return None
        phone = visit['device'] == 'phone'
        yield dict(**visit, width=390 if phone else 1280, height=844 if phone else 850, touch=int(phone),
                   cache='cold' if visit['visit'] == 1 else 'repeat', signed=int(visit['mode'] != 'guest'),
                   planned=len(group), seen=sum(r['seen'] == 1 for r in group),
                   complete=sum(r['result'] == 'complete' for r in group), calls=sum(r['calls'] for r in group),
                   elapsed_ms=span(index), through_home_ms=span(ACTIONS[:2]), through_following_ms=span(ACTIONS[:3]),
                   pair_ms=span(ACTIONS[3:5]), first_back_ms=span(['back-to-voted-thread']),
                   repeat_back_ms=span(['repeat-back']), withdrawn_back_ms=span(['back-after-removal']),
                   early_ms=span(['first-intent']))


def action_rows(steps):
    for keys, group in by(steps, ('mode', 'action')):
        yield dict(**keys, planned=len(group), complete=sum(r['result'] == 'complete' for r in group),
                   unissued=sum(r['result'] == 'unissued' for r in group), **stats(group, 'elapsed_ms'),
                   **stats(group, 'wall_ms'), **stats(group, 'click_frame_ms'), **stats(group, 'disabled_ms'))


def call_costs(calls):
    for keys, rows in by(calls, ('stream', 'member')):
        yield dict(**keys, recorded=len(rows), outside=sum(r['owner'] is None for r in rows),
                   denied=sum((r['status'] or 0) >= 400 for r in rows),
                   pending=sum(r['pending'] == 1 for r in rows), open=sum(r['status'] is None for r in rows),
                   privacy_confirmed=sum(r['privacy'] == 1 for r in rows),
                   **stats(rows, 'handler_ms'), **stats(rows, 'comparison_ms'))


def write(folder, name, rows, columns=None):
    with (folder / ('feed_'+name+'.csv')).open('w', newline='', encoding='utf-8') as output:
        writer = csv.DictWriter(output, fieldnames=columns or list(rows[0]), lineterminator='\n')
        writer.writeheader()
        for row in rows:
            writer.writerow({k: round(x, 3) if type(x) is float else x for k, x in row.items()})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('log', type=Path)
    parser.add_argument('out', type=Path)
    args = parser.parse_args()
    steps, calls, offer = reduce(args.log)
    args.out.mkdir(parents=True, exist_ok=True)
    write(args.out, 'offer', [offer])
    write(args.out, 'steps', steps)
    write(args.out, 'requests', calls, list(request_row(0, {})))
    write(args.out, 'costs', list(call_costs(calls)), list(next(call_costs([request_row(0, {})]))))
    write(args.out, 'actions', list(action_rows(steps)))
    write(args.out, 'visits', list(visit_rows(steps)))
    print('F1 planned=56 recorded={unique_steps} proved={complete_steps} requests={observed_requests} '
          'terminal={totals_records} evidence_complete={evidence_complete}'.format(**offer))


if __name__ == '__main__':
    main()

