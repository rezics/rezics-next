"""Price the six fixed M1 point offers independently of application source or a running service."""
import argparse
import csv
import json
import math
from collections import Counter, defaultdict
from pathlib import Path

ARMS = (('list', 'forward'), ('point', 'forward'), ('joined', 'forward'),
        ('joined', 'reverse'), ('point', 'reverse'), ('list', 'reverse'))
LANES = ('forum', 'wiki', 'reading', 'vote')
EXTRA = ('concentrated votes', 'unrelated votes')
LEAD = LANES + EXTRA + ('shared', 'independent')
RELEASE = ('shared release', 'independent release')
ACTIONS = dict(forum=('following', 'posts'), wiki=('entry', 'links'), reading=('chapter', 'resume'),
               vote=('vote', 'vote'))
WRITERS = ('publish', 'reply', 'correction')
CALLS = dict(publish=3, reply=2, correction=5, vote=2, chapter=2)
ACTORS = ('member', 'outsider', 'guest')
CHOICES = ('upvote', 'downvote', 'clear')
FAILURES = ('private readback', 'private disagreement', 'public readback',
            'private choice in public response', 'public disagreement')
COST = ('ms', 'user_us', 'system_us', 'sql')
STAGES = ('initial', 'visits', 'drain', 'counters', 'convergence', 'done')
BOUND = ('eligible', 'joined', 'sql', 'buyer', 'buyerBound', 'bodies', 'slot', 'slotBound',
         'aggregate', 'aggregateBound')
FLOW = ('start', 'prepared', 'pre', 'shared-subject', 'drained', 'shared-vote-convergence',
        'post', 'withdrawal', 'result', 'closed')
TABLES = defaultdict(list)


def phases(order):
    return LEAD + (RELEASE if order == 'forward' else RELEASE[::-1])


def lanes(phase):
    return [phase] if phase in LANES else ['forum', 'vote'] if phase in EXTRA else list(LANES)


def target(phase):
    return 'foreign' if phase in ('unrelated votes', 'independent', 'independent release') else 'opening'


def plan(phase):
    rows = [(ACTIONS[lane][i % 2], 250 * i) for i in range(12) for lane in lanes(phase)]
    if phase in RELEASE:
        rows.extend((name, 750) for name in WRITERS)
    return sorted(rows, key=lambda x: x[1])


def ordinal_choice(i):
    return CHOICES[(i // 2) % 3]


def label(value, allowed, fallback='unknown'):
    return value if type(value) is str and value in allowed else fallback


def number(n):
    return n if type(n) in (int, float) and 0 <= n < 1e13 and math.isfinite(n) else None


def count(n):
    return n if type(n) is int and 0 <= n < 10**12 else None


def entry(d):
    return d if type(d) is dict else {}


def array(v):
    return v if type(v) is list else []


def difference(a, b):
    return a - b if None not in (a, b) else None


def costs(value, sql='statements'):
    d = entry(value)
    cpu = entry(d.get('processCpuUs'))
    return dict(ms=number(d.get('elapsedMs')), user_us=count(cpu.get('user')),
                system_us=count(cpu.get('system')), sql=count(d.get(sql)))


def prefix(name, data):
    return {name + '_' + k: value for k, value in data.items()}


def amount(rows, key):
    values = [x[key] for x in rows]
    return sum(values) if all(v is not None for v in values) else None


def ranks(values, offered, key):
    ordered = sorted(v for v in values if v is not None)
    return {f'{key}_p{p}_ms': ordered[n - 1] if 0 < n <= len(ordered) else None
            for p in (50, 95, 99) for n in [math.ceil(p * offered / 100)]}


def score(rows):
    states = Counter(r['state'] for r in rows)
    good = [r for r in rows if r['state'] == 'correct']
    return dict(offered=len(rows), **{s: states[s] for s in ('missing', 'unissued', 'unfinished', 'failed', 'correct')},
                late=sum(r['arrival_ms'] > r['budget_ms'] for r in good),
                timely=sum(r['timely'] for r in good), within_100=sum(r['arrival_ms'] <= 100 for r in good),
                misses=len(rows) - sum(r['timely'] for r in good),
                planned_calls=sum(r['planned_calls'] for r in rows),
                known_calls=sum(r['calls'] or 0 for r in rows), known_action_sql=sum(r['sql'] or 0 for r in rows),
                **ranks([r['arrival_ms'] for r in good], len(rows), 'offered'),
                **ranks([r['service_ms'] for r in good], len(good), 'correct_service'))


def load(root, ordinal, mode, order):
    # Single-use native ledger only. Keep an intact prefix on a partial final write.
    file = root / f'm1-point-{ordinal}-{mode}-{order}.jsonl'
    events = {}
    sequence = []
    malformed = 0
    if file.is_file():
        with file.open('rb') as stream:
            for serial, raw in enumerate(stream, 1):
                if serial > 128 or len(raw) > 262144:
                    malformed += 1
                    break
                try:
                    row = json.loads(raw)
                except (ValueError, UnicodeDecodeError):
                    malformed += 1
                    continue
                if type(row) is not dict or [row.get(k) for k in ('ordinal', 'mode', 'order', 'serial')] != [
                    ordinal, mode, order, serial
                ]:
                    malformed += 1
                    continue
                event = row.get('event')
                name = row.get('name')
                if event not in FLOW or (name is not None and name not in LEAD + RELEASE):
                    malformed += 1
                    continue
                key = event, name
                if key in events:
                    malformed += 1
                    continue
                sequence.append(key)
                events[key] = row
    expected = [('start', None), ('prepared', None)]
    for name in phases(order):
        required = ['pre', 'shared-subject', 'drained']
        if 'vote' in lanes(name):
            required.append('shared-vote-convergence')
        expected.extend((e, name) for e in required + ['post'])
    expected.extend((e, None) for e in ['withdrawal', 'result', 'closed'])
    return events, malformed, sequence == expected


def action_rows(tags, body):
    planned = plan(tags['phase'])
    records = array(body.get('attempts'))
    retained = {}
    invalid = len(records) != len(planned)
    for ix, row in enumerate(records):
        if (ix >= len(planned) or type(row) is not list or len(row) != 7 or
                row[:2] != list(planned[ix]) or type(row[4]) is not bool):
            invalid = True
            continue
        retained[ix] = row
    result = []
    for index, (action, due) in enumerate(planned):
        row = retained.get(index)
        sent, end, good, calls, sql = (None, None, False, None, None)
        state = 'missing'
        if row:
            sent, end = number(row[2]), number(row[3])
            good, calls, sql = row[4], count(row[5]), count(row[6])
            state = ('unissued' if row[2] is None else 'unfinished' if row[3] is None else
                     'correct' if good else 'failed')
            if (calls is None or sql is None or (row[2] is not None and sent is None)
                    or (row[3] is not None and end is None)
                    or (sent is None and (end is not None or calls or sql))
                    or (sent is not None and not due <= sent < due + 250)
                    or (end is not None and sent is not None and end < sent)):
                invalid = True
                state = 'missing'
        budget = 1000 if action in WRITERS else 250
        lag = entry(body.get('lag'))
        key = 'publication' if action == 'publish' else action
        arrival = difference(end, due)
        read_facts = (number(lag.get(key + 'Ack')), number(lag.get(key + 'Readback')))
        if state == 'correct' and (calls != CALLS.get(action, 1) or not sql or
                                   (action in WRITERS and None in read_facts)):
            invalid = True
        result.append(dict(**tags, slot=index, action=action, due_ms=due, budget_ms=budget,
                           planned_calls=CALLS.get(action, 1), calls=calls, sql=sql,
                           dispatched_ms=sent, completed_ms=end, state=state, queue_ms=difference(sent, due),
                           service_ms=difference(end, sent), arrival_ms=arrival,
                           timely=state == 'correct' and arrival <= budget,
                           writer_ack_ms=read_facts[0], writer_readback_ms=read_facts[1]))
    scored = entry(body.get('score'))
    for kind in set(a for a, _ in planned):
        expected = score([r for r in result if r['action'] == kind])
        actual = entry(scored.get(kind))
        invalid |= any(expected[k] != actual.get(k) for k in
                       ('offered', 'unissued', 'unfinished', 'failed', 'late', 'timely'))
    return result, not invalid


def probe_counts(p):
    return {k: count(p.get(k)) for k in BOUND}


def probe_bound(p, mode, index, guest=False):
    units = probe_counts(p)
    if (p.get('index') != index or p.get('actor') != ACTORS[index % 2 if not guest else 2]
            or p.get('mode') != mode or p.get('identity') is not True or p.get('read') is not True
            or None in units.values() or not units['sql'] or units['slot'] != int(not guest)
            or units['slotBound'] != int(not guest) or units['aggregate'] != 1
            or units['aggregateBound'] != 1 or units['eligible'] != int(mode != 'list')
            or units['joined'] != int(mode == 'joined')):
        return False
    if mode != 'list':
        n = 2 if mode == 'joined' else 3
        if not units['buyerBound'] == units['buyer'] == units['bodies'] == n:
            return False
    return True


def voter_rows(tags, rows, body, state):
    seen = {}
    clean = True
    for raw in array(body.get('probes')):
        probe = entry(raw)
        i = count(probe.get('index'))
        if i is None or i >= 12 or i in seen:
            clean = False
            continue
        seen[i] = probe
    for row in rows:
        if row['action'] != 'vote':
            continue
        i = row['due_ms'] // 250
        p = seen.get(i, {})
        wanted = ordinal_choice(i)
        dispatched = row['dispatched_ms'] is not None
        queued, ack, read, spent = [number(p.get(k)) for k in ('queuedMs', 'ackMs', 'readbackMs', 'spentMs')]
        witness = (probe_bound(p, tags['mode'], i) and p.get('agreed') is True and p.get('ack') is True
                   and p.get('actual') == p.get('requested') == wanted and None not in (queued, ack, read, spent)
                   and row['calls'] == 2 and row['sql'] is not None and row['sql'] >= p['sql'])
        clean &= bool(p) == dispatched and (row['state'] != 'correct' or witness)
        if dispatched:
            state[i % 2] = wanted if row['state'] == 'correct' else 'unknown'
        elif row['state'] == 'missing':
            state[i % 2] = 'unknown'
        proof = dict(**tags, index=i, due_ms=row['due_ms'], actor=ACTORS[i % 2], expected=wanted,
                     state=row['state'], timely=row['timely'], arrival_ms=row['arrival_ms'],
                     issued=dispatched, attempted=bool(p), ack=p.get('ack') is True, read=p.get('read') is True,
                     actor_match=p.get('actor') == ACTORS[i % 2], identity=p.get('identity') is True,
                     requested=label(p.get('requested'), CHOICES), actual=label(p.get('actual'), CHOICES),
                     agreed=p.get('agreed') is True, witness=witness, queued_ms=queued, ack_ms=ack,
                     readback_ms=read, spent_ms=spent, action_calls=row['calls'], action_sql=row['sql'],
                     non_read_sql=difference(row['sql'], count(p.get('sql'))),
                     **probe_counts(p))
        TABLES['votes'].append(proof)
    return clean

def convergence(tags, event, state):
    known = list(state)
    people = array(event.get('observations'))
    expected = array(event.get('expected'))
    votes = []
    aligned = len(people) == 3 and expected == known
    private = True
    for index, actor in enumerate(ACTORS):
        p = entry(people[index]) if index < len(people) else {}
        guest = index == 2
        actual = label(p.get('actual'), CHOICES)
        wanted = 'omitted' if guest else known[index]
        vote_ok = (p.get('omitted') is True and actual == 'unknown') if guest else (
            p.get('omitted') is False and actual in CHOICES and wanted in (actual, 'unknown'))
        if not guest:
            votes.append(actual)
            private &= vote_ok and p.get('identity') is True
        valid = probe_bound(p, 'list', index, guest) and vote_ok
        aligned &= valid
        TABLES['settled'].append(dict(**tags, actor=actor, expected=wanted,
                                       actual='omitted' if p.get('omitted') is True else actual,
                                       identity=p.get('identity') is True, observed=bool(p), proof=valid,
                                       **probe_counts(p)))
    if private:
        state[:] = votes
    totals = array(event.get('totals'))
    up, down = (count(x) for x in totals) if len(totals) == 2 else (None, None)
    verified = (aligned and up == votes.count('upvote') and down == votes.count('downvote')
                and event.get('current') is True and event.get('failure', 'unknown') is None
                and event.get('unknown') == known.count('unknown') and event.get('checks') == 3
                and event.get('calls') == 3 and event.get('rejected') == 0
                and amount([probe_counts(entry(p)) for p in people], 'sql') == event.get('attributedSql')
                == event.get('statements') and None not in costs(event).values())
    TABLES['convergence'].append(dict(
        **tags, current=event.get('current') is True, verified=verified,
        failure=label(event.get('failure'), FAILURES,
                      'none' if event.get('failure', 'missing') is None else 'missing'),
        upvotes=up, downvotes=down, unknown=count(event.get('unknown')), checks=count(event.get('checks')),
        rejected=count(event.get('rejected')), calls=count(event.get('calls')),
        attributed_sql=count(event.get('attributedSql')), **costs(event)))
    return verified


def evaluate(root, ordinal, mode, order):
    events, invalid, sequenced = load(root, ordinal, mode, order)
    identity = dict(ordinal=ordinal, mode=mode, order=order)
    start, prepared, withdrawal, result, closed = [
        events.get((key, None), {}) for key in ('start', 'prepared', 'withdrawal', 'result', 'closed')
    ]
    ready = (prepared.get('distinctVoters') is True and prepared.get('exactReplay') is True
             and [start.get(k) for k in ('actions', 'requests', 'checks', 'votes')] == [294, 422, 21, 84])
    end = (withdrawal.get('withdrawn') is True and withdrawal.get('separate') is True
           and withdrawal.get('calls') == 3 and None not in costs(withdrawal).values())
    states = {key: ['clear', 'clear'] for key in ('opening', 'foreign')}
    suite = []
    phase_totals = []
    for position, phase in enumerate(phases(order), 1):
        tags = dict(**identity, position=position, phase=phase, release=phase in RELEASE, target=target(phase))
        before, body, drain, final, post = [events.get((event, phase), {}) for event in
            ('pre', 'shared-subject', 'drained', 'shared-vote-convergence', 'post')]
        rows, rows_ok = action_rows(tags, body)
        TABLES['actions'].extend(rows)
        suite.extend(rows)
        voters = 'vote' in lanes(phase)
        state = states[tags['target']]
        votes_ok = voter_rows(tags, rows, body, state)
        settled = convergence(tags, final, state) if voters else not final
        cleanup = array(drain.get('maintenancePending'))
        stage = label(post.get('stage'), STAGES, 'missing')
        coverage = (rows_ok and votes_ok and settled and body.get('lanes') == lanes(phase)
                    and before.get('planned') == len(rows) and before.get('target') == tags['target']
                    and before.get('release') == tags['release'] and before.get('split') == phase.startswith('independent')
                    and before.get('lanes') == lanes(phase) and stage == 'done' and len(cleanup) == 2
                    and all(count(x) is not None for x in cleanup))
        segments = {'pre': costs(body.get('pre')), 'visit': costs(body, 'statementsDuringVisits'),
                    'drain': costs(drain.get('drain')), 'counter': costs(drain.get('counters'))}
        if voters:
            segments['settle'] = costs(final)
        total = costs(post)
        charged = [c for c in segments.values() if None not in c.values()]
        parts = {key: sum(piece[key] for piece in charged) for key in COST}
        remainder = {k: difference(total[k], parts[k]) for k in COST}
        traced = amount(rows, 'sql')
        accounted = (len(charged) == len(segments) and None not in total.values() and remainder['sql'] == 0
                     and traced == segments['visit']['sql'] and traced is not None)
        extra = {}
        for name, segment in segments.items():
            extra.update(prefix(name, segment))
        # Post spans all phases of work, not the sum of a new set of independent costs.
        report = dict(**tags, **score(rows), reached=bool(body), stage=stage, coverage=coverage,
                      accounted=accounted, ok=coverage and accounted and all(r['state'] == 'correct' for r in rows),
                      actions_sql=traced, **prefix('total', total), **prefix('known', parts),
                      **prefix('gap', remainder), **extra,
                      maintenance_before=count(cleanup[0]) if cleanup else None,
                      maintenance_after=count(cleanup[1]) if len(cleanup) > 1 else None,
                      partition_advance=count(drain.get('partitionAdvance')),
                      workflow_delta=drain['workflowRowsDelta'] if type(drain.get('workflowRowsDelta')) is int and
                      abs(drain['workflowRowsDelta']) < 10**9 else None)
        TABLES['phases'].append(report)
        phase_totals.append(report)
        for action in dict.fromkeys(r['action'] for r in rows):
            TABLES['operations'].append(dict(**tags, action=action,
                                               **score([r for r in rows if r['action'] == action])))
    details = {}
    for interval in ('pre', 'visit', 'drain', 'counter', 'settle', 'total', 'known', 'gap'):
        relevant = [p for p in phase_totals if interval != 'settle' or 'vote' in lanes(p['phase'])]
        for key in COST:
            name = interval + '_' + key
            details[name] = amount(relevant, name)
    report = dict(**identity, **score(suite), phases_recorded=sum(p['reached'] for p in phase_totals),
                  malformed=invalid, sequence_ok=sequenced, prepared=ready,
                  closed=closed.get('ok') is True, complete=result.get('complete') is True,
                  phase_evidence=all(p['ok'] for p in phase_totals),
                  withdrawal_ok=end, withdrawal_calls=count(withdrawal.get('calls')),
                  **prefix('withdrawal', costs(withdrawal)), **details)
    report['measured'] = (invalid == 0 and sequenced and ready and end and report['phase_evidence']
                          and report['closed'] and report['complete'] and report['known_calls'] == 422)
    TABLES['arms'].append(report)
    return number(start.get('startWallMs')), number(closed.get('endWallMs'))


def comparison():
    # Align exact original due slots, not order of completion. Never mix release order or vote targets.
    lookup = {(r['mode'], r['order'], r['phase'], r['index']): r for r in TABLES['votes']}
    phase_index = {(r['mode'], r['order'], r['phase']): r for r in TABLES['phases']}
    for mode in ('list', 'point', 'joined'):
        for order in ('forward', 'reverse'):
            for phase in ('shared', 'independent'):
                control = phase_index[mode, order, phase]
                release = phase_index[mode, order, phase + ' release']
                for key in ('timely', 'correct', 'misses', 'visit_sql', 'visit_user_us', 'visit_system_us',
                            'drain_ms', 'drain_sql', 'total_sql'):
                    # Take ordinary slots only when comparing ordinary outcomes.
                    if key in ('timely', 'correct', 'misses'):
                        rows = [r for r in TABLES['actions'] if r['mode'] == mode and r['order'] == order
                                and r['phase'] == release['phase'] and r['action'] not in WRITERS]
                        value = score(rows)[key]
                    else:
                        value = release[key]
                    TABLES['release_control'].append(dict(mode=mode, order=order, control=phase,
                        release=release['phase'], metric=key, control_value=control[key], release_value=value,
                        delta=difference(value, control[key]), both_measured=control['ok'] and release['ok']))
    for order in ('forward', 'reverse'):
        for phase in phases(order):
            if 'vote' not in lanes(phase):
                continue
            for baseline, candidate in (('point', 'joined'), ('list', 'point')):
                pairs = [(lookup[baseline, order, phase, i], lookup[candidate, order, phase, i]) for i in range(12)]
                common = [(a, b) for a, b in pairs if all(q['state'] == 'correct' and q['witness'] for q in (a, b))]
                report = dict(order=order, phase=phase, release=phase in RELEASE,
                    baseline=baseline, candidate=candidate, planned=12, common_proved=len(common),
                    before_timely=sum(a['timely'] for a, _ in pairs), after_timely=sum(b['timely'] for _, b in pairs),
                    comparable=all(phase_index[m, order, phase]['ok'] for m in (baseline, candidate)) and len(common)==12)
                for key in ('queued_ms', 'ack_ms', 'readback_ms', 'arrival_ms', 'sql', 'action_sql'):
                    report['paired_' + key + '_delta_sum'] = sum(b[key] - a[key] for a, b in common) if common else None
                TABLES['paired'].append(report)
    for ident in ARMS:
        mode, order = ident
        rows = [r for r in TABLES['votes'] if (r['mode'], r['order']) == ident]
        for category in ('all', 'lead', *RELEASE):
            group = [r for r in rows if category == 'all' or (category == 'lead' and not r['release'])
                     or r['phase'] == category]
            ok = [r for r in group if r['state'] == 'correct' and r['witness']]
            report = dict(mode=mode, order=order, phase=category, planned=len(group),
                dispatched=sum(r['issued'] for r in group), ack=sum(r['ack'] for r in group),
                read=sum(r['read'] for r in group), proved=len(ok),
                correct=sum(r['state'] == 'correct' for r in group), timely=sum(r['timely'] for r in group),
                unknown_sql=sum(r['sql'] is None and r['state'] != 'unissued' for r in group),
                known_read_sql=sum(r['sql'] or 0 for r in group),
                known_action_sql=sum(r['action_sql'] or 0 for r in group))
            for metric in ('queued_ms', 'ack_ms', 'readback_ms', 'arrival_ms'):
                report.update(ranks([r[metric] for r in ok], len(group), metric[:-3]))
            TABLES['vote_cost'].append(report)


def write(root):
    root.mkdir(parents=True, exist_ok=False)
    for name, rows in TABLES.items():
        with (root / (name + '.csv')).open('x', newline='') as target_file:
            fields = list(dict.fromkeys(key for row in rows for key in row))
            writer = csv.DictWriter(target_file, fieldnames=fields, lineterminator='\n')
            writer.writeheader()
            for row in rows:
                writer.writerow({k: round(v, 6) if type(v) is float else v for k, v in row.items()})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('artifacts', type=Path, nargs='?')
    parser.add_argument('--plan', action='store_true', help='Emit only the fixed schedule. Do not open any receipt.')
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    if args.plan:
        if args.artifacts:
            parser.error('A source plan takes no receipt directory')
        for i, (mode, order) in enumerate(ARMS, 1):
            for position, phase in enumerate(phases(order), 1):
                scheduled = plan(phase)
                votes = sum(k == 'vote' for k, _ in scheduled)
                TABLES['planned'].append(dict(ordinal=i, mode=mode, order=order, position=position,
                    phase=phase, release=phase in RELEASE, target=target(phase), offered=len(scheduled),
                    scheduled_calls=sum(CALLS.get(k, 1) for k, _ in scheduled), votes=votes,
                    confirmations=votes, settled_pages=3 if votes else 0,
                    point_buyer_and_body_each=votes * (2 if mode == 'joined' else 3) if mode != 'list' else None))
        write(args.out)
        return
    if not args.artifacts or not args.artifacts.is_dir():
        parser.error('Select the returned ledger directory or source-only plan mode')
    times = [evaluate(args.artifacts, i, mode, order) for i, (mode, order) in enumerate(ARMS, 1)]
    monotone = all(start is not None and end is not None and start <= end for start, end in times) and all(
        a[1] <= b[0] for a, b in zip(times, times[1:]))
    full = monotone and all(r['measured'] for r in TABLES['arms'])
    for row in TABLES['arms']:
        row.update(ordered=monotone, all_six_measured=full)
    comparison()
    for row in TABLES['paired']:
        row['comparable'] &= full
    for row in TABLES['release_control']:
        row['all_six_measured'] = full
    write(args.out)


if __name__ == '__main__':
    main()
