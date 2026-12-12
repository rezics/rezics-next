"""Separate scheduled Search calls from visibility polling in the four C1 layout arms."""
import argparse
from collections import Counter
import csv
import json
import math
from pathlib import Path

ARMS = ('writerA', 'writerB', 'writerBr', 'writerAr')
WITNESS = ('WITH core.partition,semantic.public_filter_privacy_head,semantic.subject,'
           'semantic.redirect,semantic.revision,semantic.search_selection_state')
INSTALL = 'WITH semantic.public_filter_projection_build,semantic.public_filter_projection_head'
TRIGGER = 'search.mark_public_filter_repair_source_change'


def require(ok, message):
    if not ok:
        raise ValueError(message)


def issued(arm, start):
    marker = 'Mixed Scheduled Outcome '
    seen, steps = set(), []
    # Retain only the clock envelope and response code. Ignore every other log stream.
    with (arm / 'k6.stderr').open() as source:
        for line in source:
            if marker not in line:
                continue
            event = json.loads(json.loads(line)['msg'].split(marker, 1)[1])
            index = event['ordinal']
            require(event['windowStartMs'] == start and 0 <= index < 1200 and index not in seen,
                    'duplicate or foreign issuer slot')
            seen.add(index)
            if event['name'] != 'search':
                continue
            chain = event['steps']
            require(chain and [s['step'] for s in chain] == ['first', 'second', 'detail'][:len(chain)]
                    and all(s['correct'] for s in chain[:-1])
                    and chain[-1]['correct'] == event['correct'] and (not event['correct'] or len(chain) == 3),
                    'bad journey')
            for s in chain[:2]:
                require(s['startedAtMs'] <= s['finishedAtMs'] and s['status'] > 0, 'unpriced issuer step')
                steps.append((s['step'], s['status'], s['startedAtMs'], s['finishedAtMs']))
    require(len(seen) == 1200 and sum(s[0] == 'first' for s in steps) == 180, 'incomplete issuer')
    return steps


def slack(step, row):
    # Minimum symmetric expansion to contain the whole server interval.
    _, status, sent, received = step
    if status != row['status']:
        return math.inf
    return max(0, sent - row['at'], row['elapsed'] - (received - row['at']))


def match_count(steps, calls):
    # Each issuer step needs a distinct listener callback. Overlap alone cannot identify one.
    candidates = [[j for j, row in enumerate(calls) if slack(step, row) <= 1] for step in steps]
    bound = {}

    def place(index, seen):
        for j in candidates[index]:
            if j in seen:
                continue
            seen.add(j)
            if j not in bound or place(bound[j], seen):
                bound[j] = index
                return True
        return False

    return sum(place(i, set()) for i in sorted(range(len(steps)), key=lambda i: len(candidates[i])))


def serial(row):
    return [e for e in row.get('errors', []) if e[1] == '40001']


def submissions(calls):
    return sum(v[0] for row in calls for v in row['sql'].values())


def reduce_arm(arm):
    def read(name):
        return json.loads((arm / (name + '.json')).read_text())

    report = read('report')
    start = report['windowStartMs']
    require(report['durationSeconds'] == 20 and report['offeredRps'] == 60 and
            report['planned'] == report['scheduled'] == report['dispatched'] == 1200 and
            report['maskedSlots'] == report['droppedByK6'] == 0, 'wrong layout offer or lost slots')
    steps = issued(arm, start)
    work = read('request-work')
    all_search = [r for r in work['requests'] if r['route'] == 'search']
    calls = [r for r in all_search if r['at'] >= start]
    offer = [r for r in calls if r['at'] < start + 20000]
    require(all(math.isfinite(r['elapsed']) and r['elapsed'] >= 0 and r['status'] > 0 for r in calls),
            'incomplete listener interval')
    matched = match_count(steps, calls)
    polls = report['indexVisibility']['searches']
    require(matched == len(steps) and len(calls) == matched + polls, 'unreconciled listener population')

    # Only rows with zero feasible scheduled steps are excluded from the scheduled cohort.
    affected = [r for r in calls if serial(r)]
    need = [min(slack(s, row) for s in steps) for row in affected]
    require(all(math.isfinite(n) for n in need), 'no comparable response status')
    require(sum(len(serial(r)) for r in all_search) == sum(len(serial(r)) for r in offer),
            'unexpected Search conflict outside offer')
    histogram = Counter(e[4] for r in affected for e in serial(r))
    evidence = read('writer-conflicts')
    require(evidence.get('ok') is True and evidence['roles']['http']['clipped'] == 0 and
            evidence['roles']['http']['linked'] == evidence['roles']['http']['received'], 'incomplete tap')
    observed, repair = Counter(), 0
    for group in evidence['groups']:
        require(len(group) == 14, 'unexpected tap shape')
        if group[0] == 'search':
            observed[group[3]] += group[-3]
            if group[9] == TRIGGER:
                repair += group[-3]
    require(histogram == observed, 'unreconciled Search reports')

    def key(signature):
        ids = [i for i, s in enumerate(work['summaries']) if s.rsplit(' ', 1)[0] == signature]
        require(len(ids) <= 1, 'ambiguous source summary')
        return ids[0] if ids else None

    def counts(signature):
        k = key(signature)
        if k is None:
            return 0, 0
        return (sum(r['sql'].get(str(k), [0])[0] for r in affected),
                sum(e[0] == k for r in affected for e in serial(r)))

    def prefix_calls(prefix):
        return sum(v[0] for row in affected for k, v in row['sql'].items()
                   if int(k) >= 0 and work['summaries'][int(k)].startswith(prefix))

    witness, lost = counts(WITNESS)
    installed, collided = counts(INSTALL)
    require(lost + collided == sum(histogram.values()) and lost >= repair, 'unexpected conflict signature')
    return dict(arm=arm.name, planned_search=180, issued_second=len(steps) - 180, matched_1ms=matched,
                polls=polls, prestart=len(all_search) - len(calls), after_start=len(calls),
                after_end=len(calls) - len(offer), offer_sql=submissions(offer), affected=len(affected),
                affected_200=sum(r['status'] == 200 for r in affected),
                affected_503=sum(r['status'] == 503 for r in affected), affected_sql=submissions(affected),
                serial=sum(histogram.values()), repair_trigger=repair, witness_calls=witness,
                witness_serial=lost, install_calls=installed, install_serial=collided,
                roots=prefix_calls(' core.partition,semantic.definition_release,semantic.public_filter_projection_head,'
                                   'semantic.public_filter_privacy_head'),
                selections=prefix_calls('WITH semantic.search_selected,semantic.hidden_candidate,'
                                        'semantic.statement_disclosure'),
                identity_points=prefix_calls(' semantic.definition_activation,core.partition,'
                                             'semantic.definition_release,semantic.public_filter_privacy_head'),
                rollbacks=prefix_calls('ROLLBACK '),
                possible_1ms=sum(n <= 1 for n in need), possible_50ms=sum(n <= 50 for n in need),
                possible_350ms=sum(n <= 350 for n in need),
                min_required_ms_floor=math.floor(min(need)) if need else '')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('run', type=Path)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    try:
        result = [reduce_arm(args.run / 'artifacts' / name) for name in ARMS]
    except (OSError, ValueError, KeyError, TypeError, IndexError) as err:
        reason = str(err) if type(err) is ValueError else 'invalid archive'
        raise SystemExit('Search reconciliation failed. ' + reason) from None
    args.out.mkdir(parents=True, exist_ok=True)
    with (args.out / 'layout_search.csv').open('w', newline='') as target:
        writer = csv.DictWriter(target, fieldnames=list(result[0]), lineterminator='\n')
        writer.writeheader()
        writer.writerows(result)


if __name__ == '__main__':
    main()
