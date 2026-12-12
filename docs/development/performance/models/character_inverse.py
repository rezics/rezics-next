"""Reduce one privately staged, serial W1 Character trial. Never copy identifiers into reports."""
import argparse
import csv
from hashlib import sha256
import json
from math import ceil, isfinite
from pathlib import Path

BASE_PIN = 'cdb3143d4867ffc8b3ab21f787aeaa5baf0f53b9'
# Exact full overlays and scheduled files. The first arm pair failed before
# activation. The combined offer has other work after the four isolated clones.
ISOLATED = '5b2b5e5cd73ab78b6ade9b238b0abcf7b175a08c800c16fa5d88ca97a5363bcb'
SELECTION = {
    'c3516446ac3dc220b179fd4f4746486dd821e5dfe48ac59c5ffa41a2ed4e15cc': ISOLATED,
    'ea5be2763f2e6184add39d99e25f069cc1ee50fb4e0d011768924b64fb2da603': ISOLATED,
    '10840dab39d1167ce3ae0f06e2b991da30690b0bb1fdd00e4854ec7179b38a61':
        'e832f5acdb4c2795314e803e19ac858c9bfe4aa3db166e51677aee9f10e4794f',
}
ROLES = ('1-control','2-grouped','3-grouped','4-control')
CELLS = [('guest', 'zh-Hant'), ('outsider', 'en'), ('guest', 'en'),
         ('outsider', 'zh-Hant'), ('member', 'zh-Hant'), ('member', 'en')]
SURFACES = ('direct', 'overview')
BASE = ['open', 'credit', 'first', 'discussion', 'collections', 'close']
PEERS = ['source', 'alternative', 'related']


def plan():
    for direction, order in [('forward', CELLS), ('reverse', list(reversed(CELLS))), ('withdrawn', CELLS)]:
        for viewer, language in order:
            for round_no in ([-1] if direction == 'withdrawn' else range(7)):
                for surface in SURFACES:
                    yield dict(viewer=viewer, language=language, direction=direction, round=round_no,
                               surface=surface, withdrawn=direction == 'withdrawn')


def number(x):
    return type(x) in (int, float) and isfinite(x) and x >= 0


def count(x):
    return type(x) is int and x >= 0


def save(folder, name, rows):
    if not rows:
        return
    with (folder / (name + '.csv')).open('x', newline='') as stream:
        writer = csv.DictWriter(stream, fieldnames=list(rows[0]), lineterminator='\n')
        writer.writeheader()
        writer.writerows(rows)


GROUP = ['first', *PEERS]
STAGES = ['entry', 'claimed', 'probe', 'used', 'closed']


def obj(v):
    return v if isinstance(v, dict) else {}


def n(v):
    return v if number(v) else None


def cpu(r):
    c = obj(r.get('cpu'))
    if all(number(c.get(k)) for k in ('user', 'system')):
        return c['user'] + c['system']


def elapsed(end, start):
    if number(end) and number(start) and end >= start:
        return end - start


def digest(path):
    return sha256(path.read_bytes()).hexdigest() if path.is_file() else None


def text(path):
    return path.read_text(errors='replace').strip() if path.is_file() else ''


def events(path):
    rows, bad = [], 0
    for line in text(path).splitlines():
        try:
            r = json.loads(line)
            if not isinstance(r, dict):
                raise ValueError
            rows.append(r)
        except ValueError:
            bad += 1
    return rows, bad


def sources(root):
    if not all((root / name).is_file() for name in ('revision', 'tests', 'change.diff')):
        return False
    return text(root / 'revision') == BASE_PIN and SELECTION.get(digest(root/'change.diff')) == digest(root/'tests')


def envelope(args, marks, malformed):
    root = args.root
    source_hash, receipt_hash = (digest(root / name) for name in ('change.diff', 'receipt.jsonl'))
    pinned = sources(root) and (not args.change_sha256 or args.change_sha256 == source_hash)
    entries, bad = events(root / 'receipt.jsonl')
    receipts = [obj(e.get('receipt')) for e in entries if 'receipt' in e]
    rec = receipts[0] if receipts else {}
    res = obj(rec.get('resources'))
    # Preserve the original receipt. If its sample field was null, accept only
    # the separately recovered and operator-validated receipt for this physical job.
    recovered = None
    if args.resources_sha256:
        path = root / 'recovered-resources.json'
        recovered = digest(path)
        if rec.get('resources', False) is not None or recovered != args.resources_sha256:
            raise ValueError('Recovery requires a pinned resource file and an empty original field')
        res = obj(json.loads(path.read_bytes()))
        if res.get('schema') != 1 or not res.get('supervisor') or not res.get('boot'):
            raise ValueError('Missing physical resource identity')
    valid = bool(not bad and len(receipts) == 1 and
                 (not args.receipt_sha256 or args.receipt_sha256 == receipt_hash) and
                 all(r.get('nonce') == 'unified-' + root.name for r in entries) and
                 rec.get('schema') == 1 and rec.get('run') and rec.get('run') == res.get('run') and
                 rec.get('host') and rec.get('host') == res.get('host') and
                 rec.get('exitCode') in (0, 1) and not rec.get('lifetimeFailure'))
    samples = res.get('samples')
    requests = [s for s in samples if obj(s).get('phase') == 'command'] if isinstance(samples, list) else []
    sampled = [s for s in requests if number(s.get('monoMs')) and number(s.get('usageUsec'))]
    times, uses = ([r[k] for r in sampled] for k in ('monoMs', 'usageUsec'))
    deltas = len(sampled) >= 2 and times == sorted(times) and uses == sorted(uses)
    peak = max((s['memoryPeakBytes'] for s in requests if number(s.get('memoryPeakBytes'))), default=None)
    wall = elapsed(res.get('terminalMonoMs'), res.get('commandStartedMonoMs'))
    expected = [(r, e) for r in ROLES for e in ('open', 'closed')]
    stamps = [m.get('at') for m in marks]
    ordered = (not malformed and [(m.get('tag'), m.get('event')) for m in marks] == expected and
               all(map(number, stamps)) and stamps == sorted(stamps))
    return dict(pinned=int(pinned), receipt_bound=int(valid), ordered=int(ordered),
                source_sha256=source_hash, receipt_sha256=receipt_hash, exit_code=n(rec.get('exitCode')),
                **({'resource_sha256': recovered} if recovered else {}),
                wall_ms=wall, samples=len(requests), missing_usage=len(requests)-len(sampled),
                sampled_ms=times[-1]-times[0] if deltas else None,
                sampled_cpu_us=uses[-1]-uses[0] if deltas else None, peak_bytes=peak,
                complete_cost=int(bool(wall and deltas and len(sampled) == len(requests) and peak)))


def read(folder, role, marks, children):
    grouped = role.endswith('-grouped')
    log, worker = folder / 'w1-inverse.jsonl', folder / 'worker.json'
    raw_events, bad = events(log)
    worker_rows, invalid = events(worker)
    bad += invalid + int(len(worker_rows) != 1)
    w = worker_rows[0] if worker_rows else {}
    issued, done, rows = {}, {}, []
    names = (['begin', 'ready'] + ['dispatch','complete'] * 168 + ['stop', 'withdrawn'] +
             ['dispatch','complete'] * 12 + ['after', 'end', 'receipt'])
    bad += int(names != [r.get('event') for r in raw_events])
    for event in raw_events:
        if event.get('event') not in ('dispatch','complete'):
            continue
        dest = issued if event['event'] == 'dispatch' else done
        slot = event.get('slot')
        if not count(slot) or slot >= 180 or slot in dest or slot != len(dest):
            bad += 1
        if count(slot) and slot < 180 and slot not in dest:
            dest[slot] = event

    def one(name):
        return next((r for r in raw_events if r.get('event') == name), {})

    receipt, end, first, ready = map(one, ('receipt', 'end', 'begin', 'ready'))
    stop, change, after = map(one, ('stop', 'withdrawn', 'after'))
    bad += int(first != dict(event='begin', tag=role, base=BASE_PIN[:13], grouped=grouped,
                             width=1, unrelated=64, primary=168, withdrawn=12))
    bad += int(not number(ready.get('setupMs')) or not count(ready.get('maintenance')))
    bad += int(receipt.get('clean') is not True or receipt.get('late') != 0 or receipt.get('overflow') is not False or
               cpu(receipt) is None or not all(number(receipt.get(k)) for k in ('totalMs','rssKiB','closeMs')))
    bad += int(end != dict(event='end', issued=180, completed=180, failed=0, unissued=0, unfinished=0))
    opening, closing = (next((m for m in marks if m.get('tag') == role and m.get('event') == name), {})
                        for name in ('open','closed'))
    sealed = (log.is_file() and worker.is_file() and digest(log) == closing.get('ledger') and
              digest(worker) == closing.get('worker'))
    at = [opening.get('at'), w.get('start'), w.get('finish'), stop.get('at'), closing.get('at')]
    shutdown = (all(map(number,at)) and at == sorted(at) and w.get('tag') == role and w.get('drained') is True and
                cpu(w) is not None and number(w.get('rssKiB')) and number(stop.get('stopMs')) and
                stop.get('stopped') is True and stop.get('beforeStop') == dict(healthy=True, stopped=False, exit=None) and
                stop.get('afterStop') == dict(healthy=True, stopped=True, exit=0))
    raw = [obj(e.get('raw')) for e in (stop,change,after)]
    witness = (stop.get('present') is True and change.get('consumed') is True and change.get('withdrawnStatus') == 200 and
               change.get('stale') is True and after.get('unchanged') is True and number(change.get('mutationMs')) and
               count(change.get('mutationCalls')) and change['mutationCalls'] > 0 and number(change.get('atMs')) and
               all(number(s.get('ms')) and count(s.get('calls')) and s['calls'] > 0 for s in raw))
    bad += int(not sealed) + int(not shutdown) + int(not witness)

    for slot, expected in enumerate(plan()):
        start, r = issued.get(slot, {}), done.get(slot, {})
        audit, wire = obj(r.get('audit')), obj(r.get('wire'))
        raw_spans = r.get('children')
        valid = isinstance(raw_spans,list) and len(raw_spans) <= 16 and all(isinstance(s,dict) for s in raw_spans)
        spans = raw_spans if valid else []
        caches = [start.get('before'),r.get('after')]
        cache_ok = all(isinstance(s,list) and len(s) == 3 and all(count(v) and v <= cap for v,cap in zip(s,(16,64,16)))
                       for s in caches)
        ms = n(r.get('ms'))
        status, calls = n(r.get('status')), n(r.get('calls'))
        cost = cpu({'cpu':r.get('charge')})
        ok = (valid and cache_ok and all(start.get(k) == v for k,v in expected.items()) and ms is not None
              and status == 200 and r.get('stage') == 'ok' and r.get('overflow') is False and r.get('late') == 0
              and all(r.get(k) is True for k in ('good','decoded','sessionOK','credentials','live'))
              and count(calls) and calls == r.get('tagged') and calls > 0 and cost is not None
              and audit.get('grouped') is grouped and (expected['round'] != 0 or caches[0] == [0,0,0]))
        valid = valid and all(
            number(s.get('offset')) and number(s.get('end')) and ms is not None and s['offset'] <= s['end'] <= ms
            and s.get('label') in [*BASE,*PEERS,'other'] and
            all(count(s.get(k)) for k in ('calls','ranges','probes','heads','status')) for s in spans)
        if not valid:
            ok, spans = False, []
        for i, s in enumerate(spans):
            children.append(dict(role=role, slot=slot, ordinal=i, **{k:s[k] for k in
                ('label','offset','end','calls','ranges','probes','heads','status')}))
        def track(labels, field):
            return sum(s[field] for s in spans if s['label'] in labels)
        tags = [s['label'] for s in spans if s['label'] != 'other']
        total_probes = sum(s['probes'] for s in spans)
        stages, mask = audit.get('stages'), n(audit.get('mask'))
        hit = (sorted(tags) == sorted(BASE) and stages == STAGES and mask == 15 and
               total_probes == track(['first'],'probes') == 1 and
               track(GROUP,'ranges') == track(['credit'],'ranges') == 1)
        plain = (sorted(tags) == sorted(BASE+PEERS) and not total_probes and
                 all(track([name],'ranges') == 1 for name in [*GROUP,'credit']) and mask == 0 and
                 stages == (['entry','claimed'] if grouped else ['entry']))
        advice = r.get('advice') if r.get('advice') in ('sign-in','allowed','denied','unavailable') else 'absent'
        if expected['surface'] == 'overview':
            ok &= all(s.get('status') == (403 if s['label'] == 'collections' else 200) for s in spans)
            ok &= (advice in ('allowed','sign-in','denied') and wire.get('entry') is True and
                   wire.get('closed') is True and wire.get('empty') == 15 and count(wire.get('fresh')) and
                   wire['fresh'] <= 15 and (wire['fresh'] == 15 or (expected['withdrawn'] and not hit)))
            ok &= (hit or (plain and expected['withdrawn'])) if grouped else plain
            if ok:
                head = next(s for s in spans if s['label'] == 'open')
                close = next(s for s in spans if s['label'] == 'close')
                middle = [s for s in spans if s['label'] in GROUP+['credit','discussion','collections']]
                ok &= all(head['end'] <= s['offset'] <= s['end'] <= close['offset'] for s in middle)
        else:
            ok &= (not spans and stages == [] and mask == 0 and advice == 'absent' and
                   wire == dict(empty=0,fresh=0,closed=False,entry=False))
        ok &= sum(s['calls'] for s in spans) <= (calls or 0)
        stage = r.get('stage')
        stage = stage if stage in ('ok','session','status','children','selection','proof','cost') else 'missing'
        steps = stages if isinstance(stages,list) and all(s in STAGES for s in stages) else []
        rows.append(dict(role=role,slot=slot,**expected,issued=int(slot in issued),complete=int(slot in done),
                         status=status,stage=stage,usable=int(ok),timely=int(ok and ms <= 100),hit=int(hit),
                         ms=ms,cpu_us=cost,calls=calls,tagged=n(r.get('tagged')),late=n(r.get('late')),
                         opening=track(['open'],'calls'),closing=track(['close'],'calls'),credit=track(['credit'],'calls'),
                         first=track(['first'],'calls'),peers=track(PEERS,'calls'),probes=total_probes,
                         ranges=track(GROUP,'ranges'),heads=track(GROUP,'heads'),discussion=track(['discussion'],'calls'),
                         collections=track(['collections'],'calls'),child_count=len(spans),advice=advice,
                         audit_order='/'.join(steps),mask=mask,empty=n(wire.get('empty')),fresh=n(wire.get('fresh')),
                         closure=int(wire.get('closed') is True),entry=int(wire.get('entry') is True),
                         session=int(r.get('sessionOK') is True),credentials=int(r.get('credentials') is True),
                         live=int(r.get('live') is True),before=sum(caches[0]) if cache_ok else None,
                         after=sum(caches[1]) if cache_ok else None))
    return rows, dict(role=role,bad=bad,sealed=int(sealed),stopped=int(shutdown),withdrawal=int(witness),
                      issued=len(issued),completed=len(done),unissued=180-len(issued),unfinished=len(set(issued)-set(done)),
                      usable=sum(r['usable'] for r in rows),reported_failures=n(end.get('failed')),
                      total_ms=n(receipt.get('totalMs')),setup_ms=n(ready.get('setupMs')),maintenance=n(ready.get('maintenance')),
                      stop_ms=n(stop.get('stopMs')),close_ms=n(receipt.get('closeMs')),late=n(receipt.get('late')),
                      app_cpu_us=cpu(receipt),rss_kib=n(receipt.get('rssKiB')),worker_cpu_us=cpu(w),
                      worker_ms=elapsed(w.get('finish'),w.get('start')),worker_rss_kib=n(w.get('rssKiB')),
                      mutation_ms=n(change.get('mutationMs')),mutation_calls=n(change.get('mutationCalls')),
                      raw_ms=sum(n(s.get('ms')) or 0 for s in raw),raw_calls=sum(n(s.get('calls')) or 0 for s in raw))


def percentile(values, fraction):
    if values:
        return round(sorted(values)[ceil(len(values)*fraction)-1],3)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('root',type=Path,help='one returned journey root including the artifacts directory')
    parser.add_argument('--out',type=Path,required=True)
    parser.add_argument('--receipt-sha256')
    parser.add_argument('--change-sha256')
    parser.add_argument('--resources-sha256', help='Optional verified recovery for the original host and run')
    args = parser.parse_args()
    args.out.mkdir(parents=True,exist_ok=False)
    artifacts = args.root / 'artifacts'
    marks,malformed = events(artifacts / 'w1-inverse-order.jsonl')
    launch = envelope(args,marks,malformed)
    save(args.out,'command',[launch])
    runs,tables,children = [],{},[]
    for role in ROLES:
        tables[role],receipt = read(artifacts / role,role,marks,children)
        runs.append(receipt)
    save(args.out,'runs',runs)
    save(args.out,'visits',[r for role in ROLES for r in tables[role]])
    save(args.out,'children',children)
    reject = (any(r['bad'] or r['usable'] != 180 for r in runs) or launch['exit_code'] != 0 or
              any(not launch[k] for k in ('pinned','ordered','receipt_bound','complete_cost')))
    report = []
    tables['control'] = tables[ROLES[0]]+tables[ROLES[3]]
    tables['grouped'] = tables[ROLES[1]]+tables[ROLES[2]]
    for order,a,b in [('AB',ROLES[0],ROLES[1]),('BA',ROLES[3],ROLES[2]),('pooled','control','grouped')]:
        for phase in ('all','cold','warm','withdrawn'):
            for actor in ('all','guest','signed','member','outsider'):
                for surface in SURFACES:
                    pairs = [(r,t) for r,t in zip(tables[a],tables[b]) if r['surface'] == surface
                             and (actor in ('all',r['viewer']) or (actor == 'signed' and r['viewer'] != 'guest'))
                             and (phase == 'all' and not r['withdrawn'] or
                                  phase == ('withdrawn' if r['withdrawn'] else 'cold' if not r['round'] else 'warm'))]
                    both = [(r,t) for r,t in pairs if r['usable'] and t['usable']]
                    advisory = sum(r['advice'] != t['advice'] for r,t in both)
                    delta = [t['ms']-r['ms'] for r,t in both]
                    totals = {}
                    for i,arm in enumerate(('control','grouped')):
                        arm_rows = [p[i] for p in pairs]
                        times = [r['ms'] for r in arm_rows if r['ms'] is not None]
                        fields = ('issued','complete','usable','timely','hit','calls','opening','closing','first',
                                  'peers','probes','ranges','heads','credit','discussion','collections','cpu_us')
                        totals.update({arm+'_'+k:sum(r[k] or 0 for r in arm_rows) for k in fields})
                        totals[arm+'_observed'] = len(times)
                        totals[arm+'_observed_ms'] = round(sum(times),3)
                        usable = [r['ms'] for r in arm_rows if r['usable']]
                        for p in (50, 95, 99):
                            totals[f'{arm}_p{p}_ms'] = percentile(times,p/100)
                            rank = ceil(len(arm_rows)*p/100)
                            totals[f'{arm}_offered_p{p}_ms'] = (
                                round(sorted(usable)[rank-1], 3) if 0 < rank <= len(usable) else None
                            )
                    forecast = totals['control_peers'] - len(both) if (
                        surface == 'overview' and len(both) == len(pairs) == totals['grouped_hit']
                    ) else None
                    observed = totals['control_calls'] - totals['grouped_calls'] if len(both) == len(pairs) else None
                    report.append(dict(expected_saving=forecast,actual_saving=observed,order=order,phase=phase,actor=actor,surface=surface,n=len(pairs),
                                       compared=len(both),advice_changes=advisory,delta_ms_p50=percentile(delta,.5),
                                       delta_ms_p95=percentile(delta,.95),
                                       cpu_us_delta=sum(t['cpu_us']-r['cpu_us'] for r,t in both),**totals))
                    reject |= bool(advisory)
    save(args.out,'pairs',report)
    if reject:
        raise SystemExit('Incomplete, failed or unsupported W1 comparison. Retain every row.')


if __name__ == '__main__':
    main()
