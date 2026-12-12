"""Reduce the private C3 local withdrawal probe. Only bounded numbers and fixed labels leave the log."""
import argparse
import csv
import json
import math
from pathlib import Path
import re

SCALES = [64, 512, 4096]
OPS = ['delete', 'delete-replay', 'restore', 'restore-replay']
PLAN = [(s, op) for s in SCALES for op in OPS]
FLAGS = ('issued', 'observed', 'immediate', 'mirrors', 'receipt', 'clean')
COUNTS = ('statements', 'control', 'catalog', 'plans', 'rows', 'blocks', 'limitations', 'requestBytes',
          'responseBytes', 'failed', 'background', 'registry', 'registryRows', 'registryBlocks')
CHARGES = ('dispatch', *COUNTS, 'captureMs', 'elapsed', 'proofMs')
EVENT = re.compile(r'\bc3-withdrawal-(plan|setup|cost|slot|failure)\s+(.+)$')
ANSI = re.compile(r'\033\[[0-9;]*[a-zA-Z]')


def require(ok):
    if not ok:
        raise ValueError('Unsupported or contradictory withdrawal evidence')


def natural(x):
    return type(x) is int and 0 <= x <= 2**53 - 1


def duration(x):
    return type(x) in (float, int) and math.isfinite(x) and 0 <= x <= 2**53 - 1


def unique(fields):
    row = dict(fields)
    require(len(fields) == len(row))
    return row


def attempts(path):
    """Count distinct executions. A failed file can be reprinted in several diagnostics."""
    runs = []
    with path.open(encoding='utf-8', errors='replace') as stream:
        for line in stream:
            match = EVENT.search(ANSI.sub('', line).strip())
            if match:
                if not runs or match[1] == 'plan':
                    runs.append([])
                runs[-1].append(match.groups())
    # No marker is still a full set of missing originals. Never choose the last successful retry.
    return list(dict.fromkeys(map(tuple, runs))) or [()]


def decode(events):
    setups, costs, slots, errors = {}, {}, {}, set()
    plan = False
    for tag, payload in events:
        require(len(payload) <= 4096)
        if tag == 'failure':
            # Only the scale is relevant. Do not retain, echo or classify frames.
            scale = int(payload.split()[0])
            require(scale in SCALES and scale not in errors and not slots)
            errors.add(scale)
            continue
        row = json.loads(payload, object_pairs_hook=unique)
        require(isinstance(row, dict))
        if tag == 'plan':
            require(not (plan or setups or costs or slots or errors))
            require(row == dict(scales=SCALES, operations=OPS, slots=len(PLAN)))
            require(all(natural(x) for x in [*row['scales'], row['slots']]))
            plan = True
            continue
        scale = row['scale']
        require(natural(scale) and scale in SCALES)
        if tag == 'setup':
            require(set(row) == {'scale', 'prepared', 'live', 'elapsed'} and not slots)
            require(scale not in setups and type(row['prepared']) is bool and duration(row['elapsed']))
            require(natural(row['live']) and row['live'] == 2)
            setups[scale] = row
            continue
        key = (scale, row['action'])
        require(key in PLAN and natural(row['status']) and (row['status'] == 0 or 100 <= row['status'] <= 599))
        if tag == 'slot':
            require(key not in slots and set(row) == {'scale', 'action', 'status', *FLAGS, 'elapsed', 'proofMs'})
            require(all(type(row[k]) is bool for k in FLAGS) and duration(row['elapsed']) and duration(row['proofMs']))
            require(row['issued'] or not (row['status'] or row['observed']))
            require(not row['clean'] or row['observed'])
            require(row['observed'] and row['status'] == 200 or not any(
                row[k] for k in ('immediate', 'mirrors', 'receipt', 'proofMs')))
            slots[key] = row
        else:
            require(not slots and key not in costs and duration(row['captureMs']) and row['status'] != 0)
            require(set(row) == {'scale', 'action', 'status', 'captureMs', *COUNTS})
            # Per-occurrence scan rows retain PostgreSQL's per-loop rounding.
            require(all((duration if k == 'registryRows' else natural)(row[k]) for k in COUNTS))
            costs[key] = row
    require(list(setups) == sorted(setups))
    for table in (slots, costs):
        require(list(table) == [key for key in PLAN if key in table])
    stopped = set()
    for key in PLAN:
        scale, action = key
        slot, cost = slots.get(key), costs.get(key)
        if slot and cost:
            require(slot['observed'] and slot['issued'] and slot['status'] == cost['status'])
            require(cost['captureMs'] <= slot['elapsed'] + 0.01)
            if slot['clean']:
                require(not cost['limitations'] and not cost['failed']
                        and cost['registry'] == int(not action.endswith('-replay')))
        if cost or slot and slot['issued']:
            require(scale not in stopped and setups.get(scale, {}).get('prepared', True))
        if (slot and not correct(slot)) or (cost and cost['status'] != 200):
            stopped.add(scale)
    return plan, setups, costs, slots, errors


def correct(slot):
    return slot.get('status') == 200 and all(slot.get(k) for k in FLAGS if k != 'clean')


def cells(arm, decoded):
    plan, setups, costs, slots, _ = decoded
    for key in PLAN:
        scale, action = key
        slot, cost = slots.get(key, {}), costs.get(key, {})
        issued = int(slot['issued']) if slot else 1 if cost else None
        status = slot.get('status', cost.get('status'))
        ok = correct(slot)
        valid = bool(plan and ok and setups.get(scale, {}).get('prepared') and slot['clean'] and cost)
        state = ('missing-slot' if not slot else 'unissued' if not issued else 'no-response' if not status
                 else 'http-failure' if status != 200 else 'missing-cost' if not cost
                 else 'failed-proof' if not ok else 'unclean' if not slot['clean']
                 else 'accepted' if valid else 'missing-plan-or-setup')
        yield dict(arm=arm, scale=scale, action=action, state=state, slot=int(bool(slot)), issued=issued,
                   status=status, costed=int(bool(cost)), correct=int(ok), accepted=int(valid),
                   **{k: int(slot[k]) if slot else None for k in FLAGS[1:]},
                   captureMs=cost.get('captureMs'), elapsed=slot.get('elapsed'), proofMs=slot.get('proofMs'),
                   dispatch=sum(cost[k] for k in ('statements', 'control', 'catalog')) if cost else None,
                   **{k: cost.get(k) for k in COUNTS})


def summary(arm, group, rows, budget):
    accepted = [r for r in rows if r['accepted']]
    counters = dict(arm=arm, group=group, planned=len(rows), slots=sum(r['slot'] for r in rows),
                    issued=sum(r['issued'] == 1 for r in rows), unissued=sum(r['issued'] == 0 for r in rows),
                    unknown_issuance=sum(r['issued'] is None for r in rows),
                    missing_slot=sum(not r['slot'] for r in rows),
                    no_response=sum(r['issued'] and not r['status'] or 0 for r in rows),
                    http_200=sum(r['status'] == 200 for r in rows), costed=sum(r['costed'] for r in rows),
                    correct=sum(r['correct'] for r in rows), accepted=len(accepted), budget_ms=budget,
                    timely=sum(r['elapsed'] <= budget for r in accepted))
    for code in (400, 401, 403, 404, 409, 429, 500, 503):
        counters[f'http_{code}'] = sum(r['status'] == code for r in rows)
    counters['http_other'] = sum(bool(r['status']) and r['status'] not in
                                 (200, 400, 401, 403, 404, 409, 429, 500, 503) for r in rows)
    # Charge every observed cost, including refusals and failed proof. Blank means no sample.
    for name in CHARGES:
        seen = [r[name] for r in rows if r[name] is not None]
        counters[name + '_known_sum'] = sum(seen) if seen else None
    for name in ('captureMs', 'elapsed', 'dispatch', 'blocks'):
        values = sorted(r[name] for r in accepted)
        for q in (50, 95, 99):
            for label, size in (('offered', len(rows)), ('accepted', len(values))):
                i = math.ceil(size * q / 100)
                counters[f'{label}_{name}_p{q}'] = values[i - 1] if 0 < i <= len(values) else None
    return counters


def write(out, name, rows):
    with (out / (name + '.csv')).open('w', newline='') as f:
        csvout = csv.DictWriter(f, list(rows[0]), lineterminator='\n')
        csvout.writeheader()
        for row in rows:
            csvout.writerow({k: round(v, 3) if isinstance(v, float) else v for k, v in row.items()})


def main(args):
    require(duration(args.budget_ms) and args.budget_ms > 0)
    require(1 <= len(args.logs) <= 2 and (len(args.logs) == 1 or args.first == 'control'))
    if len(args.logs) == 2:
        require(not args.logs[0].samefile(args.logs[1]))
    labels = [args.first] if len(args.logs) == 1 else ['control', 'candidate']
    setups, all_rows, summaries, coverage = [], {}, [], []
    for label, path in zip(labels, args.logs):
        runs = attempts(path)
        index = args.attempt if label == 'control' else 1
        require(1 <= index <= len(runs) and (label == 'control' or len(runs) == 1))
        data = decode(runs[index-1])
        plan, setup, costs, slots, errors = data
        rows = all_rows[label] = list(cells(label, data))
        for scale in SCALES:
            item = setup.get(scale, {})
            setups.append(dict(arm=label, scale=scale, logged=int(bool(item)), failed=int(scale in errors),
                               prepared=int(item['prepared']) if item else None,
                               live=item.get('live'), setup_ms=item.get('elapsed')))
        use = {name: [r for r in rows if r['action'].endswith('-replay') == replay]
               for name, replay in [('changes', False), ('replays', True)]}
        use.update({str(s): [r for r in rows if r['scale'] == s] for s in SCALES})
        use.update({op: [r for r in rows if r['action'] == op] for op in OPS})
        for group, group_rows in {'all': rows, **use}.items():
            summaries.append(summary(label, group, group_rows, args.budget_ms))
        coverage.append(dict(arm=label, attempt=index, distinct=len(runs), plan=int(plan), setups=len(setup), exceptions=len(errors),
                             setup_ms_known=sum(r['elapsed'] for r in setup.values()) if setup else None,
                             planned=len(PLAN), slots=len(slots), costs=len(costs),
                             accepted=sum(r['accepted'] for r in rows),
                             complete=int(not errors and all(r['accepted'] for r in rows))))
    combined = [row for rows in all_rows.values() for row in rows]
    if len(labels) == 2:
        summaries.append(summary('joint-ledger', 'all', combined, args.budget_ms))
    args.out.mkdir(parents=True, exist_ok=False)
    for name, table in [('coverage', coverage), ('setup', setups), ('slots', combined), ('summary', summaries)]:
        write(args.out, name, table)
    if len(labels) == 2:
        pairs = []
        for a, b in zip(all_rows['control'], all_rows['candidate']):
            ok = bool(a['accepted'] and b['accepted'])
            pairs.append(dict(scale=a['scale'], action=a['action'], control=a['state'], candidate=b['state'],
                              both_accepted=int(ok), **{k + '_saved': a[k] - b[k] if ok else None for k in CHARGES}))
        write(args.out, 'pairs', pairs)
    print(f"planned={len(combined)} accepted={sum(r['accepted'] for r in combined)} "
          f"costed={sum(r['costed'] for r in combined)} complete_arms={sum(r['complete'] for r in coverage)}")
    return 0 if all(r['complete'] for r in coverage) else 1


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('logs', nargs='+', type=Path)
    parser.add_argument('--first', choices=['control', 'candidate'], default='control')
    parser.add_argument('--attempt', type=int, default=1, help='Control execution, starting at 1')
    parser.add_argument('--out', type=Path, required=True, help='New private output directory')
    parser.add_argument('--budget-ms', type=float, default=250, help='Illustrative original elapsed threshold')
    try:
        result = main(parser.parse_args())
    except (OSError, ValueError, OverflowError, KeyError, IndexError, TypeError, AttributeError):
        parser.exit(2, 'Unsupported, contradictory or unreadable input, or output directory already present.\n')
    raise SystemExit(result)
