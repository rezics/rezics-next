"""Offline pricing of the isolated J8 operator. No database, actor, request or SQL output."""
import argparse
import csv
import json
import math
from collections import defaultdict
from pathlib import Path

ARMS = ("siblings-first", "history-first", "erasure")
PLAN_FAMILIES = ("exact", "body", "private", "outline", "history")
PLAN_METRICS = ("rows", "scanned", "seq", "blocks", "reads", "temp", "planningMs", "executionMs")
SQL = ("calls", "publicBodies", "privateBodies", "exact", "live", "children", "history")
WORK = ("elapsedMs", "cpuMs", "applicationSql", "authSql", "diagnosticSql", "writes",
        "pages", "replays", "found", "deletionMs", "dispositionMs", "siblings", "revisions")


def schedule():
    # Independent schedule. G, R and W refer to visit roles. '+' creates, '*' writes, '-' must conceal.
    slots, bounds = [], []

    def add(items):
        for item in items.split():
            actor, tag = item[0], item[1:]
            method = "POST" if tag[0] in "+*" else "GET"
            expected = {"+": 201, "-": 404}.get(tag[0], 200)
            slots.append(dict(n=len(slots)+1, arm=arm, stage=stage, step=tag.lstrip("+-*"), method=method,
                              viewer=dict(G="guest", R="reader", W="writer")[actor], expected=expected))

    def boundary(kind):
        bounds.append(dict(arm=arm, stage=stage, kind=kind, after=len(slots)))

    for arm in ARMS:
        stage = "entry"
        add("""W+create-character Gpublic-before Wopen-character W+create-writer-book W+parent W+analysis
               W+sibling-1 W*revision-2 Wpreview-writer W*publish-writer Rselect-citation-target
               R+create-reader-book R+personal-note R+citation Rpreview-reader R*publish-reader""")
        if arm == "erasure":
            stage = "erasure-entry"
            add("""W+former Wpreview-writer W*publish-writer W*withdraw-former G-former-before
                   Rbefore Gcitation-before Wread-head Rread-personal""")
            stage = "erasure"
            boundary("erase")
            for viewer in "GR":
                add(" ".join(viewer+t for t in ("retained", "retained-citation", "-draft-exact",
                                                 "-private-sibling", "-former-after")))
            add("R-foreign-head Rread-personal")
            continue
        axis = [64, 128, 512, 4096]
        cells = ([(s, 128) for s in axis] + [(4096, 4096)] if arm == ARMS[0] else [(128, r) for r in axis])
        s, r = 1, 2
        for siblings, revisions in cells:
            label = f"s{siblings}-r{revisions}"
            stage = label + "-prepare"
            boundary("seed")
            if siblings > s:
                add("W+append")
            if revisions > r:
                add("W*revision-2")
            s, r = siblings, revisions
            boundary("cardinality")
            for rep in range(4):
                stage = label + "-p" + str(rep)
                if not rep:
                    add("Gpublic-subject Windex-writer Rindex-reader Wread-tail R-foreign-tail G-old-private")
                add("Woutline Whistory Wread-head")
                if not rep:
                    add("Rread-personal R-foreign-head W-foreign-personal R-draft-exact G-private-sibling Glive")
                for viewer in "GR":
                    for order in ("AB", "BA") if arm == ARMS[0] else ("BA", "AB"):
                        add(" ".join(viewer+order+("-plain" if op == "A" else "-citing") for op in order))
            stage = label + "-cost"
            boundary("plans")
        stage = "withdrawal"
        add("""Rbefore W*withdraw R-after Gprojected-citation G-anonymous-exact G-anonymous-live
               Wread-head Rread-personal Gpublic-subject""")
    return slots, bounds


def require(ok):
    if not ok:
        raise ValueError("Inconsistent J8 offer. Keep it as an unqualified result.")


def num(value):
    if type(value) in (int, float) and 0 <= value < 10**13:
        return value
    return None


def q(xs, p):
    return sorted(xs)[math.ceil(len(xs)*p/100)-1] if xs else None


def write(out, name, rows):
    with (out / (name+".csv")).open("w", encoding="utf8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(rows[0]), lineterminator="\n")
        writer.writeheader()
        for r in rows:
            writer.writerow({k: round(v, 3) if type(v) is float else v for k,v in r.items()})


def fixed(data, key, expected):
    actual = data.get(key, [])
    require(isinstance(actual, list) and len(actual) <= len(expected))
    for i, item in enumerate(expected):
        got = actual[i] if i < len(actual) else {**item, "state":"unissued"}
        require(isinstance(got, dict) and all(got.get(k) == v for k,v in item.items()))
        require(got.get("state") in ("unissued","correct","failed"))
        yield item, got


def reduce(data, out):
    require(data.get("version") == 2)
    schedule_rows, tasks = schedule()
    points, jobs, plans = [], [], []
    for expected, raw in fixed(data, "slots", schedule_rows):
        slot = {**expected, "state":raw["state"]}
        slot.update({k:num(raw.get(k)) for k in ("status","issueMs","elapsedMs","cpuMs","inBytes","outBytes","authSql")})
        slot.update({k:num(raw.get("sql",{}).get(k)) for k in SQL})
        slot["private"] = int(raw.get("noStore") is True)
        slot["issued"] = int(slot["state"] != "unissued")
        slot["correct"] = int(slot["state"] == "correct" and slot["status"] == slot["expected"])
        slot["timely"] = int(slot["correct"] and slot["elapsedMs"] is not None and slot["elapsedMs"] <= 250)
        if slot["correct"]:
            require(all(slot[k] is not None for k in (*SQL,"issueMs","elapsedMs","cpuMs","authSql","outBytes")))
        points.append(slot)
    for expected, raw in fixed(data, "boundaries", tasks):
        item = {**expected, "state":raw["state"], "dispositionComplete":int(raw.get("complete") is True) if expected["kind"] == "erase" else None}
        item.update({k:num(raw.get(k)) for k in WORK})
        if expected["kind"] in ("cardinality","plans") and item["state"] == "correct":
            require(item["stage"].startswith(f"s{item['siblings']}-r{item['revisions']}-"))
        if expected["kind"] == "erase" and item["state"] == "correct":
            require(item["dispositionComplete"] == 1 and item["replays"] == 1 and 3 <= item["pages"] <= 65)
        jobs.append(item)
        if item["kind"] != "plans":
            continue
        samples = raw.get("probes",[])
        require(isinstance(samples,list) and len(samples) <= len(PLAN_FAMILIES))
        for i, family in enumerate(PLAN_FAMILIES):
            sample = samples[i] if i < len(samples) else {}
            require(not sample or sample.get("family") == family)
            plan = dict(arm=item["arm"], stage=item["stage"], family=family)
            plan.update({k:num(sample.get(k)) for k in PLAN_METRICS})
            if item["state"] == "correct":
                require(all(plan[k] is not None for k in PLAN_METRICS))
            plans.append(plan)

    groups, pairs, events = defaultdict(list), defaultdict(dict), defaultdict(dict)
    for row in points:
        arm, stage, step, viewer = (row[k] for k in ("arm","stage","step","viewer"))
        groups["all","all","all","all","all"].append(row)
        cell, mark, rep = stage.rpartition("-p")
        if mark and rep in ("0","1","2","3"):
            role = "calibration" if rep == "0" else "steady"
            order, pair, kind = step.partition("-")
            paired = bool(pair and order in ("AB","BA"))
            if paired:
                pairs[arm,cell,rep,viewer,order][kind] = row
            family = kind if paired else step
            groups[arm,cell,role,viewer,family].append(row)
            groups[arm,cell,role,"all","all"].append(row)
        else:
            groups[arm,stage,"all","all","all"].append(row)
            if stage in ("withdrawal","erasure","erasure-entry"):
                events[arm][step,viewer] = row
    stats = []
    for key, entries in groups.items():
        offered = len(entries)
        issued = sum(r["issued"] for r in entries)
        correct = sum(r["correct"] for r in entries)
        summary = dict(zip(("arm","stage","pass","viewer","operation"),key))
        summary.update(planned=offered, issued=issued, unissued=offered-issued, failed=issued-correct,
                       correct=correct, timely=sum(r["timely"] for r in entries),
                       hidden=sum(r["correct"] and r["expected"] == 404 for r in entries))
        for field in ("cpuMs","inBytes","outBytes","authSql",*SQL):
            summary[field] = sum(r[field] or 0 for r in entries)
        latencies = [r["elapsedMs"] for r in entries if r["issued"] and r["elapsedMs"] is not None]
        ok = [r["elapsedMs"] for r in entries if r["correct"]]
        summary["timed"] = len(latencies)
        for p in (50,95,99):
            summary[f"issued_p{p}"] = q(latencies,p)
            summary[f"offered_p{p}"] = q(ok+[math.inf]*(offered-correct),p)
            if summary[f"offered_p{p}"] == math.inf:
                summary[f"offered_p{p}"] = None
        stats.append(summary)
    comparisons = []
    for key, pair in pairs.items():
        plain, citing = pair["plain"], pair["citing"]
        valid = bool(plain["correct"] and citing["correct"])
        priced = dict(zip(("arm","cell","pass","viewer","order"),key))
        priced.update(complete=int(valid), plainMs=plain["elapsedMs"], citingMs=citing["elapsedMs"])
        for k in ("elapsedMs","cpuMs","calls","outBytes","exact","publicBodies"):
            priced["delta_"+k] = citing[k]-plain[k] if valid else None
        priced["sameBodyCost"] = int(valid and plain["publicBodies"] == citing["publicBodies"] == 1)
        priced["exactChecks"] = int(valid and priced["delta_exact"] == 2)
        comparisons.append(priced)
    transitions = []
    for arm in ARMS[:2]:
        issued = events[arm]
        withdraw = issued["withdraw","writer"]
        for step, viewer in (("after","reader"),("projected-citation","guest"),("anonymous-exact","guest"),
                             ("anonymous-live","guest"),("read-head","writer"),("read-personal","reader")):
            point = issued[step,viewer]
            gap = None
            if withdraw["correct"] and point["correct"]:
                gap = point["issueMs"]+point["elapsedMs"]-withdraw["issueMs"]-withdraw["elapsedMs"]
                require(gap >= 0)
            transitions.append(dict(arm=arm,step=step,viewer=viewer,expected=point["expected"],ackToStopMs=gap))
    totals = {k:num(data.get(k)) for k in ("setupMs","endMs","totalMs","applicationSql","authSql","workerSql","diagnosticSql")}
    totals.update(planned=len(points), issued=stats[0]["issued"], correct=stats[0]["correct"],
                  timely=stats[0]["timely"], concealments=stats[0]["hidden"], plannedTasks=len(jobs),
                  completeTasks=sum(r["state"]=="correct" for r in jobs),
                  completedPairs=sum(r["complete"] for r in comparisons),
                  completeProbes=sum(r["rows"] is not None for r in plans))
    for total,field in (("applicationSql","calls"),("authSql","authSql"),("diagnosticSql",None)):
        counted = sum((r[field] or 0) for r in points) if field else 0
        counted += sum(r[total] or 0 for r in jobs)
        totals["outside_"+total] = None if totals[total] is None else totals[total]-counted
    totals["foregroundMs"] = sum(r["elapsedMs"] or 0 for r in points)
    for p in (50, 95, 99):
        premiums = [r["delta_elapsedMs"] for r in comparisons if r["complete"]]
        totals[f"citationPremium_p{p}"] = q(premiums, p) if premiums else None
    totals["closed"] = int(data.get("finished") is True and data.get("closed") is True and data.get("phase")=="finished")
    totals["qualifiedEvidence"] = int(totals["closed"] and totals["correct"]==602 and totals["completeTasks"]==28
      and totals["completedPairs"]==144 and totals["concealments"]==68 and totals["completeProbes"]==45
      and all(pair["sameBodyCost"] and pair["exactChecks"] for pair in comparisons)
      and totals["workerSql"] is not None and totals["workerSql"] > 0 and totals["outside_diagnosticSql"] == 1
      and all(totals["outside_"+k] is not None and totals["outside_"+k] >= 0 for k in ("applicationSql","authSql")))
    out.mkdir(parents=True,exist_ok=True)
    for name, records in (("totals",[totals]),("slots",points),("groups",stats),("pairs",comparisons),
                          ("preparation",jobs),("plans",plans),("withdrawal",transitions)):
        write(out, "notebook_"+name, records)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("ledger",type=Path)
    parser.add_argument("out",type=Path)
    args = parser.parse_args()
    reduce(json.loads(args.ledger.read_text()),args.out)
