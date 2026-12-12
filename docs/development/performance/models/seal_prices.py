"""Reduce the B/Br cut observations separately from issued outcomes. Export aggregates only."""
import argparse
import csv
from collections import Counter, defaultdict
from hashlib import sha256
from math import ceil, isfinite
from pathlib import Path
import json

ARMS = ('writerA', 'writerB', 'writerBr', 'writerAr')
BASE = '32c29d0557f3ac75f17fdf0da5ec75ece42cec57'
PARENT = '6cf2434b6f5d9eaf109f05aedc925744fdb02029b760696b8731030fe885b96e'
ISSUED = {'subject': 900, 'search': 180, 'create': 120}
INSTRUMENTS = {'overlay.py': 'ea3267657f0d4e67361641dfb8019595e0c80ef3f9fd7981f3c1b1bf72c1d58b', 'seal.ts': 'a023c734a2feccd8d5b8a60da1f394bcbeb74da991c82ecfdb62328d8252794c'}


def require(ok, why):
    if not ok:
        raise ValueError(why)


def read(root, name):
    return json.loads((root / (name + '.json')).read_bytes())


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def stats(items):
    seq = sorted(items)
    if not seq:
        return {'n': 0}
    require(all(isfinite(x) for x in seq), 'nonfinite value')
    return {'n': len(seq), 'mean': round(sum(seq) / len(seq), 3),
            **{k: round(seq[max(0, ceil(q * len(seq)) - 1)], 3)
               for k, q in [('min', 0), ('p50', .5), ('p95', .95), ('max', 1)]}}


def issuer(folder, r, summary):
    t = r['windowStartMs']
    out = {k: r[k] for k in ('planned', 'dispatched', 'maskedSlots', 'droppedByK6', 'missedArrivals',
                               'failedArrivals', 'unfinished', 'successful', 'successfulAfterWindow')}
    require(r['offeredRps'] == 60 and r['durationSeconds'] == 20 and r['preAllocatedVUs'] == 400
            and r['planned'] == 1200 and r['mixPer20Arrivals'] == dict(subject=15, search=3, create=2)
            and r['successfulP95BudgetMs'] == 100 and summary['reportWindow'] == t, 'wrong offer')
    # Read the existing issuer ledger without retaining response IDs or text.
    slots, paths, grades, successes = set(), Counter(), defaultdict(Counter), Counter()
    marker = 'Mixed Scheduled Outcome '
    with (folder / 'k6.stderr').open() as lines:
        for line in lines:
            if marker not in line:
                continue
            event = json.loads(json.loads(line)['msg'].split(marker, 1)[1])
            slot, kind, steps = event['ordinal'], event['name'], event['steps']
            require(event['windowStartMs'] == t and kind in ISSUED and 0 <= slot < 1200 and slot not in slots,
                    'foreign or duplicate issuer row')
            slots.add(slot)
            paths[kind] += 1
            successes[kind] += int(event['correct'])
            expected = ['first', 'second', 'detail'] if kind == 'search' else [kind]
            require(steps and [s['step'] for s in steps] == expected[:len(steps)] and
                    all(s['correct'] for s in steps[:-1]) and
                    event['correct'] == (len(steps) == len(expected) and steps[-1]['correct']), 'bad issuer path')
            if kind == 'search':
                for step in steps:
                    grades[step['step']][str(int(step['status'])) + (' ok' if step['correct'] else ' failed')] += 1
    out['unresolvedSlots'] = 1200 - len(slots)
    out['issuerMismatch'] = 0
    out['firstWithin200'] = r['bookJourney']['firstPageHttpArrivalBudget']['withinBudget']
    for kind, count in ISSUED.items():
        op = r['operations'][kind]
        require(paths[kind] <= count, 'too many issuer attempts')
        out['issuerMismatch'] += int(paths[kind] != op['successful'] + op['failed']
                                      or successes[kind] != op['successful'])
        out[kind] = dict(planned=count, observed=paths[kind], successful=op['successful'],
                         afterWindow=op['successfulAfterWindow'], failed=op['failed'],
                         within=op['arrivalBudget']['withinBudget'], budget=op['arrivalBudget']['budgetMs'],
                         p50=op['latencyMs'].get('med'), p95=op['latencyMs'].get('p(95)'),
                         p99=op['latencyMs'].get('p(99)'), ok_p50=op['successfulLatencyMs'].get('med'),
                         ok_p95=op['successfulLatencyMs'].get('p(95)'), ok_p99=op['successfulLatencyMs'].get('p(99)'))
    for key in ('first', 'second', 'detail'):
        val = r['bookJourney']['searchSteps'][key]['valid']
        out['issuerMismatch'] += int(sum(v for k,v in grades[key].items() if k.endswith(' ok')) != val['passes']
                                    or sum(grades[key].values()) != val['passes'] + val['fails'])
        out[key] = dict(http=grades[key], valid=val['passes'], failed=val['fails'],
                        unobservedFrom180=180 - sum(grades[key].values()))
    out['durable'] = summary['durable']
    out['timelyDurable'] = summary['timely']
    out['replayExact'] = summary['replay']['exact']
    out['exit'] = summary['status']
    out['serverExit'] = summary['serverExit']
    out['publicationProbeHttp'] = r['indexVisibility']['searches']
    out['families'] = {}
    for family in ('discovery', 'subjects'):
        def select(rows):
            members = [row for row in rows if '_' + family + '_g' in row['consumer']]
            require(len(members) == 1, 'ambiguous owner family')
            return members[0]
        drain, after = select(summary['atDrain']), select(summary['checkpoints'])
        queue = select(summary['ownerQueueAtDrain'])
        out['families'][family] = dict(drainMissing=drain['missing'], afterMissing=after['missing'],
                                      pending=queue['pendingPositions'], oldestMs=queue['oldestPendingMs'])
    return out


def publisher(folder, start):
    ledger = read(folder, 'birth-intervals')
    counts, costs, spans, sends = Counter(), defaultdict(list), [], set()
    for row in ledger['rows']:
        in_window = start <= row['ready'] < start + 20000
        counts['ready' if in_window else 'other'] += 1
        begin = row.get('batchStart' if 'fresh' in row else 'intentStart')
        sent = row.get('refresh', {}).get('sent')
        stop = row.get('ownSQL', row.get('groupSQL'))
        selected = (begin, row.get('retained'), row.get('enqueued'), sent, row.get('readEnd'), stop, row.get('settled'))
        if None in selected or list(selected) != sorted(selected):
            counts['incompleteReady' if in_window else 'incompleteOther'] += 1
            continue
        lo, a, q, b, e, f, hi = selected
        spans.append((lo, a, f, hi))
        if in_window:
            sends.add(sent)
            if row['size'] != 1 or 'fresh' in row:
                counts['otherShape'] += 1
                continue
            costs['inner'].append(f-a)
            costs['queue'].append(b-q)
            costs['queueFree'].append(f-a-(b-q))
            costs['throughReadback'].append(e-a-(b-q))
    return dict(counts=counts, dropped=ledger['dropped'], distinctSendMs=len(sends),
                ms={k:stats(v) for k,v in costs.items()}), spans


def markers(r, name):
    return [m[1:] for m in r.get('seal', {}).get('marks', ()) if m[0] == name]


def one(r, name):
    matches = markers(r, name)
    return matches[0] if len(matches) == 1 else None


def windows(r):
    for role, a, b, state in r.get('rankWindows', ()):
        yield role, a + r['start'], b + r['start'], state


def grant(r):
    gs = [(a, b) for role, a, b, state in windows(r) if role == 'claim' and state == 'granted']
    return gs[0] if len(gs) == 1 else None


def first_cut(r):
    # Avoid associating a failed attempt's proof with a later successful response.
    commits = [m for m in markers(r, 'first-commit') if m[1]]
    if len(commits) != 1:
        return
    end, _, kind = commits[0]
    eligible = [m for m in markers(r, 'first-rr') if m[0] <= end]
    if not eligible or eligible[-1][1] != kind:
        return
    lo = eligible[-1][0]
    proofs = [m for m in markers(r, 'first-proof') if lo <= m[0] <= end]
    if len(proofs) == 1 and proofs[0][1:] == [7, kind]:
        return lo, proofs[0][0], end, kind


def seal_price(rows, start, spans):
    counts, samples, joint = Counter(), defaultdict(list), Counter()
    # Keep late work. A pre-offer request may have its own outstanding credit.
    chosen = {}
    for i, row in enumerate(rows):
        if row.get('surface') != 'discovery' or row['at'] < start:
            continue
        entry = one(row, 'entry')
        if not entry or entry[1] != 1:
            counts['width10' if entry and entry[1] == 10 else 'unclassified'] += 1
            continue
        require(row.get('seq') == i and row['seal']['page'] in (1, 2), 'broken ledger address')
        chosen[i] = row
        category = 'first' if row['seal']['page'] == 1 else 'second'
        counts[category] += 1
        counts[f"{category}.http{int(row['status'])}"] += 1
        samples[category+'.wall'].append(row['elapsed'])
        samples[category+'.deadlineAtEntry'].append(entry[2] - (entry[0] - row['start']))
        for phase, a, b, state in windows(row):
            counts[category+'.'+phase+'.'+state] += 1
            samples[category+'.sql.'+phase].append(b-a)
        for name in ('global', 'scoped'):
            for _, n, live in markers(row, name):
                counts[f'{category}.{name}.examined{n}.live{live}'] += 1
        for name in ('join', 'dispatch', 'leader', 'issue', 'expired', 'shared', 'borrow', 'retained', 'stock-shared'):
            counts[category+'.'+name] += len(markers(row, name))
        for name in ('first-proof', 'stock-row', 'stock-cut', 'stock-proof', 'confirmed'):
            for mark in markers(row, name):
                counts[f'{category}.{name}.{mark[1]}'] += 1

    def measure(name, left, right):
        if left and right:
            samples[name].append(right[0] - left[0])

    def duration(name, left, right):
        require(left[1] <= right[0] <= right[1], 'reversed sample boundary')
        samples[name+'.lower'].append(right[0]-left[1])
        samples[name+'.upper'].append(right[1]-left[0])

    firsts = {i:row for i,row in chosen.items() if row['seal']['page'] == 1}
    bounds, admission, issuer, shapes = {}, {}, {}, Counter()
    for i, row in firsts.items():
        g, final = grant(row), first_cut(row)
        if g:
            counts['singleGrant'] += 1
            measure('grantToPit', [g[1]], one(row, 'pit-open'))
            if final:
                counts['committedFirst'] += 1
                duration('firstGrantToFinal', g, final)
                measure('firstProofToCommit', [final[1]], [final[2]])
                bounds[i] = (g, final)
            attempts = markers(row, 'first-rr')
            replies = markers(row, 'first-proof')
            if attempts and replies and g[1] <= attempts[0][0] <= replies[0][0]:
                # A rejected first sampled proof still has a measurable wait.
                duration('firstAttempt.'+str(replies[0][1]), g, (attempts[0][0], replies[0][0]))
        for a, b in [('pit-open','pit-reply'), ('pit-reply','freeze'), ('freeze','selected'),
                     ('selected','roster'), ('roster','adopt-commit'), ('adopt-commit','engine'),
                     ('engine','engine-reply'), ('engine-reply','first-rr'),
                     ('first-owner','first-owner-end'), ('first-owner-end','first-commit')]:
            measure(a+'To'+b, one(row,a), one(row,b))
        # A shared reply is a real visit but has no second physical grant.
        shared = one(row, 'shared')
        issue = one(row, 'issue')
        if issue and issue[1] == 0 and row['status'] == 200:
            if g and not shared:
                issuer[i] = i
            elif shared and not g and shared[1] in firsts:
                issuer[i] = shared[1]

    by_group = Counter()
    for row in firsts.values():
        join = one(row, 'join')
        if join:
            by_group[join[1]] += 1
            counts['joinedBeforeDispatch' if join[2] else 'joinedAfterDispatch'] += 1
    for i, n in by_group.items():
        founder = firsts.get(i, {})
        closed, leader, dispatch = one(founder, 'closed'), one(founder, 'leader'), one(founder, 'dispatch')
        if not closed or closed[1] != n or not 1 <= n <= 8:
            counts['incompleteGroup'] += 1
            continue
        counts[f'closed.{n}'] += 1
        measure('founderJoinToClose', one(founder,'join'), closed)
        measure('dispatchToClose', dispatch, closed)
        if not leader or leader[1] not in firsts:
            counts['noLeader'] += 1
            continue
        lead = firsts[leader[1]]
        g, roster, adopted = grant(lead), one(lead,'roster'), one(lead,'adopt-commit')
        measure('closedToFreeze', closed, one(lead,'freeze'))
        if roster:
            counts['roster.'+str(roster[1])] += 1
            if adopted:
                counts['adopted.'+str(roster[1])] += 1
        if g and roster and adopted and closed[0] <= roster[0] <= adopted[0] and one(lead, 'freeze'):
            # Signed bounds. A full queue can close before a grant is sampled.
            samples['overlap.lower'].append(closed[0]-g[1])
            samples['overlap.upper'].append(closed[0]-g[0])
            admission[leader[1]] = closed[0], roster[1]
            # Count a committed physical opening once even if no continuation returns.
            if leader[1] in bounds:
                final = bounds[leader[1]][1]
                shapes[(n, roster[1], round(closed[0]-g[1], 3), round(closed[0]-g[0], 3),
                        round(final[0]-g[1], 3), round(final[1]-g[0], 3))] += 1

    # Link only real, live, unique credit claims. No nearest-time pairing.
    used, pairs = set(), Counter()
    for i, row in chosen.items():
        if i in firsts:
            continue
        credit = one(row, 'credit')
        g = final = lead = None
        if credit and credit[1] in issuer and credit[1] not in used:
            used.add(credit[1])
            counts['linked'] += 1
            lead = issuer[credit[1]]
            if lead in bounds:
                g, final = bounds[lead]
        else:
            counts['secondUnlinked'] += 1
        start2, opened, state, rr, proof, commit = (
            one(row,k) for k in ('stock-open','stock-row','stock-cut','stock-rr','stock-proof','stock-commit'))
        measure('stockOpenToRow', start2, opened)
        measure('stockRowToCut', opened, state)
        measure('stockCutToRR', state, rr)
        measure('stockRRToProof', rr, proof)
        measure('stockProofToCommit', proof, commit)
        if not (start2 and opened and state and rr and proof and
                start2[0] <= opened[0] <= state[0] <= rr[0] <= proof[0] and proof[1] != 0):
            counts['secondNoUniqueProofPair'] += 1
            continue
        counts['secondProofPair'] += 1
        closing = rr[0], proof[0]
        duration('secondOpenToFinal', (start2[0], opened[0]), closing)
        if state[1] == 0:
            current = (start2[0], opened[0])
        else:
            successful = [(a,b) for key,a,b,s in windows(row) if key in ('global','scoped')
                          and opened[0] <= a <= b <= state[0] and s in ('history','quiet')]
            current = successful[0] if state[1] in (1,2) and len(successful) == 1 else None
        if current:
            duration('secondLastCurrentToFinal', current, closing)
        if not g or final[2] > start2[0]:
            counts['unresolvedFirstForSecondProof'] += 1
            continue
        success = row['status'] == 200 and commit and proof[1] == 1
        kind = ('direct' if success and state[1] == 0 and final[3] and
                len(markers(firsts[lead], 'first-rr')) == 1 and
                not any(z[0] in ('global','scoped') or z[3] == 'history' for z in windows(firsts[lead]))
                else 'resolved' if success else 'failed')
        counts['pair.'+kind] += 1
        duration(kind+'.pair', g, closing)
        if current:
            duration(kind+'.between', final, current)
        measure(kind+'.commitToNextEntry', [final[2]], one(row, 'entry'))
        if lead not in admission:
            counts['noRosterForPair'] += 1
            continue
        close, seats = admission[lead]
        require(close <= final[0], 'late roster')
        duration(kind+'.afterSeal', (close,close), closing)
        # Clock conversion for an optional overlap tally only. Core prices use performance.now().
        offset = firsts[lead]['at'] - firsts[lead]['start']
        inner = any(a+2 < offset+closing[0] and b-2 > offset+g[1] and a+2 < b-2 for _,a,b,_ in spans)
        outer = any(a-2 < offset+closing[1] and b+2 > offset+g[0] for a,_,_,b in spans)
        overlap = 'inner' if inner else 'possible' if outer else 'no-observed'
        # One cell per observed continuation. Multiple siblings can share a physical opening.
        def band(ms, edges):
            return next((str(x) for x in edges if ms <= x), 'above')
        price = band(closing[1]-g[0], [7.943,16,24.356,40,100])
        gain = band(close-g[1], [0,4,8,16,20,40])
        joint[f'{kind} seats={seats} P_upper_bin={price} J_lower_bin={gain} {overlap}'] += 1
        pairs[(kind, seats, round(close-g[1],3), round(close-g[0],3), round(closing[0]-g[1],3),
               round(closing[1]-g[0],3), round(closing[0]-close,3), round(closing[1]-close,3))] += 1
    return dict(counts=counts, ms={k:stats(v) for k,v in samples.items()}, joint=joint,
                openings=[[n,*key] for key,n in sorted(shapes.items())],
                pairs=[[n,*key] for key,n in sorted(pairs.items())])


def reduce_arm(folder, setup, controls):
    name = folder.name
    enabled = name in ('writerB', 'writerBr')
    decision, summary, report = (read(folder,n) for n in ('command-predicates','summary','report'))
    require(decision == dict(armName=name, closure='1', history='native', projection='ordinary',
                             bodies=setup['bodies']['ordinary'], seal=str(int(enabled))), 'wrong arm selection')
    require(summary['armName'] == name and summary['listenerCount'] == 1 and
            summary['caps'] == dict(connections=40,health=4,permits=32,bearer=4,queue=32,returning=2),
            'wrong listener')
    require(all(summary['config'][k] == 'on' for k in ('fsync', 'synchronous_commit', 'full_page_writes')),
            'changed durability')
    fixture = read(folder, 'frozen-book-case')
    require(len(fixture['cases']) == 1 and len(fixture['cases'][0]['first']) == 1, 'changed probe width')
    controls.add((summary['actorSha256'], summary['seedSha256'], report['actorAndSubjectSha256'],
                  report['bookJourney']['fixtureSha256']))
    issue = issuer(folder,report,summary)
    t = report['windowStartMs']
    publisher_cost, spans = publisher(folder,t)
    trace = read(folder,'request-work')
    meta = trace['sealProbe']
    require(meta['version'] == 1 and meta['enabled'] is enabled, 'probe did not select correct arm')
    full = trace['requests']
    require(meta['visits'] == sum('seal' in x for x in full)
            and meta['marks'] == sum(len(x.get('seal',{}).get('marks',())) for x in full),
            'truncated timing ledger')
    active = [row for row in full if t <= row['at'] < t+20000]
    cpu = [z for z in trace['cpus'] if t <= z['at'] < t+20000]
    flags = []
    if (meta['lost'] or meta['overflow'] or any(row.get('rankOverflow') for row in full)
            or publisher_cost['dropped'] or len(full) >= 53000):
        flags.append('truncated or unbound marks')
    if not issue['replayExact'] or issue['serverExit'] != 0 or issue['exit'] not in (0,99):
        flags.append('replay or process exit')
    if any(issue[k] for k in ('unresolvedSlots','issuerMismatch','unfinished','maskedSlots','droppedByK6','missedArrivals')):
        flags.append('incomplete offer')
    if len(cpu) < 2 or cpu[0]['at']-t > 500 or t+20000-cpu[-1]['at'] > 500:
        flags.append('partial CPU sampling')
    if publisher_cost['counts']['incompleteReady']:
        flags.append('incomplete publisher span')
    offsets = [row['at'] - row['start'] for row in full]
    require(offsets, 'no request observations')
    common = {'http': len(active), 'wallOffsetRangeMs': round(max(offsets)-min(offsets),3),
              'sql': sum(n for row in active for n,_ in row['sql'].values()),
              'cpuMs': (sum(cpu[-1]['cpu'].values()) - sum(cpu[0]['cpu'].values()))/1000 if len(cpu)>1 else None,
              'cpuSpanMs': cpu[-1]['at']-cpu[0]['at'] if len(cpu)>1 else 0,
              'queryMs': sum(x['queryMs'] for x in active), 'leaseMs': sum(x['leaseMs'] for x in active),
              'normalMs': sum(p[4] for x in active for p in x['permits'] if p[0]=='normal' and p[4]),
              'openPermits': sum(not p[4] for x in active for p in x['permits']),
              'discoveryMs': stats(x['elapsed'] for x in active if x['surface']=='discovery'),
              'rank': Counter(k+'.'+s for x in active for k,_,_,s in windows(x))}
    cuts = seal_price(full,t,spans) if enabled else None
    if enabled:
        for key in ('first','second'):
            if cuts['counts'][key] != issue[key]['valid'] + issue[key]['failed']:
                flags.append(key+' issuer/entry mismatch')
        if cuts['counts']['incompleteGroup'] or not cuts['counts']['secondProofPair']:
            flags.append('roster or second proof missing')
        if not cuts['openings'] or not cuts['pairs']:
            flags.append('no joint seal price')
    else:
        require(not any('seal' in x for x in full), 'control recorded extra marks')
    return dict(issuer=issue, common=common, publisher=publisher_cost, probe=meta, cuts=cuts, flags=flags)


def run(root):
    setup = read(root, 'command-setup')
    require(setup['base'] == BASE and setup['parentManifest'] == PARENT and tuple(setup['arms']) == ARMS,
            'wrong archive')
    require(setup['sealObservation'] == INSTRUMENTS, 'instrument drift')
    for k,n in [('overlay','overlay.diff'),('manifest','inputs.json'),('fixture','fixture.ts'),('probe','probe.ts')]:
        require(setup[k] == digest(root/n), 'archive digest mismatch')
    result, controls = {}, set()
    for name in ARMS:
        result[name] = reduce_arm(root/'artifacts'/name,setup,controls)
    require(len(controls)==1, 'different actor, seed or journey population')
    pairs = {}
    for control,observed in [('writerA','writerB'),('writerAr','writerBr')]:
        a,b = result[control],result[observed]
        delta = {k:round(b['common'][k]-a['common'][k],3) for k in ('sql','cpuMs','queryMs','leaseMs','normalMs')
                 if a['common'][k] is not None and b['common'][k] is not None}
        for k in ('first','second','detail'):
            delta[k+'Valid'] = b['issuer'][k]['valid'] - a['issuer'][k]['valid']
        delta['timelyDurable'] = b['issuer']['timelyDurable'] - a['issuer']['timelyDurable']
        pairs[observed+'Minus'+control] = delta
    return dict(arms=result, contrasts=pairs, incomplete=any(v['flags'] for v in result.values()))


def tables(data):
    require(not data['incomplete'], 'Preserve failures before reducing an incomplete offer')
    routes, controls, spans = [], [], []
    for name, arm in data['arms'].items():
        issue, common = arm['issuer'], arm['common']
        for kind, lane in zip(ISSUED, ('detail', 'search', 'create'), strict=True):
            v = issue[kind]
            require(v['planned'] == v['observed'] == v['successful']+v['failed'], 'Unaccounted originals')
            routes.append(dict(arm=name, route=lane, offered=v['planned'], on_time=v['successful']-v['afterWindow'],
                               late=v['afterWindow'], failed=v['failed'], budget_ms=v['budget'], within=v['within'],
                               **{k:round(v[k], 3) for k in ('p50','p95','p99','ok_p50','ok_p95','ok_p99')}))
        controls.append(dict(arm=name, observed=int(arm['cuts'] is not None), first=issue['first']['valid'],
                             second=issue['second']['valid'], linked=issue['detail']['valid'],
                             first_within_200=issue['firstWithin200'], durable=issue['durable'],
                             timely_durable=issue['timelyDurable'], replay=issue['replayExact'],
                             threshold_exit=issue['exit'], listener_exit=issue['serverExit'],
                             sql=common['sql'], sampled_cpu_ms=common['cpuMs'], span_ms=common['cpuSpanMs'],
                             query_ms=round(common['queryMs'],3), lease_ms=round(common['leaseMs'],3),
                             normal_ms=round(common['normalMs'],3), open_permits=common['openPermits'],
                             **{k+'_'+p:r[p] for k,r in issue['families'].items()
                                for p in ('drainMissing','afterMissing','pending','oldestMs')}))
        cuts = arm['cuts']
        if cuts is None:
            continue
        attributed = sum(r[0] for r in cuts['pairs'])
        missing = cuts['counts'].get('noRosterForPair',0)
        require(attributed + missing == cuts['counts']['secondProofPair'], 'Unresolved roster count')
        for kind in ('direct','resolved','failed'):
            rows = [r for r in cuts['pairs'] if r[1] == kind]
            def expand(i):
                return [r[i] for r in rows for _ in range(r[0])]
            require(rows and all(r[3] <= r[4] and r[5] <= r[6] and r[7] <= r[8] for r in rows), 'Invalid windows')
            spans.append(dict(arm=name, kind=kind, proofs=cuts['counts']['pair.'+kind],
                              attributed=sum(r[0] for r in rows), multi=sum(r[0] for r in rows if r[2] > 1),
                              possible_4=sum(r[0] for r in rows if r[4] >= 4),
                              covered_4=sum(r[0] for r in rows if r[3] >= 4),
                              possible_24=sum(r[0] for r in rows if r[5] <= 24.356),
                              possible_24_after_seal=sum(r[0] for r in rows if r[7] <= 24.356),
                              **{s+'_'+q:v for i,s in enumerate(('join_low','join_high','pair_low','pair_high',
                                                                  'after_low','after_high'),3)
                                 for q,v in stats(expand(i)).items() if q in ('min','p50','p95','max')}))
    return dict(routes=routes, controls=controls, spans=spans)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    for key, rows in tables(run(args.archive)).items():
        with (args.out / f'seal_{key}.csv').open('w') as dest:
            writer = csv.DictWriter(dest, fieldnames=rows[0], lineterminator='\n')
            writer.writeheader()
            writer.writerows(rows)
