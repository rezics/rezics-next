"""Single-arm private C3 edit evidence. Emit only fixed labels, flags and aggregate measurements."""
import argparse
import csv
import json
import math
from pathlib import Path
import re


SHAPES = ((1, 1), (8, 1), (32, 1), (32, 0), (32, 8), (32, 32))
ACTIONS = ('delete', 'delete-replay', 'restore', 'restore-replay')
PLAN = [(e, m, a) for e, m in SHAPES for a in ACTIONS]
FLAGS = 'issued observed clean response immediate receipt envelope exact mirrors accepted'.split()
PROOF = 'verified events changes selected'.split()
TIMES = 'openingMs elapsed proofMs'.split()
COST = ('captureMs statements control catalog plans rows blocks limitations requestBytes responseBytes '
        'failed unattributed background registry selector owners registryRows registryBlocks').split()
MARKER = re.compile(r'\bc3-edits-(plan|common|setup|cost|slot|failure|close)\s+(.+)$')
ANSI = re.compile(r'\033\[[0-9;]*[a-zA-Z]')


def require(ok):
    if not ok:
        raise ValueError('Unsupported edit evidence')


def number(n, real=False):
    return type(n) in ((int, float) if real else (int,)) and math.isfinite(n) and 0 <= n < 2**53


def unique(items):
    result = dict(items)
    require(len(result) == len(items))
    return result


def decode(path):
    one, setup, costs, slots, failures = {}, {}, {}, {}, {}
    with path.open(encoding='utf-8', errors='replace') as log:
        for line in log:
            match = MARKER.search(ANSI.sub('', line).strip())
            if not match:
                continue
            tag, payload = match.groups()
            require(len(payload) <= 4096 and 'close' not in one)
            r = json.loads(payload, object_pairs_hook=unique)
            require(type(r) is dict)
            if tag in ('plan', 'common', 'close'):
                require(tag not in one)
                if tag == 'plan':
                    require(not (one or setup or costs or slots or failures))
                    require(r == dict(registered=512, live=33, planned=24, operations=list(ACTIONS),
                                      shapes=[dict(edited=e, matches=m) for e, m in SHAPES]))
                elif tag == 'common':
                    require(set(r) == {'live', 'elapsed'} and r['live'] == 33 and number(r['elapsed'], True))
                else:
                    require(set(r) == {'elapsed', 'errors', 'accepted'} and number(r['elapsed'], True)
                            and number(r['errors']) and number(r['accepted']) and r['accepted'] <= 24)
                one[tag] = r
                continue
            if tag == 'failure' and r == {'stage': 'common'}:
                require(None not in failures)
                failures[None] = 'common'
                continue
            shape = (r.pop('edited'), r.pop('matches'))
            require(all(number(n) for n in shape) and shape in SHAPES)
            if tag == 'failure':
                require(shape not in failures and set(r) == {'stage'} and r['stage'] in
                        ('arrange', 'settle', 'cut', 'capture', 'accounting', 'proof'))
                failures[shape] = r['stage']
                continue
            if tag == 'setup':
                require(not slots and shape not in setup and set(r) == {'registered', 'live', 'prepared', 'elapsed'})
                require(r['registered'] == 512 and r['live'] == 33 and type(r['prepared']) is bool
                        and number(r['elapsed'], True))
                setup[shape] = r
                continue
            key = (*shape, r.pop('action'))
            require(key in PLAN and number(r['status']) and (r['status'] == 0 or 100 <= r['status'] <= 599))
            if tag == 'cost':
                require(not slots and key not in costs and set(r) == {'status', *COST})
                require(all(number(r[k], k in ('captureMs', 'registryRows')) for k in COST))
                costs[key] = r
            else:
                require(key not in slots and set(r) == {'status', *FLAGS, *PROOF, *TIMES})
                require(all(type(r[k]) is bool for k in FLAGS) and all(number(r[k], True) for k in TIMES))
                require(all(r[k] is None or number(r[k]) or type(r[k]) is int and r[k] == -1 for k in PROOF))
                require(r['issued'] or not (r['observed'] or r['status']))
                require(not r['clean'] or r['observed'])
                require(r['accepted'] == (r['status'] == 200 and all(r[k] for k in FLAGS[:-1])))
                slots[key] = r
    require(list(setup) == [s for s in SHAPES if s in setup])
    for ledger in (slots, costs):
        require(list(ledger) == [k for k in PLAN if k in ledger])
    return one, setup, costs, slots, failures


def reduce_log(path, out):
    one, setup, costs, slots, failures = decode(path)
    end = one.get('close', {})
    complete = (len(one) == 3 and not failures and end.get('errors') == 0 and end.get('accepted') == len(PLAN))
    rows = []
    for key in PLAN:
        e, m, action = key
        shape = (e, m)
        attempt, price, start = slots.get(key, {}), costs.get(key, {}), setup.get(shape, {})
        replay = action.endswith('-replay')
        restore = action.startswith('restore')
        forecast = (14 if restore else 10) if replay else (61 if restore else 59) + 12 * m
        old_extra = 0 if replay else 16 * 479 + 18 * (33 - e) + 12 * (e - m)
        issued = attempt.get('issued', True if price else None)
        if issued:
            require(start.get('prepared', True))
        if price and attempt:
            require(attempt['status'] == price['status'] and attempt['issued'] and attempt['observed'])
            require(price['captureMs'] <= attempt['elapsed'] + 0.01)
            if attempt['clean']:
                require(not any(price[k] for k in ('limitations', 'failed', 'background', 'unattributed')))
                require(price['registry'] == price['selector'] == int(not replay))
        if attempt.get('accepted'):
            require(attempt['selected'] == m and attempt['verified'] == 34)
            require(attempt['changes'] == (0 if replay else m))
            require(attempt['events'] == (0 if replay else 1 + int(m > 0)))
        valid = bool(price and price['plans'] and attempt.get('accepted') and start.get('prepared')
                     and 'plan' in one and 'common' in one)
        complete = complete and valid
        rows.append(dict(edited=e, matches=m, action=action, plan=int('plan' in one),
                         common_ms=one.get('common', {}).get('elapsed'), setup_ms=start.get('elapsed'),
                         prepared=start.get('prepared'), stage=failures.get(shape, failures.get(None)),
                         total_ms=end.get('elapsed'), slot=int(bool(attempt)), costed=int(bool(price)), valid=int(valid),
                         status=attempt.get('status', price.get('status')), issued=issued,
                         **{k: attempt.get(k) for k in FLAGS[1:] + PROOF + TIMES},
                         **{k: price.get(k) for k in COST}, forecast=forecast,
                         excess=price['statements'] - forecast if valid else None, modeled_old_extra=old_extra))
    with out.open('x', newline='') as stream:
        writer = csv.DictWriter(stream, fieldnames=list(rows[0]), lineterminator='\n')
        writer.writeheader()
        writer.writerows(rows)
    print('planned=24', 'issued=' + str(sum(r['issued'] is True for r in rows)),
          'unissued=' + str(sum(r['issued'] is False for r in rows)), 'costed=' + str(len(costs)),
          'valid=' + str(sum(r['valid'] for r in rows)), 'complete=' + str(int(complete)))
    return 0 if complete else 1


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('log', type=Path)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    try:
        result = reduce_log(args.log, args.out)
    except (KeyError, TypeError, ValueError, OSError, OverflowError, RecursionError):
        parser.exit(2, 'Unreadable or contradictory evidence, or output already exists.\n')
    raise SystemExit(result)
