"""Reduce one returned two-fixture journey. Never print input lines, IDs, data, SQL or object keys."""
import argparse
from collections import Counter, defaultdict
import csv
import json
import math
from pathlib import Path
import sys

from character_children import digest
from character_overview import BASE, BUDGET, STAGES, visits as character_visits

HEADS = "53050bb97e9c27b853744bac520f712d0d1ed5e9"
ENTRY = "0dfe6e4891d483888c83631eb0d4d37a9c9170c2"
ARCHIVE_SHA = "430e69781a2ac0e9263cdbfa63af7d43517f0313fd73e8e66efb68afafa9ed15"
SLOT_SHA = "b00d2e83637f7d3bd3a94e43abde1e15f39db34b33bf05f165f6a2048a3ee9d3"
VERSION = "entry-paired-1"
MODES = ("baseline", "joint")
BUDGET = 100


def w1():
    slots = [dict(id=i, **slot) for i, slot in enumerate(character_visits(STAGES)) if slot["width"] == 1]
    if len(slots) != 504 or digest(slots) != SLOT_SHA:
        raise ValueError("Different Character offer")
    for slot in slots:
        # Every arm/round/language/viewer swaps first treatment in the reverse traversal.
        swap = (slot["round"] + int(slot["direction"] == "reverse") +
                int(slot["language"] == "en") + int(slot["viewer"] == "member") +
                int(slot["arm"] == "candidate")) % 2
        modes = ("direct",) if slot["route"] == "direct" else MODES[::1-2*swap]
        for turn, mode in enumerate(modes):
            yield dict(slot, turn=turn, mode=mode)

def w2():
    serial = 0
    for phase in ("accepted", "selected"):
        for ordinal in range(9):
            for repeat in range(2):
                rev = (repeat + ordinal + (phase == "selected")) % 2
                for language in ("zh-Hant", "en")[::1-2*rev]:
                    for viewer in ("guest", "signed")[::1-2*rev]:
                        ba = (rev + 1 + (language == "en") + (viewer == "guest")) % 2
                        swap = (repeat + (ordinal // 2) + (language == "en") + (phase == "selected")) % 2
                        for turn, mode in enumerate(MODES[::1-2*swap]):
                            for position, arm in enumerate(("reference", "combined")[::1-2*ba]):
                                serial += 1
                                yield dict(id=serial,phase=phase,width=8,ordinal=ordinal,surface="page",
                                           language=language,viewer=viewer,repeat=repeat,pinned=ordinal%4==2,
                                           position=position,arm=arm,mode=mode,turn=turn)


SOURCE = ("partition", "epoch", "position")
PLACE = ("kind", "id", "title", "headRevisionId")
FIELDS = (
    "context.kind", "context.subject.id", "context.subject.label.language", "context.subject.label.value",
    "entry.state", "entry.request.subjectId", "entry.request.placeId", "entry.request.kind",
    "entry.actions.createThread", "entry.policy.revision", "entry.policy.title",
    "threads", "next", "reactionsAsOf", "reviewQuery", "reviewTotal",
    *("context.place." + name for name in PLACE),
    *("entry.observations.place." + name for name in PLACE),
    *(prefix + "." + name for prefix in ("context.subject.source", "entry.observations.subject",
      "entry.observations.policy.initial", "entry.observations.policy.final",
      "entry.observations.access.initial[]", "entry.observations.access.final[]") for name in SOURCE),
    *("entry.policy.community." + name for name in (
      "realmId", "contextId", "name", "description", "join.membership", "join.action",
      "members.state", "members.count", "members.version", "avatar.state", "avatar.value",
      "banner.state", "banner.value", "rules.state", "rules.value")),
)

def vocabulary():
    names = {"unclassified", "body", "metadata", "nonDiscussion"}
    for name in FIELDS:
        parts = name.split(".")
        for i in range(1, len(parts)+1):
            prefix = ".".join(parts[:i])
            names.add(prefix)
            if prefix.endswith("[]"):
                names.add(prefix[:-2])
                names.add(prefix[:-2] + ".length")
    return names


MARK = dict(archive=ARCHIVE_SHA, base=BASE, heads=HEADS, policy=ENTRY, version=VERSION)
FIELDS = vocabulary()
STATES = ("current","concealed","unavailable","absent")
ADVICE = ("sign-in","allowed","denied","unavailable","absent")

def number(x):
    return type(x) in (int,float) and math.isfinite(x) and x>=0

def count(n):
    return n if type(n) is int and n>=0 else 0

def tag(x, names):
    return x if isinstance(x,str) and x in names else "unknown"

def obj(x):
    return x if isinstance(x,dict) else {}

def quantiles(rows, key):
    a = sorted(r[key] for r in rows if r.get(key) is not None)
    return {key+"_p"+str(q):round(a[math.ceil(q*len(a)/100)-1],3) if a else "" for q in (50,95,99)}

def load(path):
    events=[]
    errors=0
    if path.is_file():
        with path.open("rb") as f:
            for line in f:
                try:
                    event=json.loads(line)
                    if not isinstance(event,dict): raise ValueError()
                    events.append(event)
                except (ValueError,UnicodeError):
                    errors+=1
    return events,errors

def binned(rows, keys):
    groups=defaultdict(list)
    for r in rows: groups[tuple(r[k] for k in keys)].append(r)
    for group, members in sorted(groups.items()):
        yield dict(zip(keys,group)),members

def read_fixture(folder, name, plan):
    one = name=="W1"
    file="w1-matched.jsonl" if one else "w2-context.jsonl"
    events,bad=load(folder/file)
    opening="begin" if one else "plan"
    heads=[e for e in events if e.get("event")==opening]
    ends=[e for e in events if e.get("event")=="end"]
    head=heads[0] if heads else {}
    end=ends[0] if ends else {}
    schema=(len(heads)==1 and head.get("entryDesign")==MARK and head.get("offered")==len(plan)
            and head.get("budgetMs")==BUDGET)
    if one:
        schema &= head.get("plan")==SLOT_SHA and head.get("background")==64 and head.get("base")==BASE
    else:
        schema &= head.get("widths")==[8] and head.get("surfaces")==["page"] and head.get("sweeps")==2
    key=lambda e:(e.get("id"),e.get("mode"),e.get("turn"))
    slots={key(e):e for e in plan}
    sent,done={},{}
    ready=[]
    abnormal=0
    active=None
    for e in events:
        kind=e.get("event")
        if kind not in ("dispatch","complete" if one else "read"): continue
        k=key(e)
        if type(k[0]) is not int or type(k[1]) is not str or type(k[2]) is not int or k not in slots:
            bad+=1
            continue
        if not one and any(e.get(n)!=v for n,v in slots[k].items()): bad+=1
        if kind=="dispatch":
            if active is not None or k in sent: abnormal+=1
            active=k
            sent[k]=e
            ready.append(k)
        else:
            if active!=k or k in done: abnormal+=1
            active=None
            done.setdefault(k,e)
    ordered=ready==list(slots)[:len(ready)]
    totals=Counter()
    rows=[]
    for k,slot in slots.items():
        e=done.get(k,{})
        proof=obj(e.get("proof"))
        direct=one and slot["route"]=="direct"
        realm=not one and slot["ordinal"]!=0
        scope="credits" if direct else "realm" if realm else "global"
        signed=slot["viewer"]!="guest"
        closed="scoped_collection_unavailable" if realm else "closed_global_collection"
        got=k in done
        dispatched=k in sent
        fell=got and e.get("correct") is not True
        raw=e.get("elapsedMs" if one else "ms")
        ms=raw if number(raw) else None
        calls=obj(e.get("sql")).get("calls") if one else e.get("sql")
        outside=e.get("outside")
        late=e.get("lateCalls" if one else "late")
        pool=e.get("poolCalls" if one else "calls")
        priced=all(type(v) is int and v>=0 for v in (calls,outside,late,pool)) and calls+outside+late==pool
        cpu=e.get("cpuMs")
        if one:
            cpu=((e["userUs"]+e["systemUs"])/1000 if number(e.get("userUs")) and number(e.get("systemUs")) else None)
        known=e.get("known")==closed
        nested=e.get("nested")==([200]*7+[503 if realm else 403])
        valid=got and dispatched and not fell and ms is not None
        if one:
            valid &= (e.get("status")==200 and e.get("decoded") is True and e.get("selection")==0 and
                      (direct or (nested and known and e.get("shape") is True)))
            priced &= e.get("costOK") is True
        else:
            valid &= (nested and known and e.get("lists")==5 and e.get("same") is True and
                      e.get("exact") is (slot["position"]==0 or realm) and
                      e.get("changed") is (slot["phase"]=="selected" and not slot["pinned"]))
            priced &= e.get("accounted") is True
        bound=(proof.get("bound") is True and proof.get("dispatches")==1 and proof.get("overflow") is False and
               proof.get("joint") is (slot["mode"]=="joint") and proof.get("realm") is realm and
               proof.get("signed") is signed)
        s=proof.get("subject")
        b=proof.get("board")
        cuts=all(isinstance(a,list) and len(a)==2 and all(isinstance(i,dict) for i in a) for a in (s,b))
        if not cuts: s,b=[{},{}],[{},{}]
        advisory=tag(proof.get("advice"),ADVICE)
        low,high=proof.get("lowerMs"),proof.get("upperMs")
        snapshots=(cuts and all(all(x.get(n)==1 for n in ("begin","commit","snapshot","reference","returned"))
                                 for x in s) and number(low) and number(high) and low<=high)
        matched=slot["mode"]=="joint"
        extra=int(realm or not matched)
        sources=(cuts and proof.get("policy")==1 and proof.get("extra")==extra*2 and
                 all(x.get("extras")==extra and x.get("extraCalls")==extra*5 and count(x.get("chains"))>=2 and
                     all(x.get(n)==1 for n in ("opened","authorized","exact","observed")) for x in b))
        joined=sum(count(x.get("joined")) for x in s)
        fresh=(bound and snapshots and sources and proof.get("fresh") is True and proof.get("exactWire") is True
               and proof.get("native")==proof.get("status")==200 and proof.get("confirmed") is True
               and proof.get("comparisons")==1 and proof.get("first")==proof.get("final")=="current"
               and (advisory in ("allowed","denied","unavailable") if signed else advisory=="sign-in")
               and joined<=(2 if matched else 0))
        clean=valid and priced and outside==late==0 and (direct or fresh)
        comparable=clean and (one or not slot["turn"] or e.get("crossSame") is True)
        row=dict(journey=name,scope=scope,mode=slot["mode"],arm=slot["arm"],turn=slot["turn"],
                 direction=slot["direction"] if one else ("AB" if (slot["arm"]=="reference")== (slot["position"]==0) else "BA"),
                 viewer=slot["viewer"],language=slot["language"],
                 phase=slot["bodies"] if one else slot["phase"],
                 edition="global" if not realm else "pinned" if slot["pinned"] else "inherited",
                 issued=dispatched,received=got,unfinished=dispatched and not got,unissued=not dispatched,failed=fell,
                 native_ok=got and not fell,valid=valid,clean=clean,comparable=comparable,within=bool(comparable and ms<=BUDGET),
                 over=ms is not None and ms>BUDGET,late_ok=bool(comparable and ms>BUDGET),
                 ms=ms,cpu=cpu if number(cpu) else None,sql=count(calls),outside=count(outside),late_calls=count(late),
                 missing_price=got and not priced,missing_clock=got and ms is None,missing_cpu=got and not number(cpu),
                 closed=known and not direct,dispatch_bound=bound,fresh=fresh,source_pair=sources,
                 subject_pair=snapshots,compared=proof.get("comparisons")==1,joined=joined,
                 discussion_calls=count(proof.get("calls")),discussion_ms=proof.get("ms") if number(proof.get("ms")) else None,
                 discussion_503=proof.get("native")==503,position=proof.get("position") is True,
                 other=proof.get("other") is True,position_only=proof.get("position") is True and proof.get("other") is False,
                 lower_ms=low if snapshots else None,upper_ms=high if snapshots else None,
                 changes=not one and e.get("changed") is True,policy=count(proof.get("policy")),
                 extras=count(proof.get("extra")),extra_sql=count(proof.get("extraSql"))+sum(count(x.get("extraCalls")) for x in b),
                 initial=tag(proof.get("first"),STATES),final=tag(proof.get("final"),STATES),advice=advisory,
                 primary=not one and slot["position"]==1,paired=not one and slot["turn"]==1,
                 cross_same=e.get("crossSame") is True,cross_missing=e.get("crossSame") is None,
                 arm_fields=e.get("armFields"),mode_fields=e.get("modeFields"),
                 pair=slot["id"] if one else (slot["phase"],slot["ordinal"],slot["repeat"],slot["language"],slot["viewer"],slot["arm"]))
        for i,label in enumerate(("initial_","final_")):
            for field in ("begin","commit","snapshot","reference","returned","joined"): row[label+field]=count(s[i].get(field))
            for field in ("opened","chains","authorized","extras","extraCalls","exact","observed"): row[label+field]=count(b[i].get(field))
        rows.append(row)
        totals.update(dict(failed=fell,original_sql=count(calls)+count(outside)+count(late),fresh=fresh))
    obs=obj(end.get("observed"))
    complete=(schema and len(ends)==1 and ordered and not bad and not abnormal and
              end.get("issued")==len(sent)==len(done)==len(plan) and end.get("failed")==totals["failed"]
              and (not one or (end.get("unissued")==0 and end.get("finished")==len(done))) and
              obs.get("calls")==totals["original_sql"] and obs.get("late")==obs.get("outside")==0)
    run=dict(journey=name,planned=len(plan),issued=len(sent),received=len(done),schema=int(schema),errors=bad,
             sequence_errors=abnormal,order=int(ordered),end=len(ends),passed=sum(e.get("event")=="passed" for e in events),
             ledger_complete=int(complete),failed=totals["failed"],reported_unproved=count(end.get("unproved")),
             reported_different=count(end.get("different")),pool=count(obs.get("calls")),
             outside=count(obs.get("outside")),late_calls=count(obs.get("late")))
    return run,rows


BASE_KEYS=("journey","scope","mode")
FULL_KEYS=BASE_KEYS+("arm","direction","phase","edition","viewer","language","turn")
WORK=("dispatch_bound","subject_pair","source_pair","fresh","joined","compared","policy","extras","extra_sql",
      "discussion_calls","discussion_503","position","position_only","other")
VISIT=("issued","unissued","received","unfinished","failed","native_ok","valid","clean","comparable","within","over","late_ok",
       "missing_clock","missing_price","missing_cpu","sql","outside","late_calls","closed","changes")
CUTS=tuple(prefix+field for prefix in ("initial_","final_") for field in
           ("begin","snapshot","reference","returned","commit","joined",
            "opened","chains","authorized","extras","extraCalls","exact","observed"))

def sums(rows, fields):
    return {k:sum(r[k] for r in rows) for k in fields}

def visits(rows,keys):
    for group,a in binned(rows,keys):
        result=dict(group,planned=len(a),**sums(a,VISIT+WORK))
        result["miss"]=len(a)-result["within"]
        result["cpu_ms"]=round(sum(r["cpu"] or 0 for r in a),3)
        # Successful latencies alone do not price a visit. Retain the all-response
        # clock and charge failed, changed or absent proof after the last valid response.
        useful = sorted(r["ms"] for r in a if r["comparable"])
        for q in (50, 95, 99):
            n = math.ceil(len(a)*q/100)
            result["useful_p"+str(q)] = round(useful[n-1], 3) if n <= len(useful) else ""
        result.update(quantiles(a,"ms"))
        result.update(quantiles(a,"lower_ms"))
        result.update(quantiles(a,"upper_ms"))
        result.update(quantiles(a,"discussion_ms"))
        yield result

def cuts(pages):
    for group,a in binned(pages,BASE_KEYS+("arm","direction","initial","final","advice")):
        yield dict(group,pages=len(a),**sums(a,WORK+CUTS))

def pairs(pages):
    pair_rows=[]
    pairs=defaultdict(dict)
    for r in pages: pairs[(r["journey"],r["pair"])][r["mode"]]=r
    keys=("journey","scope","first_mode")
    for sides in pairs.values():
        a,b=sides["baseline"],sides["joint"]
        last=b if b["turn"] else a
        pair={k:a[k] for k in keys[:-1]}
        pair["first_mode"]="baseline" if not a["turn"] else "joint"
        comparable=a["clean"] and b["clean"]
        equal=a["journey"]=="W1" or last["cross_same"]
        pair.update(both=comparable,used=comparable and equal,
                    cross_different=a["journey"]=="W2" and not last["cross_missing"] and not equal,
                    cross_missing=a["journey"]=="W2" and last["cross_missing"],
                    only_base=a["within"] and not b["within"],only_joint=b["within"] and not a["within"],
                    both_timely=a["within"] and b["within"],both_miss=not a["within"] and not b["within"])
        if pair["used"]:
            pair.update(delta_ms=b["ms"]-a["ms"],saved_sql=a["sql"]-b["sql"],
                        predicted=a["extra_sql"]-b["extra_sql"]+b["joined"]-a["joined"],
                        delta_discussion=b["discussion_calls"]-a["discussion_calls"],
                        faster=b["ms"]<a["ms"], delta_low=b["lower_ms"]-a["upper_ms"],
                        delta_high=b["upper_ms"]-a["lower_ms"], shorter=b["upper_ms"]<a["lower_ms"],
                        longer=b["lower_ms"]>a["upper_ms"])
        pair_rows.append(pair)
    for group,a in binned(pair_rows,keys):
        kept=[p for p in a if p["used"]]
        yield dict(group,pairs=len(a),**sums(a,("both","used","cross_different","cross_missing",
             "both_timely","only_base","only_joint","both_miss")),
             **sums(kept,("saved_sql","predicted","delta_discussion","faster","shorter","longer")),
             **quantiles(kept,"delta_ms"),**quantiles(kept,"delta_low"),**quantiles(kept,"delta_high"))

def comparison(rows):
    totals=Counter()
    for r in rows:
        if r["journey"]!="W2": continue
        for target,column,eligible in (("receiver","arm_fields","primary"),("entry","mode_fields","paired")):
            if not r[eligible]: continue
            fields=r[column]
            if not isinstance(fields,list): fields=["uncompared"]
            elif not fields: fields=["equal"]
            else: fields=set(tag(x,FIELDS) for x in fields)
            for field in fields:
                totals[(target,r["scope"],r["mode"],r["arm"],r["direction"],r["phase"],r["edition"],field)]+=1
    for keys,n in sorted(totals.items()):
        yield dict(zip(("comparison","scope","second_mode","arm","direction","phase","edition","field"),keys),pairs=n)


def terminal(rows, folder):
    windows = json.loads((folder / "w1-terminal.json").read_text())
    for joint in (False, True):
        window, = (w for w in windows if w["joint"] is joint)
        mode = "joint" if joint else "baseline"
        crossed = sum(r["position_only"] for r in rows if r["journey"] == "W1" and r["mode"] == mode)
        names = ("comparisons", "positions", "terminals", "eligible", "only_eligible", "mixed", "unsupported")
        if (window["comparisons"] != crossed or not all(type(window[k]) is int and window[k]>=0 for k in names)
                or not window["only_eligible"] <= window["eligible"] <= window["terminals"] <= window["positions"]
                or window["only_eligible"] + window["mixed"] > crossed):
            raise ValueError("Cannot attribute a missed discussion to a delivery")
        yield dict(mode=mode, **{k: window[k] for k in names})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("artifacts", type=Path)
    parser.add_argument("--table", choices=("ledger", "visits", "pairs", "fields", "terminal", "evidence"),
                        default="visits")
    args = parser.parse_args()
    ledger, rows = [], []
    for name, plan in (("W1", w1), ("W2", w2)):
        run, part = read_fixture(args.artifacts, name, list(plan()))
        ledger.append(run)
        rows.extend(part)
    pages = [r for r in rows if r["scope"] != "credits"]
    selected = {
        "ledger": ledger, "visits": visits(rows, BASE_KEYS), "pairs": pairs(pages),
        "fields": comparison(rows), "terminal": terminal(rows, args.artifacts), "evidence": cuts(pages),
    }
    output = list(selected[args.table])
    writer = csv.DictWriter(sys.stdout, list(output[0]), lineterminator="\n")
    writer.writeheader()
    writer.writerows(output)
    if not all(r["ledger_complete"] for r in ledger):
        raise SystemExit("Incomplete offer, proof or accounting. Keep all original requests open.")


if __name__ == "__main__":
    main()
