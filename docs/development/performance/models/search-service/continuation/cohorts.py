"""Offline bounds on previously issued, preferred continuation starts.

No service calls. Cohorts are lower bounds on the number of leaders, never inferred identities.
"""
from collections import Counter
from csv import DictWriter
import json
from pathlib import Path
import argparse

OUT = Path(__file__).resolve().parent
ARMS = {
    "pit-prices": ["low","middle","upper"],
    "factor-record": ["DS","candidate"],
    "summary-abba": ["control","control2"],
    "mix": ["candidate"],
    "processes": ["p1","p2","p4","p4r","p2r","p1r"],
    "role": ["writerA","writerB","writerBr","writerAr"],
}
WINDOWS = (0,2,5,10,20,40,80,160)
OPEN = "17846486713913488453"
CLOSE = "5749319145586304082"
HYDRATE = {
    "17901556790268926202", "13180394065555063794", "16582363547512935255",
    "16834094823479456594", "15762461883376086823", "4711705943955592236",
    "1598633486747307031", "3364440260957922130", "9376117590626869760",
    "7544918076512482204", "6960154227978538204",
}


def save(name, rows):
    with (OUT/(name+".csv")).open("w",newline="") as f:
        writer = DictWriter(f,fieldnames=list(rows[0]),lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def minimum_by_time(times, width):
    # Exact for a common maximum span with unknown identities. Round in favor of grouping.
    ordered = sorted(times)
    groups = i = 0
    while i < len(ordered):
        j = i + 1
        while j < min(len(ordered),i+8) and ordered[j] <= ordered[i] + width:
            j += 1
        groups += 1
        i = j
    return groups


def minimum_by_roster(capacities, n):
    covered = 0
    if not n:
        return 0
    for i,k in enumerate(sorted(capacities,reverse=True),1):
        covered += k
        if covered >= n:
            return i
    return None


def consume(family, arm, costs, bounds):
    path = CONTROL/(family+"-32c29d0")/"artifacts"/arm
    def read(name):
        return json.loads((path/(name+".json")).read_bytes())
    rep = read("report")
    native = read("stock-at-drain")
    nodes = ([n["files"]["request-work.json"] for n in read("all-listeners")]
             if (path/"all-listeners.json").exists() else [read("request-work")])
    start = rep["windowStartMs"]
    end = start + rep["durationSeconds"]*1000
    seats = [r["membersBeforeOpen"] for r in native for _ in range(r["retainedOpens"])]
    metrics = Counter()
    counts = Counter()
    by_listener = []
    for node in nodes:
        times = []
        for v in node["requests"]:
            if not (v["route"]=="search" and start<=v["at"]<end):
                continue
            normal = [p for p in v["permits"] if p[0]=="normal"]
            if not normal or normal[0][1]!="continuation":
                continue
            counts[v["status"]] += 1
            hold = sum(p[4] for p in normal)
            if v["status"]!=200:
                metrics["failed_hold"] += hold
                continue
            labels = {k:node["summaries"][int(k)] for k in v["sql"]}
            if CLOSE not in {s.split()[-1] for s in labels.values()}:
                counts["other_success"] += 1
                continue
            times.append(v["at"])
            metrics["normal"] += hold
            metrics["lease"] += v["leaseMs"]
            metrics["sql"] += v["queryMs"]
            for k,(n,ms,*_) in v["sql"].items():
                label = labels[k]
                sig = label.split()[-1]
                category = ("open" if sig==OPEN else "final" if sig==CLOSE else
                            "projection" if sig in HYDRATE else
                            "tx" if label.startswith(("BEGIN ","COMMIT ","SET ","ROLLBACK ")) else
                            "rest")
                metrics[category+"_ms"] += ms
                metrics[category+"_n"] += n
                metrics["statements"] += n
        by_listener.append(times)
    n = sum(map(len,by_listener))
    r = rep["bookJourney"]["searchSteps"]
    base = dict(arm=family+"/"+arm,listeners=len(nodes),first=r["first"]["valid"]["passes"],
                second=r["second"]["valid"]["passes"],linked=rep["operations"]["search"]["successful"],
                timely=rep["operations"]["search"]["successfulInWindow"],groups=len(seats),seats=sum(seats),
                preferred_ok=n,other200=counts["other_success"],preferred409=counts[409],
                preferred503=counts[503],fail_normal_s=round(metrics["failed_hold"]/1000,4))
    costs.append(dict(**base,**{key:round(metrics[key]/n,4) if n else None for key in
                      ("normal lease sql statements open_n open_ms final_n final_ms projection_n projection_ms "
                       "tx_n tx_ms rest_n rest_ms").split()}))
    roster = minimum_by_roster(seats,n)
    for window in WINDOWS:
        by_time = sum(minimum_by_time(times,window) for times in by_listener)
        floor = max(roster or 0,by_time)
        bounds.append(dict(arm=base["arm"],n=n,span_ms=window,time_groups=by_time,roster_groups=roster,
                           groups_floor=floor,max_members=round(n/floor,4) if n else None,
                           best_normal_slots_150=round(.15*122.029*floor/n,4) if n else None,
                           best_lease_slots_150=round(.15*113.866*floor/n,4) if n else None))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("control", type=Path, help="Directory of native 32c29d0 control archives")
    CONTROL = parser.parse_args().control
    costs,bounds = [],[]
    for family, arms in ARMS.items():
        for arm in arms:
            consume(family,arm,costs,bounds)
    save("retained",costs)
    save("bounds",bounds)
