"""Reconcile every visit in the paired eight-Realm Character survey. Output aggregates only."""
import argparse
import csv
import json
import math
import sys
from collections import defaultdict
from pathlib import Path

ARMS = ("reference", "combined")
GROUPS = ("arm", "scope", "cell", "order", "phase")


def schedule():
    serial = 0
    for phase in ("accepted", "selected"):
        for ordinal in range(9):
            for repeat in (0, 1):
                reverse = (repeat + ordinal + int(phase == "selected")) % 2
                for surface in (("detail", "page") if reverse else ("page", "detail")):
                    for language in (("en", "zh-Hant") if reverse else ("zh-Hant", "en")):
                        for viewer in (("signed", "guest") if reverse else ("guest", "signed")):
                            swap = (reverse + (surface == "page") + (language == "en") + (viewer == "guest")) % 2
                            for position, arm in enumerate(ARMS[::-1] if swap else ARMS):
                                serial += 1
                                yield dict(id=serial, phase=phase, width=8, ordinal=ordinal, surface=surface,
                                           language=language, viewer=viewer, repeat=repeat, pinned=ordinal % 4 == 2,
                                           position=position, arm=arm)


def read(path):
    slots = list(schedule())
    events = [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []
    dispatched, answers = set(), {}
    for event in events:
        if event["event"] not in ("dispatch", "read"):
            continue
        key = event["id"]
        if not 1 <= key <= len(slots) or any(event.get(k) != v for k, v in slots[key - 1].items()):
            raise ValueError("Plan differs at " + str(key))
        if event["event"] == "dispatch":
            if key in dispatched or key != len(dispatched) + 1:
                raise ValueError("Repeated or displaced arrival")
            dispatched.add(key)
        else:
            if key in answers or key not in dispatched:
                raise ValueError("Unattributed response")
            answers[key] = event
    ends = [x for x in events if x["event"] == "end"]
    complete = (len(ends) == 1 and ends[0]["issued"] == len(answers) == len(slots)
                and ends[0]["failed"] == 0 and events[-1]["event"] == "passed")
    rows = []
    for slot in slots:
        key = slot["id"]
        row = answers.get(key, slot)
        counterpart = answers.get(key+1 if key % 2 else key-1)
        proof = 10 if row["ordinal"] and row["arm"] == "combined" and row["surface"] == "page" else 0
        changed = row["phase"] == "selected" and not row["pinned"]
        valid = (row.get("correct", False) and row["same"] and row["changed"] == changed
                 and row["lists"] == (5 if row["surface"] == "page" else 0))
        priced = (row.get("accounted", False) and row["combined"] == proof and row["ms"] >= 0
                  and row["sql"] > 0 and row.get("cpuMs") is not None)
        scope = "global" if not row["ordinal"] else "pinned" if row["pinned"] else "inherited"
        paired = bool(valid and counterpart and counterpart["correct"] and counterpart["same"])
        exact = bool(paired and row["exact"] and counterpart["exact"])
        rows.append(dict(row, scope=scope, issued=key in dispatched, finished=key in answers, valid=valid,
                         priced=priced, paired=paired, wire=exact, complete=complete,
                         delta=(row["ms"]-counterpart["ms"]) if paired else None,
                         calls_delta=(row["sql"]-counterpart["sql"]) if paired else None))
    return rows


def percentile(samples, p, denominator=None):
    n = len(samples) if denominator is None else denominator
    rank = math.ceil(n*p/100)
    return round(sorted(samples)[rank-1], 3) if 0 < rank <= len(samples) else None


def summary(rows):
    done = [r for r in rows if r["finished"]]
    good = [r for r in rows if r["valid"]]
    paired = [r for r in rows if r["paired"]]
    total = lambda field: sum(r.get(field, 0) or 0 for r in done)
    latency = [r["ms"] for r in good]
    out = dict(complete=int(all(r["complete"] for r in rows)), offered=len(rows),
               unissued=sum(not r["issued"] for r in rows), unfinished=sum(r["issued"] and not r["finished"] for r in rows),
               failed=len(done)-len(good), correct=len(good), timely=sum(t < 100 for t in latency),
               priced=total("priced"), paired=len(paired), identical=total("wire"), changed=total("changed"))
    for p in (50, 95, 99):
        out[f"p{p}_ms"] = percentile(latency, p, len(rows))
    out.update(sql=total("sql"), combined=total("combined"), custody=total("owners"), receiver=total("receiver"),
               late_sql=total("late"), outside_sql=total("outside"), cpu_ms=round(total("cpuMs"), 3),
               sql_p50=percentile([r["sql"] for r in done], 50),
               cpu_p50_ms=percentile([r["cpuMs"] for r in done if r.get("cpuMs") is not None], 50),
               signed_ms=round(sum(r["delta"] for r in paired), 3),
               paired_p50_ms=percentile([r["delta"] for r in paired], 50),
               paired_sql=sum(r["calls_delta"] for r in paired), faster=sum(r["delta"] < 0 for r in paired))
    return out


def aggregate(rows, group):
    batches = defaultdict(list)
    for row in rows:
        base = dict(surface=row["surface"], arm=row["arm"])
        if group == "scope":
            base["scope"] = row["scope"]
        elif group != "arm":
            base["scope"] = "realm" if row["ordinal"] else "global"
        if group == "cell":
            base.update(viewer=row["viewer"], language=row["language"])
        if group in ("order", "phase"):
            base.update({group: row["position"] if group == "order" else row["phase"]})
        batches[tuple(base.items())].append(row)
    for label, items in sorted(batches.items()):
        yield dict(label, **summary(items))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("ledger", type=Path)
    parser.add_argument("--by", choices=GROUPS, default="scope")
    args = parser.parse_args()
    results = list(aggregate(read(args.ledger), args.by))
    out = csv.DictWriter(sys.stdout, list(results[0]), lineterminator="\n")
    out.writeheader()
    out.writerows(results)
