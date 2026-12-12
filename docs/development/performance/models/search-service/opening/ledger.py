"""Existing request labels and elapsed exposures only. Never emits requests, tokens or identities."""
from collections import Counter, defaultdict
import argparse
import csv
import json
from math import ceil
from pathlib import Path
from statistics import mean

HERE = Path(__file__).resolve().parent
END = {"7598306838461199949", "14955360004987017063"}
CLAIM = "17166042277732523540"
PARTS = {
    "viewer": "987228409498523463 18130805723212659624 715271139226620783 9825186620748494845",
    "population": "17267435095605846393 7488275456224773278 16528757134829281893 17333685750727002709 6979055732027625031",
    "attach": "17803017393769632770",
    "PIT_START": CLAIM + " 7964385137340917620 17910205633128160576",
    "coverage": "3766696437555210650 15747881559791727188 7598306838461199949 14955360004987017063 8336442574852985182 15697056300908432075 15021961699814419525 9863882256529264392 2637574524233774026 2014573549638236602",
    "mapping": "4634301434377716543",
    "candidate": "17901556790268926202 13180394065555063794 16582363547512935255 15762461883376086823",
    "card": "16834094823479456594 4711705943955592236 1598633486747307031 3364440260957922130 9376117590626869760 7544918076512482204 6960154227978538204",
}
LABEL = {k: group for group, values in PARTS.items() for k in values.split()}
CASES = [("pit-prices", "low", "low"), ("factor-record", "candidate", "full"),
         ("summary-abba", "control", "full"), ("summary-abba", "control2", "full"),
         *(("role", key, "roles") for key in ("writerA", "writerB", "writerBr", "writerAr"))]


def save(name, rows):
    with (HERE / (name + ".csv")).open("w", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=rows[0], lineterminator="\n")
        writer.writeheader()
        for row in rows:
            writer.writerow({k: round(v, 4) if isinstance(v, float) else v for k, v in row.items()})


def pct(xs, f):
    return sorted(xs)[ceil(len(xs)*f)-1]


def summarize(xs):
    return dict(n=len(xs), minimum=min(xs), p05=pct(xs, .05), median=pct(xs, .5),
                mean=mean(xs), p95=pct(xs, .95), p99=pct(xs, .99))


def collect(control):
    spent, spans, outcomes, roster = defaultdict(list), defaultdict(list), defaultdict(list), []
    walls = defaultdict(list)
    for family, case, label in CASES:
        path = control / (family + "-32c29d0") / "artifacts" / case
        report = json.loads((path / "report.json").read_bytes())
        trace = json.loads((path / "request-work.json").read_bytes())
        stock = json.loads((path / "stock-at-drain.json").read_bytes())
        left = report["windowStartMs"]
        right = left + report["durationSeconds"] * 1000
        all_rows = [r for r in trace["requests"] if r["route"] == "search"]
        starts = Counter(r["at"] for r in all_rows)
        stages = defaultdict(list)
        for at, surface, offset, name, state, *_ in trace.get("serving", []):
            if surface == "discovery":
                stages[at].append((name, state, offset))
        saved = sum(row["retainedOpens"] for row in stock)
        seats = sum(row["retainedOpens"]*row["membersBeforeOpen"] for row in stock)
        permitted = 0
        for r in all_rows:
            if not left <= r["at"] < right:
                continue
            normal = [(p[3], p[3]+p[4]) for p in r["permits"] if p[0] == "normal"]
            hold = sum(b-a for a, b in normal)
            calls, times, signatures = Counter(), Counter(), set()
            for idx, (n, cost, *_) in r["sql"].items():
                name = trace["summaries"][int(idx)] if int(idx)>=0 else "unknown"
                sig = name.split()[-1]
                signatures.add(sig)
                kind = "tx" if name.startswith(("BEGIN ", "COMMIT ", "SET ", "ROLLBACK ")) else LABEL.get(sig,"other")
                calls[kind] += n
                times[kind] += cost
            if CLAIM not in signatures:
                continue
            paid = r["status"] == 200 and signatures.intersection(END)
            bucket = "retained" if paid else ("other_200" if r["status"] == 200 else "failed")
            outcomes[label, bucket].append((hold, r["leaseMs"], sum(calls.values())))
            if not paid:
                continue
            permitted += 1
            spent[label].append((hold, calls, times))
            if label != "roles" or starts[r["at"]] != 1 or r.get("rankOverflow"):
                continue
            receipts = stages[r["at"]]
            if [q[0] for q in receipts] != ["allocation","capture","query","presentation","final"]:
                continue
            if [q[1] for q in receipts] != ["book-view","captured","queried","book_cards_opened","finished"]:
                continue
            windows = r.get("rankWindows", [])
            wins = {w[0]:w for w in windows if w[0] in ("claim","retain","page")}
            if set(wins) != {"claim","retain","page"}:
                continue
            initial = next(w for w in windows if w[0]=="claim")
            retry = "retried" if initial[3] == "pending" else "clean"
            # All five milestones use the same Date.now() clock. Never join a different listener.
            wall = [x[2] for x in receipts]
            if all(b>=a for a,b in zip([0,*wall[:-1]],wall)):
                parts = [b-a for a,b in zip([0,*wall[:-1]],wall)]
                for v in ("all", retry):
                    walls[v].append(parts)
            # Partition charged Normal intervals, including any re-entry. SQL offsets use
            # monotonic time. Query and presentation are millisecond wall-clock markers.
            boundaries = (0, initial[1], wins["claim"][2], wins["retain"][1], wins["page"][2],
                          receipts[2][2], receipts[3][2], max(b for _,b in normal))
            if any(b<a for a,b in zip(boundaries,boundaries[1:])):
                continue
            parts = [sum(max(0,min(y,b)-max(x,a)) for x,y in normal)
                     for a,b in zip(boundaries,boundaries[1:])]
            spans[retry].append(parts)
        roster.append(dict(arm=case, first_starts=permitted, inventory=saved, enrolled=seats,
                           mean_seats=seats/saved, issuer_first=report["bookJourney"]["searchSteps"]["first"]["valid"]["passes"]))
    save("rosters", roster)
    sums = []
    for (label, status), rows in outcomes.items():
        sums.append(dict(sample=label, outcome=status, starts=len(rows), normal_s=sum(v[0] for v in rows)/1000,
                         lease_s=sum(v[1] for v in rows)/1000, calls=sum(v[2] for v in rows)))
    save("claims", sums)
    prices = []
    for label, entries in spent.items():
        for key in [*PARTS,"tx","other","total"]:
            amounts = [q[key] if key!="total" else sum(q.values()) for _, q, _ in entries]
            cost = [s[key] if key!="total" else sum(s.values()) for _,_,s in entries]
            prices.append(dict(sample=label, family=key, min_calls=min(amounts), mean_calls=mean(amounts),
                               **summarize(cost)))
    save("statements", prices)
    results = []
    for branch, rows in spans.items():
        for name, indices in {
            "before_claim":[0], "claim_through_grant":[1], "grant_to_retain":[2],
            "retain_through_start":[3], "start_to_query":[4], "query_to_cards":[5],
            "cards_to_release":[6], "through_grant":[0,1], "grant_through_query":[2,3,4],
            "after_query":[5,6], "all":[*range(7)], "free_grant_through_query":[0,1,5,6],
            "free_grant_through_cards":[0,1,6], "free_before_cards":[6],
        }.items():
            values = [sum(p[j] for j in indices) for p in rows]
            results.append(dict(branch=branch, span=name, **summarize(values),
                                within26=sum(x<=26 for x in values), within40=sum(x<=40 for x in values)))
    save("stages", results)
    results = []
    for branch, rows in walls.items():
        for name, terms in {
            "entry_to_allocation":[0], "allocation_to_capture":[1], "capture_to_query":[2],
            "query_to_cards":[3], "cards_to_confirmed":[4], "through_confirmed":[0,1,2,3,4],
            "free_capture_and_query":[0,3,4], "free_all_to_cards":[4],
        }.items():
            times = [sum(parts[i] for i in terms) for parts in rows]
            results.append(dict(branch=branch, span=name, **summarize(times),
                                within26=sum(x<=26 for x in times), within100=sum(x<=100 for x in times)))
    save("wall",results)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("control", type=Path, help="Root of the original 32c29d0 control artifacts")
    collect(parser.parse_args().control)
