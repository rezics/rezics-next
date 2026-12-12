"""Reduce the returned W1 position ABBA. Output is aggregate-only, including losses."""
import argparse
from collections import Counter
import csv
from hashlib import sha256
import json
from pathlib import Path

import character_budget
import character_entries as prior
from character_entries import BASE, count, number, obj

CHANGE = '80bf55da7d6dfaac6e4e63cca1b2c403687c1e88'
ARCHIVE = 'e7e5b28288644f0224083441729a3022c1e99c4dc09fc64288cb267dcc7eae6f'
OVERLAY = 'c515deda59d60ee8b9a0e987be91662603a7bcf3e2fe1ef631721be3f55be2c2'
CONFIRM_REVISION = '9ede6d0dfd7bdf0e1e876e2d80a4e8e25c7e0f25'
CONFIRM_PATCH = 'd20d5b7fee6b8e38f4847eacdd47a8aa19579418ffe9f11354a72b1a155f94ab'
TAGS = ('1-control', '2-inline', '3-inline', '4-control')
FILES = ['test/community/w1-position-' + tag + '.test.ts' for tag in TAGS]
FILES.append('test/performance/credit-routes-price.test.ts')
MODES=('direct','baseline','joint')
TERMS=('comparisons','positions','terminals','eligible','only_eligible','mixed',
       'paired_positions','paired_windows','unsupported')
METER=('opened','callbacks','markers','delegated','checked','inserted','missed','errors',
       'sqlMs','sqlMaxMs','commandsMs','commits','paired','plain','repairs',
       'replayed','aborted','mismatched','sql40001','sql40P01')
AUDIT=('inspected','unique_keys','verified','waiting','invalid')
INPUTS=('w1-matched.jsonl','w1-terminal.json','w1-writers.json','worker.json')
TERMINAL='com.rezics.semantic.erasure.locator-advanced.v1'

def text(path):
    return path.read_text().strip() if path.is_file() else ''

def read(path):
    try: return json.loads(text(path))
    except (ValueError,UnicodeError): return None

def n(x):
    return x if number(x) else None

def span(end,start):
    return round(end-start,3) if number(end) and number(start) and end>=start else None

def cpu(r):
    c=obj(r.get('cpu'))
    if number(c.get('user')) and number(c.get('system')):
        return round((c['user']+c['system'])/1000,3)

def save(folder,name,rows):
    rows=list(rows)
    with (folder/(name+'.csv')).open('x',newline='') as dst:
        writer=csv.DictWriter(dst, fieldnames=list(rows[0]), lineterminator='\n')
        writer.writeheader()
        writer.writerows({k:round(v,3) if type(v) is float else v for k,v in r.items()} for r in rows)


def digest(path):
    return sha256(path.read_bytes()).hexdigest() if path.is_file() else None


def source(root, expected, empty=False):
    selection = FILES[:-1] + ['test/content/subject-threads-context.test.ts'] if empty else FILES
    patch = CONFIRM_PATCH if empty else OVERLAY
    pinned = (text(root/'revision') == BASE and text(root/'tests').splitlines() == selection
              and digest(root/'change.diff') == patch)
    items, bad = prior.load(root/'receipt.jsonl')
    receipts = [obj(i['receipt']) for i in items if 'receipt' in i]
    receipt = receipts[0] if len(receipts) == 1 else {}
    resources = obj(receipt.get('resources'))
    checksum = bool(expected and digest(root/'receipt.jsonl') == expected)
    present = (not bad and receipt.get('schema') == 1 and receipt.get('exitCode') in (0, 1)
               and not receipt.get('lifetimeFailure')
               and all(r.get('nonce') == 'unified-' + root.name for r in items))
    bound = bool(pinned and present and (not expected or checksum) and receipt.get('run')
                 and receipt['run'] == resources.get('run') and receipt.get('host') == resources.get('host'))
    return dict(pinned=int(pinned), ordered=int(chronology(root/'artifacts')),
                wrapper_present=int(present), resources_present=int(bool(resources)),
                receipt_bound=int(bound), external_checksum=int(checksum), exit_code=n(receipt.get('exitCode')))


def chronology(path):
    events,bad=prior.load(path/'sequence.jsonl')
    wanted=[(tag,e) for tag in TAGS for e in ('open','closed')]
    stamps=[e.get('at') for e in events]
    return (not bad and [(r.get('arm'),r.get('event')) for r in events]==wanted and
            all(map(number,stamps)) and stamps==sorted(stamps))


def meter(folder,tag,empty=False):
    worker=obj(read(folder/'worker.json'))
    audit=obj(worker.get('proof'))
    counts=obj(worker.get('counts'))
    inline=empty or tag.endswith('inline')
    total=Counter()
    rows=[]
    ok=(worker.get('clean') is True and worker.get('arm')==tag and worker.get('drained') is True and
        worker.get('overflow') is False and worker.get('auditCalls')==1 and number(worker.get('auditMs')))
    for role in ('present','removed'):
        raw=obj(counts.get(role))
        fields={k:n(raw.get(k)) for k in METER}
        c={k:v or 0 for k,v in fields.items()}
        total.update(c)
        ok &= (all(v is not None and (k.endswith('Ms') or type(v) is int) for k,v in fields.items()) and
               c['opened']==c['commits']+c['replayed']+c['aborted'] and c['callbacks']>=c['commits'] and
               c['commits']==c['paired']+c['plain']+c['repairs'] and
               c['checked']==c['inserted']+c['missed']+c['errors'] and c['paired']<=c['inserted'] and
               c['markers']<=c['callbacks'] and c['markers']>=c['plain']+c['paired'] and
               c['sql40001']+c['sql40P01']<=c['errors'] and c['mismatched']==0 and
               (c['checked']+c['delegated']==c['markers'] if inline else c['checked']==c['delegated']==c['paired']==0))
        rows.append(dict(clone=tag,delta=role,**fields,
                         additional_callbacks=max(0,c['callbacks']-c['opened']) if raw else None,
                         returned_without_confirmed_pair=c['inserted']-c['paired'] if raw else None))
    selected=total['paired']+total['plain']
    ok &= (all(type(audit.get(k)) is int and audit[k]>=0 for k in AUDIT) and
           audit.get('inspected')==audit.get('unique_keys')==selected and
           audit.get('verified')==total['paired'] and audit.get('invalid')==0 and
           (not inline or total['checked']>0))
    return rows,dict(worker_proof=int(ok),aborted=total['aborted'] if counts else None,
        checked=total['checked'] if counts else None,inserted=total['inserted'] if counts else None,
        paired_commits=total['paired'] if counts else None,probes_ms=round(total['sqlMs'],3) if counts else None,
        **{"audit_"+k:n(audit.get(k)) for k in AUDIT},audit_calls=n(worker.get('auditCalls')),audit_ms=n(worker.get('auditMs')),
        worker_ms=span(worker.get('ended'),worker.get('boot')),worker_cpu_ms=cpu(worker),
        worker_rss_kib=n(worker.get('rssKiB')))


def windows(folder,tag,rows,empty=False):
    raw=read(folder/'w1-terminal.json')
    families=read(folder/'w1-writers.json')
    ok=isinstance(raw,list) and isinstance(families,list)
    results={}
    totals=Counter()
    for item in raw if isinstance(raw,list) else []:
        p=obj(item)
        joint=p.get('joint')
        if type(joint) is not bool or joint in results or any(type(p.get(k)) is not int or p[k]<0 for k in TERMS):
            ok=False
            continue
        results[joint]={k:p[k] for k in TERMS}
        totals.update(results[joint])
    residue=Counter()
    seen=set()
    families_by_name = {
        TERMINAL: 'locator',
        'com.rezics.semantic.subject_page.dependencies_changed.v1': 'forward',
        'com.rezics.semantic.subject_page.work_committed.v1': 'work',
    }
    for item in families if isinstance(families,list) else []:
        p=obj(item)
        name=p.get('type')
        if (type(name) is not str or name in seen or name=='[no-retained-envelope]' or
            any(type(p.get(k)) is not int or p[k]<0 for k in ('positions','comparisons','events'))):
            ok=False
            continue
        seen.add(name)
        group = families_by_name.get(name)
        if not group or not 0 < p['comparisons'] <= p['positions'] == p['events']:
            ok = False
        else:
            residue[group + '_positions'] = p['positions']
            residue[group + '_windows'] = p['comparisons']
        residue['events']+=p['events']
        if name==TERMINAL: residue['terminals']+=p['events']
    output=[]
    for joint in (False,True):
        mode='joint' if joint else 'baseline'
        group=[r for r in rows if r['mode']==mode]
        changes=sum(r['position_only'] for r in group)
        c=results.get(joint,dict.fromkeys(TERMS,0))
        match=(c['comparisons']==changes and c['positions']>=changes and
               c['only_eligible']+c['mixed']<=c['eligible']<=c['terminals']<=c['positions'] and
               c['paired_windows']<=c['paired_positions']<=c['positions']-c['terminals'] and
               c['paired_windows']<=changes and bool(c['paired_windows'])==bool(c['paired_positions']) and
               c['unsupported']==0 and (joint in results)==bool(changes) and
               (empty or tag.endswith('inline') or c['paired_positions']==0))
        ok &= match
        output.append(dict(clone=tag,mode=mode,position_only=changes,
                           **{k:(v if isinstance(raw,list) else None) for k,v in c.items()},matched=int(match)))
    ok &= (residue['events']==totals['positions']+totals['paired_positions'] and
           residue['terminals']==totals['terminals']+totals['paired_positions'])
    # Each verified pair has one Work and one locator. Checkpoint and relay Work may
    # stand alone. The census has no singleton subtype or join to the worker audit.
    k, w, f, t, p = (totals['comparisons'], residue['work_windows'], residue['forward_windows'],
                     residue['locator_windows'], totals['paired_windows'])
    lo = max(0, k - w - f)
    hi = min(k - max(w, f), t - p, totals['terminals'])
    singles = residue['work_positions'] - totals['paired_positions']
    ok &= (0 <= p <= min(t, w) and max(w, f, t) <= k <= t + w + f - p and lo <= hi
           and 0 <= w - p <= singles and 0 <= t - p <= totals['terminals']
           and totals['positions'] == totals['terminals'] + residue['work_positions'] + residue['forward_positions'])
    for r in output:
        r['census_ok'] = int(ok)
    summary = dict(clone=tag, census_ok=int(ok), **{k:totals[k] for k in TERMS},
                   **{family+'_'+kind:residue[family+'_'+kind] for family in ('locator','work','forward')
                      for kind in ('positions','windows')},
                   standalone_only_min=lo if ok else None, standalone_only_max=hi if ok else None)
    if empty:
        summary.update(untyped_single_work=singles if ok else None,
                       work_windows_without_pair=w-p if ok else None,
                       all_crossing_work_paired=int(singles == 0) if ok and residue['work_positions'] else None)
    return output, summary


def certified_refresh(proof, enabled):
    capture = obj(proof.get('range'))
    flags = ('empty', 'chosen', 'exactRange', 'stillEmpty', 'ordered', 'current',
             'revision', 'advanced', 'committed', 'recorded')
    return (enabled and capture.get('attempts') == 2 and all(capture.get(k) is True for k in flags)
            and proof.get('position') is True and proof.get('other') is False
            and proof.get('fresh') is True and proof.get('exactWire') is True
            and proof.get('status') == proof.get('native') == 200
            and proof.get('realm') is False and proof.get('comparisons') == 1
            and proof.get('advice') in ('allowed', 'denied', 'sign-in'))


def fixture(folder,tag,plan,empty=False):
    enabled = empty and tag.endswith('inline')
    raw,bad=prior.load(folder/'w1-matched.jsonl')
    get=lambda event: next((r for r in raw if r.get('event')==event),{})
    head,end=get('begin'),get('end')
    seeded,ready,issued=get('seeded'),get('ready'),get('issued')
    bound=(head.get('position')==dict(tag=tag,base=BASE,candidate=CHANGE,archive=ARCHIVE) and
           seeded.get('works')==64 and seeded.get('anchors')==1 and ready.get('width')==issued.get('width')==1)
    if empty:
        bound &= head.get('proofDesign') == dict(revision=CONFIRM_REVISION, inlineReceiver=True, reprove=enabled)
    run,rows=prior.read_fixture(folder,'W1',plan)
    report=obj(read(folder/'receipt.json'))
    worker=obj(read(folder/'worker.json'))
    birth,started,boot,stopped,ended_at=(report.get('birth'),head.get('started'),worker.get('boot'),
                                       worker.get('ended'),report.get('ended'))
    complete_lifetime=(all(map(number,(birth,started,boot,stopped,ended_at,ready.get('atMs'),end.get('atMs'))))
        and birth<=started<=boot<=started+ready['atMs']+2 and started+end['atMs']<=stopped+2<=ended_at+2)
    safe=(report.get('arm')==tag and report.get('clean') is True and
          all(digest(folder/file) and obj(report.get('files')).get(file)==digest(folder/file) for file in INPUTS))
    events=[r for r in raw if r.get('event')=='complete']
    missing=0
    ended=ready.get('atMs',0)
    leaked=0
    for event in events:
        endms,startms=event.get('endedMs'),event.get('startedMs')
        duration=span(endms,startms)
        if (duration is None or not number(ended) or startms<ended or not number(event.get('elapsedMs')) or
            abs(duration-event['elapsedMs'])>0.001): missing+=1
        ended=endms
        proof=obj(event.get('proof'))
        if (proof.get('position') or proof.get('other')) and (event.get('correct') or proof.get('native')==200):
            leaked+=int(not certified_refresh(proof, enabled))
    charges=sum(r['missing_cpu']+r['missing_price']+r['missing_clock'] for r in rows)
    ok=(safe and bound and complete_lifetime and run['ledger_complete'] and not bad and not missing and
        end.get('phase')=='assertions' and not charges and not leaked and
        run['passed']==int(not any(end.get(k) for k in ('failed','mismatched','pricingErrors','unproved'))))
    # Labels come from the immutable plan or a closed vocabulary, never from a response.
    by_slot = {(e.get('id'),e.get('mode'),e.get('turn')):e for e in events}
    unproved = 0
    for r in rows:
        e = by_slot.get((r['pair'],r['mode'],r['turn']),{})
        p = obj(e.get('proof'))
        page = r['scope']=='global'
        if empty:
            f = obj(p.get('range'))
            recovered = certified_refresh(p, enabled)
            exact = f.get('attempts') == (2 if recovered else 1) and f.get('recorded') is True
            safe_page = exact and (recovered or (not r['position'] and not r['other']))
            if page and r['clean'] and not safe_page:
                ok = False
                r.update(fresh=False,clean=False,comparable=False,within=False,over=True)
            if enabled and page:
                r['spans'] = character_budget.price(e, r['ms'])
            r.update(raw_empty=f.get('empty') is True, selected_range=f.get('chosen') is True,
                     range_reads=count(f.get('attempts')), confirmed_again=f.get('committed') is True,
                     exact_second=f.get('exactRange') is True, session_recorded=f.get('recorded') is True,
                     recovered=recovered and r['clean'], recovered_timely=recovered and r['within'])
        if page and r['received'] and (not e.get('shape') or not p.get('fresh')):
            unproved += 1
        state = ('unissued' if r['unissued'] else 'unfinished' if r['unfinished'] else
                 'timely' if r['within'] else 'late' if r['clean'] else
                 'position' if (r['position_only'] and r['discussion_503'] and p.get('status') == 503
                                and r['compared'] and r['failed']) else
                 'entry_withheld' if (page and r['valid'] and r['initial']=='current'
                                      and r['final']=='unavailable' and r['source_pair'] and r['subject_pair']
                                      and r['dispatch_bound'] and p.get('confirmed') is True and r['compared']
                                      and not r['other'] and not r['position']
                                      and p.get('native')==p.get('status')==200) else 'other')
        children = obj(e.get('diagnostic')).get('children',[])
        work = Counter()
        for c in children:
            label = c.get('descriptor')
            key = ('related' if label in ('links.side','links.source','links.alternative','links.related')
                   else 'credit' if label=='links.credit' else label
                   if label in ('subject','discussion','collections') else 'unknown')
            work[key] += count(c.get('calls'))
        r.update(treatment=tag.split('-')[1], clone=tag, state=state, outer_ok=e.get('status')==200,
                 cohort='guest' if r['viewer']=='guest' else 'signed',
                 subject_sql=work['subject'], credit_sql=work['credit'], related_sql=work['related'],
                 collection_sql=work['collections'], other_child_sql=work['unknown'],
                 unassigned_sql=r['sql']-sum(work.values()) if page else 0,
                 wire_ok=p.get('exactWire') is True, confirmed=p.get('confirmed') is True,
                 withheld=state=='entry_withheld', position_loss=state=='position',
                 discussion_faults=sum(len(c.get('faults',[])) for c in children if c.get('descriptor')=='discussion'),
                 still_over=bool(page and r['clean'] and r['discussion_ms'] is not None
                                 and r['ms']-r['discussion_ms'] > prior.BUDGET))
        if enabled:
            r['treatment']='reprove'
        if page and (work['discussion'] != r['discussion_calls'] or r['unassigned_sql'] < 0):
            ok = False
    ok &= (end.get('unproved') == unproved and end.get('pricingErrors') == end.get('mismatched') == 0)
    return dict(clone=tag,**run,receipt=int(safe),tagged=int(bound),worker_spans=int(complete_lifetime),
                clock_errors=missing,price_gaps=charges,
                unsafe=leaked,selection_changes=n(end.get('mismatched')),w1_ms=n(end.get('atMs')),
                warmup_ms=n(ready.get('atMs')),visit_ms=span(issued.get('atMs'),ready.get('atMs')),
                maintenance=n(ready.get('maintenance')),teardown_ms=n(report.get('closeMs')),
                driver_ms=n(report.get('durationMs')),app_cpu_ms=cpu(report),app_rss_kib=n(report.get('rssKiB')),
                charge_ok=int(ok)),rows

def compare(a,b):
    for mode in MODES:
        pairs=[(x,y) for x,y in zip(a,b) if x['mode']==mode]
        left,right=zip(*pairs)
        matched=[y['ms']-x['ms'] for x,y in pairs if x['clean'] and y['clean']]
        yield dict(mode=mode,offered=len(pairs),
             control_unissued=sum(r['unissued']+r['unfinished'] for r in left),
             inline_unissued=sum(r['unissued']+r['unfinished'] for r in right),
             control_only_clean=sum(x['clean'] and not y['clean'] for x,y in pairs),
             inline_only_clean=sum(y['clean'] and not x['clean'] for x,y in pairs),
             **{key+'_change':sum(r[key] for r in right)-sum(r[key] for r in left)
                for key in ('failed','position_only','other','withheld','clean','within','sql')},
             both_clean=len(matched),clean_delta_sum_ms=round(sum(matched),3) if matched else None,
             clean_improved=sum(d<0 for d in matched),
             **prior.quantiles([{'delta_ms':v} for v in matched],'delta_ms'))


def distributions(rows, empty=False):
    pages = [r for r in rows if r['scope']=='global']
    for batch, keys in ((rows,('clone','mode')), (rows,('treatment','mode')),
                        (pages,('treatment',)), (pages,('treatment','direction')),
                        (pages,('treatment','viewer')), (pages,('treatment','phase')),
                        (pages,('treatment','arm')),
                        *([(pages,('treatment','arm','phase'))] if empty else []),
                        (pages,('treatment','viewer','phase')),
                        (pages,('treatment','arm','mode')), (pages,('treatment','arm','mode','cohort','phase'))):
        for k, group in prior.binned(batch,keys):
            labels = dict.fromkeys(('treatment','clone','mode','direction','viewer','phase','arm','cohort'),'all')
            labels.update(treatment=group[0]['treatment'],mode='overview')
            labels.update(k)
            summary, = prior.visits(group,())
            extra = prior.sums(group, ('outer_ok','position_loss','withheld','still_over','subject_sql','credit_sql',
                                       'related_sql','collection_sql','other_child_sql','unassigned_sql'))
            yield dict(**labels, **summary, **extra)


def causes(rows):
    for labels, group in prior.binned([r for r in rows if r['scope']=='global'],
            ('clone','mode','state','initial','final','advice')):
        yield dict(**labels, pages=len(group),
                   members=sum(r['viewer']=='member' for r in group), reference=sum(r['arm']=='reference' for r in group),
                   **prior.sums(group,('outer_ok','valid','fresh','clean','within','over','closed',
                                       'discussion_503','position_only','other','subject_pair','source_pair',
                                       'compared','confirmed','wire_ok','discussion_faults',
                                       'sql','discussion_calls','policy','extras','extra_sql','joined')),
                   cpu_ms=sum(r['cpu'] or 0 for r in group),
                   elapsed_ms=sum(r['ms'] or 0 for r in group),
                   discussion_ms=sum(r['discussion_ms'] or 0 for r in group),
                   **prior.quantiles(group,'lower_ms'), **prior.quantiles(group,'upper_ms'))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root',type=Path)
    parser.add_argument('--receipt-sha256',help='Independent receipt-file checksum, if retained')
    parser.add_argument('--out',type=Path,required=True)
    parser.add_argument('--empty',action='store_true',help='constant inline receiver, ABBA empty-range proof')
    args = parser.parse_args()
    plan = list(prior.w1())
    root, out = args.root,args.out
    transport = source(root,args.receipt_sha256,args.empty)
    runs, probes, terms, writers, pairs = [], [], [], [], []
    groups = {}
    for tag in TAGS:
        folder = root/'artifacts'/tag
        run, rows = fixture(folder,tag,plan,args.empty)
        groups[tag] = rows
        roles, worker = meter(folder,tag,args.empty)
        by_mode, all_modes = windows(folder,tag,rows,args.empty)
        runs.append(dict(**run,**worker,census_ok=all_modes['census_ok']))
        probes.extend(roles)
        terms.extend(by_mode)
        writers.append(all_modes)
    for i,j in [(0,1),(3,2)]:
        for row in compare(groups[TAGS[i]],groups[TAGS[j]]):
            pairs.append(dict(order='AB' if i==0 else 'BA',control=TAGS[i],inline=TAGS[j],**row))
    rows = [r for tag in TAGS for r in groups[tag]]
    transport['arms_complete'] = int(all(
        r['charge_ok'] and r['worker_proof'] and r['census_ok'] and not r['aborted'] and
        r['driver_ms'] and r['visit_ms'] and r['worker_ms'] and r['app_cpu_ms'] and r['worker_cpu_ms']
        for r in runs))
    transport['assertions_passed'] = sum(r['passed']==1 for r in runs)
    out.mkdir(parents=True,exist_ok=False)
    for name,table in [('receipt',[transport]),('runs',runs),('probes',probes),('windows',terms),
                       ('writers',writers),('visits',distributions(rows,args.empty)),('losses',causes(rows)),('pairs',pairs)]:
        save(out,('empty_' if args.empty else 'position_')+name,table)
    if args.empty:
        pages=[r for r in rows if r['scope']=='global']
        confirmed = [r for r in pages if r['treatment'] == 'reprove']
        save(out, 'empty_budget', character_budget.budgets(confirmed))
        save(out, 'empty_frontier', character_budget.frontier(confirmed))
        fields=('raw_empty','selected_range','range_reads','confirmed_again','exact_second','session_recorded',
                'position','position_only','other','recovered','recovered_timely','clean','within','sql')
        save(out,'empty_proofs',(dict(**labels,planned=len(group),**prior.sums(group,fields))
                                 for labels,group in prior.binned(pages,('treatment','clone','mode','cohort'))))
    if not (transport['ordered'] and transport['receipt_bound'] and transport['arms_complete']
            and transport['assertions_passed']==4 and transport['exit_code']==0):
        print('Diagnostic only. Retain losses and inspect the wrapper, arm proofs and assertions.')
        return 1
    return 0


if __name__=='__main__':
    try:
        raise SystemExit(main())
    except (ValueError, KeyError, TypeError, ArithmeticError, AttributeError, IndexError, OSError):
        raise SystemExit('Incomplete input or unusable output directory. No input records printed.') from None
