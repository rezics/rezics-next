"""Price the paired, post-window J8 plans alongside the original notebook_growth.py tables."""
import argparse
import csv
import json
from pathlib import Path

SIZES = (64, 128, 512, 4096)
CELLS = {"siblings-first": [(n,128) for n in SIZES]+[(4096,4096)],
         "history-first": [(128,n) for n in SIZES]}
FAMILIES = ("outline","body")
RELATIONS = ("placement", "document", "revision", "publication", "selection")
FIELDS = ("rows", "blocks", "reads", "temp", "planning", "execution", "joinRemoved", "sortRows")
SCAN = ("loops","rows","filtered","seq","pkLoops","keyLoops","hits","reads","searches")


def require(x):
    if not x:
        raise ValueError("Inconsistent J8 comparison receipt")


def number(x):
    if type(x) in (int, float) and 0 <= x < 10**13:
        return x
    return None


def output(path, rows):
    with path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=rows[0], lineterminator="\n")
        writer.writeheader()
        for row in rows:
            writer.writerow({k: round(v,4) if type(v) is float else v for k,v in row.items()})


def score(data, out):
    planned = [(arm,s,r) for arm, group in CELLS.items() for s,r in group]
    costs = {}
    for b in data.get("boundaries",[]):
        if b["kind"] != "plans":
            continue
        key = (b["arm"],b["stage"])
        require(key not in costs and key in {(a,f"s{s}-r{r}-cost") for a,s,r in planned})
        costs[key] = b
    poses, scans, deltas = [], [], []
    for arm,s,r in planned:
        cell = costs.get((arm,f"s{s}-r{r}-cost"),{})
        cases = cell.get("comparisons",[])
        require(isinstance(cases,list) and len(cases) <= 8)
        i = 0
        for family in ("body","outline"):
            for repeat in (0,1):
                reverse = (arm=="history-first") != (repeat==1)
                sequence = ("point","original") if reverse else ("original","point")
                pair = {}
                for order,variant in enumerate(sequence):
                    c = cases[i] if i < len(cases) else {}
                    i += 1
                    require(not c or (c["family"], c["variant"], c["pass"], c["order"]) ==
                            (family,variant,repeat,order))
                    key = dict(arm=arm,siblings=s,revisions=r,family=family,repeat=repeat,
                               order=order,variant=variant)
                    measured = c.get("metrics",{})
                    total = {k:number(measured.get(k)) for k in FIELDS}
                    relations = measured.get("scans",[])
                    require(not c or len(relations)==5)
                    valid = bool(c) and all(v is not None for v in total.values())
                    examined = 0
                    revision = {}
                    for j,name in enumerate(RELATIONS):
                        scan = relations[j] if relations else {}
                        stats = {k:number(scan.get(k)) for k in SCAN}
                        valid &= all(v is not None for v in stats.values())
                        examined += (stats["rows"] or 0)+(stats["filtered"] or 0)
                        scans.append({**key,"relation":name,**stats})
                        if name=="revision":
                            revision = stats
                    expected = 1 if family=="body" else min(129,s+1)
                    valid &= total["rows"] == expected
                    event = dict(**key, observed=int(bool(c)), complete=int(valid and cell.get("state")=="correct"),
                                 **total, scanned=examined if valid else None,
                                 revisionLoops=revision["loops"], revisionKeyLoops=revision["keyLoops"],
                                 revisionRows=revision["rows"], revisionFiltered=revision["filtered"])
                    poses.append(event)
                    pair[variant] = event
                a, b = pair["original"], pair["point"]
                complete = a["complete"] and b["complete"]
                diff = dict(arm=arm,siblings=s,revisions=r,family=family,repeat=repeat,
                            first=sequence[0],complete=complete)
                for k in ("blocks","scanned","execution","planning","joinRemoved","revisionLoops","revisionRows"):
                    diff["saved_"+k] = a[k]-b[k] if complete else None
                deltas.append(diff)
    output(out/"notebook_comparisons.csv",poses)
    output(out/"notebook_scans.csv",scans)
    output(out/"notebook_deltas.csv",deltas)


def compare_writes(before, after, out):
    with before.open() as old, after.open() as new:
        original, current = list(csv.DictReader(old)), list(csv.DictReader(new))
    require(len(original)==len(current)==602)
    rows = []
    for slot,(a,b) in enumerate(zip(original,current),1):
        require(a["n"]==b["n"]==str(slot) and all(a[k]==b[k] for k in ("arm","stage","method","step","viewer","expected")))
        if a["method"]!="POST":
            continue
        line = dict(n=slot,success=int(a["correct"]==b["correct"]=="1"))
        for field in ("calls","authSql","inBytes","outBytes","cpuMs","elapsedMs"):
            for name,source in (("before",a),("after",b)):
                v = source[field]
                line[name+"_"+field] = number(float(v)) if v else None
        rows.append(line)
    require(len(rows)==49)
    output(out/"notebook_writes.csv",rows)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("ledger", type=Path)
    p.add_argument("out", type=Path)
    p.add_argument("--baseline-slots",type=Path)
    args = p.parse_args()
    args.out.mkdir(parents=True,exist_ok=True)
    data = json.loads(args.ledger.read_text())
    require(data.get("version")==2)
    score(data, args.out)
    if args.baseline_slots:
        compare_writes(args.baseline_slots, args.out/"notebook_slots.csv", args.out)

