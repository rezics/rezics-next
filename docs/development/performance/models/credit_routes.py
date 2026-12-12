"""Export numerical costs from a complete three-arm reverse credit return."""
import argparse
import csv
import hashlib
import json
import math
import sys
from collections import Counter, defaultdict
from pathlib import Path

from credit_walk import MEMORY, metrics, oracle, schedule, valid

ARMS = ("original", "word", "run")
WORK = ("posts", "continuations", "rawHits", "received", "writes", "completed",
        "offeredRows", "completedRows", "siblingReads")
# Commit to the source manifest and the prior 23 distinct input, request, order and acceptance proofs.
MANIFEST = "f48cdbd389dd1aa1d0fc5d3a8bdc90342d9e3784719ee74b0b59ac27c0f1c0fa"
PRIOR = "992056a1f050d29c5a34416c4b94baf0ba93c5085289da4400e540069f105510"


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def need(ok):
    if not ok:
        raise ValueError("Incomplete, changed or out-of-order credit evidence")


def read(root):
    slots = []
    for old in schedule():
        if old["sequence"] == 0:
            for i, arm in enumerate((*ARMS, *reversed(ARMS))):
                slots.append(dict(old, slot=len(slots), sequence=i, arm=arm))
    with (root / "ledger.jsonl").open("rb") as f:
        def take(event, slot=None):
            line = f.readline(131073)
            need(line.endswith(b"\n") and len(line) <= 131072)
            r = json.loads(line)
            need(r["event"] == event and r.get("slot") == slot)
            return r

        plan = take("plan")
        need(plan["slots"] == slots and plan["version"] == 2 and plan["platform"] == "linux" and
             plan["windowMs"] == 480000 and plan["childMs"] == 20000 and digest(plan["pins"]) == MANIFEST)
        proofs, children, offers = {}, [], []
        last = 0
        for s in slots:
            k = s["slot"]
            issued, boot, ready = (take(name, k) for name in ("issued", "boot", "ready"))
            route = "buffer" if s["arm"] == "original" else "word"
            need(boot == dict(s, event="boot", route=route))
            need(ready["mappings"] == 1 and len(ready["frames"]) == s["offers"])
            work = 0
            for a, frame in enumerate(ready["frames"]):
                begin, row = take("begin", k), take("end", k)
                tag = (s["scenario"], s["size"], s["shape"], a)
                expected = oracle(*tag)
                need(begin == dict(slot=k, event="begin", attempt=a, expected=expected["outcome"]))
                need(row["attempt"] == a and all(row.get(n) == v for n, v in expected.items()))
                grouped = s["arm"] == "run" and s["size"] >= 500 and s["scenario"] != "wide"
                need(row["representation"] == ("none" if not expected["captures"] else "run" if grouped else "array"))
                need(row["received"] == frame["bytes"] > 0 and row["posts"] == frame["pages"])
                proof = (frame["hash"], row["received"], row["requestHash"], row["orderedHash"], row["acceptedHash"])
                need(proofs.setdefault(tag, proof) == proof)
                if a:
                    prior = proofs[(*tag[:3], 0)]
                    need(proof[0] != prior[0] and proof[3] != prior[3])
                samples = ("scan", "firstWrite") if s["scenario"] == "retained" else ()
                need(set(row["retained"]) == set(samples))
                points = [row["before"], *(row["retained"][p] for p in samples), row["after"]]
                for point in points:
                    need(all(valid(point[m]) for m in MEMORY) and point["hwm"] >= point["rss"] > 0 and point["heapSize"] > 0)
                need(all(x["hwm"] <= y["hwm"] for x, y in zip(points, points[1:])))
                need(all(valid(row[n]) for n in ("wallMs", "userMs", "systemMs", "decodeMs", "sinkMs")))
                need(row["wallMs"] > 0 and row["decodeMs"] + row["sinkMs"] <= row["wallMs"] + .01)
                for name, present in (("scanMs", row["captures"]), ("firstWriteMs", row["writes"])):
                    need(valid(row[name]) and row[name] <= row["wallMs"] if present else row[name] is None)
                work += row["wallMs"]
                # Child lifecycle is accounted once below, including any retry.
                price = metrics(row, None)
                price.pop("issuerMs")
                offers.append(dict(s, attempt=a, observed=expected, proof={"received": row["received"]}, metrics=price))
            done, close = take("done", k), take("closed", k)
            start, duration = issued["start"], close["issuerMs"]
            need(valid(start) and start >= last and issued["budget"] == min(20000, math.floor(480000 - start)))
            need(valid(duration) and 0 < duration <= issued["budget"] and abs(close["end"] - start - duration) < .001)
            last = close["end"]
            need(close["late"] is False and close["exit"] == 0 and close["signal"] is None and done["failures"] == 0)
            need(valid(ready["setupMs"]) and all(valid(done[n]) for n in ("workerMs", "childUserMs", "childSystemMs")))
            need(ready["setupMs"] + work <= done["workerMs"] + .01 and done["workerMs"] <= duration + 1)
            children.append(dict(s, issued=True, closed=True, exit=close["exit"], late=close["late"],
                                 setupMs=ready["setupMs"], issuerMs=duration, workerMs=done["workerMs"],
                                 childUserMs=done["childUserMs"], childSystemMs=done["childSystemMs"]))
        issuer = take("finished")
        need(not f.read(1) and issuer["failed"] == 0 and issuer["issuerMs"] >= last)
        need(all(valid(issuer[k]) for k in ("issuerMs", "controllerUserMs", "controllerSystemMs")))
    need(len(children) == 126 and len(offers) == 138 and digest(sorted(proofs.items())) == PRIOR)
    return dict(issuer=issuer, children=children, offers=offers)


def ledger(report):
    for arm in (*ARMS, "all"):
        children = [c for c in report["children"] if arm in (c["arm"], "all")]
        offers = [r for r in report["offers"] if arm in (r["arm"], "all")]
        outcomes = Counter(r["observed"]["outcome"] for r in offers)
        row = dict(arm=arm, issued=sum(c["issued"] for c in children), closed=sum(c["closed"] for c in children),
                   failed=sum(c["exit"] != 0 for c in children), late=sum(c["late"] for c in children),
                   mappings=len(children), started=sum(c["offers"] for c in children), ended=len(offers),
                   forced=sum(o["scenario"] == "retained" for o in offers),
                   ok=outcomes["ok"], shard=outcomes["shard"], writer=outcomes["writer"],
                   fresh=sum(o["attempt"] for o in offers))
        for key in WORK:
            row[key] = sum((o["proof"] if key == "received" else o["observed"])[key] for o in offers)
        for name in ("setupMs", "workerMs", "issuerMs", "childUserMs", "childSystemMs"):
            row[name] = sum(c[name] for c in children)
        row["childCpuMs"] = row["childUserMs"] + row["childSystemMs"]
        for name, group in (("primary", [r for r in offers if r["scenario"] == "price"]),
                            ("timed", [r for r in offers if r["scenario"] != "retained"])):
            row[name] = len(group)
            for key in ("wallMs", "cpuMs", "decodeMs", "sinkMs"):
                row[name + "_" + key] = sum(r["metrics"][key] for r in group)
            row[name + "_maxHwmMiB"] = max(r["metrics"]["end_hwm"] for r in group) / 2**20
        for key in ("issuerMs", "controllerUserMs", "controllerSystemMs"):
            row["whole_" + key] = report["issuer"][key] if arm == "all" else None
        yield row


def paired(report, live):
    groups = defaultdict(list)
    for r in report["offers"]:
        if (r["scenario"] == "retained") == live:
            groups[r["scenario"], r["size"], r["shape"], r["attempt"]].append(r)
    for (case, n, placement, attempt), group in groups.items():
        for order, trio in (("forward", group[:3]), ("reverse", group[:2:-1])):
            need(tuple(r["arm"] for r in trio) == ARMS)
            row = dict(case=case, size=n, placement=placement, attempt=attempt, order=order)
            base = trio[0]["observed"]
            row.update(outcome=base["outcome"], reads=base["posts"], hits=base["rawHits"],
                       inputBytes=trio[0]["proof"]["received"], writes=base["writes"], completed=base["completed"],
                       rows=base["offeredRows"], accepted=base["completedRows"])
            if live:
                names = [p + "_minus_setup_" + m for p in ("scan", "firstWrite")
                         for m in ("heapSize", "external", "rss", "hwm")]
            else:
                names = ("wallMs", "cpuMs", "throughCreatorScanMs", "throughFirstWriteMs",
                         "decodeMs", "sinkMs", "delta_rss", "delta_hwm", "end_hwm")
            for name in names:
                label = name.replace("_minus_setup_", "_delta_")
                if not name.endswith("Ms"):
                    label += "MiB"
                for r in trio:
                    value = r["metrics"].get(name)
                    row[label + "_" + r["arm"]] = value if value is None or name.endswith("Ms") else value / 2**20
            yield row


def export(report, table):
    rows = list(ledger(report) if table == "ledger" else paired(report, table == "live"))
    writer = csv.DictWriter(sys.stdout, list(rows[0]), lineterminator="\n")
    writer.writeheader()
    for row in rows:
        writer.writerow({k: round(v, 3) if isinstance(v, float) else v for k, v in row.items()})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path, help="Returned credit-routes directory")
    parser.add_argument("--table", choices=("ledger", "price", "live"), default="price")
    args = parser.parse_args()
    export(read(args.root), args.table)
