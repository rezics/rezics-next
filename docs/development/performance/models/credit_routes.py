"""Export numerical costs from matched reverse credit returns."""
import argparse
import csv
import hashlib
import json
import math
import sys
from collections import Counter, defaultdict
from pathlib import Path

from credit_walk import HEX, MEMORY, metrics, oracle, schedule, valid

ARMS = ("original", "word", "run")
ARRAY_ARMS = ("grouped", "blocked")
DIRECT_ARMS = ("grouped", "direct")
DIRECT_MANIFEST = "d077ef972d2cd65702b3d13f3f182e069fda6c7e67137dd27a5b18a9732e2ed9"
ARRAY_MANIFEST = "acc16a04a62ba8842f48c7eecb82cd024500c8ca5f743ff90b5231dad0222ef9"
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


def read(root, arrays=False, direct=False):
    paired_arms = arrays or direct
    arms, version, manifest = (ARRAY_ARMS, 3, ARRAY_MANIFEST) if paired_arms else (ARMS, 2, MANIFEST)
    if direct:
        arms, version, manifest = DIRECT_ARMS, 4, DIRECT_MANIFEST
    slots = []
    for old in schedule():
        if old["sequence"] == 0:
            for i, arm in enumerate((*arms, *reversed(arms))):
                slots.append(dict(old, slot=len(slots), sequence=i, arm=arm))
    with (root / "ledger.jsonl").open("rb") as f:
        def take(event, slot=None):
            line = f.readline(131073)
            need(line.endswith(b"\n") and len(line) <= 131072)
            r = json.loads(line)
            need(r["event"] == event and r.get("slot") == slot)
            return r

        plan = take("plan")
        need(plan["slots"] == slots and plan["version"] == version and plan["platform"] == "linux" and
             plan["windowMs"] == 480000 and plan["childMs"] == 20000 and digest(plan["pins"]) == manifest)
        proofs, children, offers = {}, [], []
        last = plan["sourceMs"] if paired_arms else 0
        need(valid(last))
        for s in slots:
            k = s["slot"]
            issued, boot, ready = (take(name, k) for name in ("issued", "boot", "ready"))
            route = "buffer" if s["arm"] == "original" else "word"
            mode = {"selectedArm": s["arm"]} if paired_arms else {"route": route}
            need(boot == dict(s, event="boot", **mode))
            need(ready["mappings"] == 1 and len(ready["frames"]) == s["offers"])
            work = 0
            for a, frame in enumerate(ready["frames"]):
                begin, row = take("begin", k), take("end", k)
                tag = (s["scenario"], s["size"], s["shape"], a)
                expected = oracle(*tag)
                need(begin == dict(slot=k, event="begin", attempt=a, expected=expected["outcome"]))
                need(row["attempt"] == a and all(row.get(n) == v for n, v in expected.items()))
                grouped = (paired_arms or s["arm"] == "run") and s["size"] >= 500 and s["scenario"] != "wide"
                need(row["representation"] == ("none" if not expected["captures"] else s["arm"] if grouped else "array"))
                need(row["received"] == frame["bytes"] > 0 and row["posts"] == frame["pages"])
                proof = (frame["hash"], row["received"], row["requestHash"], row["orderedHash"], row["acceptedHash"])
                need(all(HEX.fullmatch(proof[j]) for j in (0, 2, 3, 4)))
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
                if paired_arms and row["scanMs"] is not None:
                    price["afterCreatorScanMinusSinkMs"] = price["afterCreatorScanMs"] - row["sinkMs"]
                    if row["firstWriteMs"] is not None:
                        need(row["scanMs"] <= row["firstWriteMs"])
                        price["scanToFirstWriteMs"] = row["firstWriteMs"] - row["scanMs"]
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
    if paired_arms:
        issuer["sourceMs"] = plan["sourceMs"]
    need(len(children) == 42 * len(arms) and len(offers) == 46 * len(arms))
    need(len(proofs) == 23 and digest(sorted(proofs.items())) == PRIOR)
    return dict(arms=arms, issuer=issuer, children=children, offers=offers)


def modeled_work(offer):
    """Appended records, then redundant grouped-path UUID decodes for this fixed schedule."""
    n, case = offer["size"], offer["scenario"]
    if n < 500 or case == "wide":
        return 0, 0
    if offer["observed"]["outcome"] == "shard":
        return 500, 0
    if case == "overlap":
        # Both iterators emit their entire walk before cross-walk deduplication.
        return 2 * n, 2 * n
    # The failed second writer has already received the last Semantic key in that offer.
    return n, n - int(case != "stale" and offer["attempt"] == 0)


def skipped_handoffs(offer):
    """Count keys eligible for a direct grouped walk, including the two entries supplied by a live prefix."""
    _, decoded = modeled_work(offer)
    if not decoded or offer["scenario"] == "overlap":
        return 0
    return decoded + (0 if offer["scenario"] == "stale" else 2)


def ledger(report):
    arms = report["arms"]
    for arm in (*arms, "all"):
        children = [c for c in report["children"] if arm in (c["arm"], "all")]
        offers = [r for r in report["offers"] if arm in (r["arm"], "all")]
        outcomes = Counter(r["observed"]["outcome"] for r in offers)
        row = dict(arm=arm, issued=sum(c["issued"] for c in children), closed=sum(c["closed"] for c in children),
                   failed=sum(c["exit"] != 0 for c in children), late=sum(c["late"] for c in children),
                   mappings=len(children), started=sum(c["offers"] for c in children), ended=len(offers),
                   forced=sum(o["scenario"] == "retained" for o in offers),
                   ok=outcomes["ok"], shard=outcomes["shard"], writer=outcomes["writer"],
                   fresh=sum(o["attempt"] for o in offers))
        if arms == ARRAY_ARMS:
            row["modelAppends"] = sum(modeled_work(o)[0] for o in offers)
            for name, selected in zip(("modelExtraDecodes", "modelDecodesAvoided"), arms, strict=True):
                row[name] = sum(modeled_work(o)[1] for o in offers if o["arm"] == selected)
        if arms == DIRECT_ARMS:
            row["modelAppends"] = sum(modeled_work(o)[0] for o in offers)
            row["modelIterationDecodes"] = sum(modeled_work(o)[1] for o in offers)
            row["modelDirectHandoffsAvoided"] = sum(skipped_handoffs(o) for o in offers if o["arm"] == "direct")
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
        if arms != ARMS:
            row["whole_sourceMs"] = report["issuer"]["sourceMs"] if arm == "all" else None
        for key in ("issuerMs", "controllerUserMs", "controllerSystemMs"):
            row["whole_" + key] = report["issuer"][key] if arm == "all" else None
        yield row


def paired(report, live):
    arms = report["arms"]
    width = len(arms)
    groups = defaultdict(list)
    for r in report["offers"]:
        if (r["scenario"] == "retained") == live:
            groups[r["scenario"], r["size"], r["shape"], r["attempt"]].append(r)
    for (case, n, placement, attempt), group in groups.items():
        for order, run in (("forward", group[:width]), ("reverse", group[width:][::-1])):
            need(tuple(r["arm"] for r in run) == arms)
            row = dict(case=case, size=n, placement=placement, attempt=attempt, order=order)
            base = run[0]["observed"]
            row.update(outcome=base["outcome"], reads=base["posts"], hits=base["rawHits"],
                       inputBytes=run[0]["proof"]["received"], writes=base["writes"], completed=base["completed"],
                       rows=base["offeredRows"], accepted=base["completedRows"])
            if arms == ARRAY_ARMS:
                row["modelAppends"], row["modelDecodesAvoided"] = modeled_work(run[0])
            if arms == DIRECT_ARMS:
                row["modelAppends"], row["modelIterationDecodes"] = modeled_work(run[0])
                row["modelDirectHandoffsAvoided"] = skipped_handoffs(run[0])
            if live:
                names = [p + "_minus_setup_" + m for p in ("scan", "firstWrite")
                         for m in ("heapSize", "external", "rss", "hwm")]
            elif arms != ARMS:
                names = ("wallMs", "cpuMs", "throughCreatorScanMs", "afterCreatorScanMs",
                         "afterCreatorScanMinusSinkMs", "throughFirstWriteMs", "scanToFirstWriteMs",
                         "decodeMs", "sinkMs", "delta_rss", "delta_hwm", "end_hwm")
            else:
                names = ("wallMs", "cpuMs", "throughCreatorScanMs", "throughFirstWriteMs",
                         "decodeMs", "sinkMs", "delta_rss", "delta_hwm", "end_hwm")
            for name in names:
                label = name.replace("_minus_setup_", "_delta_")
                if not name.endswith("Ms"):
                    label += "MiB"
                for r in run:
                    value = r["metrics"].get(name)
                    row[label + "_" + r["arm"]] = value if value is None or name.endswith("Ms") else value / 2**20
                if arms != ARMS:
                    left, right = (row[label + "_" + arm] for arm in arms)
                    row[label + "_" + arms[1] + "MinusGrouped"] = None if left is None or right is None else right - left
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
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--direct", action="store_true", help="Use grouped keys with direct writer batches")
    modes.add_argument("--arrays", action="store_true", help="Use the paired credit-array schedule and pins")
    args = parser.parse_args()
    export(read(args.root, args.arrays, args.direct), args.table)
