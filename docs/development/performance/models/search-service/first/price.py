"""Offline reductions of retained request samples and a deterministic C1 cost screen.

Reduces archived request and publication traces to aggregates. No service dependency or product imports.
"""
from collections import Counter
from csv import DictWriter
import json
from math import ceil, exp
from pathlib import Path
import argparse


OUT = Path(__file__).resolve().parent
ARMS = [
    ("pit-prices", "low"), ("factor-record", "DS"), ("factor-record", "candidate"),
    ("summary-abba", "control"), ("summary-abba", "control2"),
    *(("role", arm) for arm in ("writerA", "writerB", "writerBr", "writerAr")),
]
FIRST = {"7598306838461199949", "14955360004987017063"}
SECOND = "5749319145586304082"
# Group signatures by the native work each observes. Leave anonymous wrappers unattributed.
HYDRATE = {
    "17901556790268926202", "13180394065555063794", "16582363547512935255",
    "16834094823479456594", "15762461883376086823", "4711705943955592236",
    "1598633486747307031", "3364440260957922130", "9376117590626869760",
    "7544918076512482204", "6960154227978538204",
}
PIT = ("open_ranked_book_pit_claim", "retain_serving_filter_pits", "start_named_discovery_book_page")


def save(name, rows):
    with (OUT / (name + ".csv")).open("w", newline="") as out:
        writer = DictWriter(out, fieldnames=list(rows[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def quantile(xs, q):
    return sorted(xs)[ceil(len(xs) * q) - 1]


def mean(xs):
    return sum(xs) / len(xs)


def normal(v):
    return sum(p[4] for p in v["permits"] if p[0] == "normal")


def reduce_arm(batch, arm, prices, shapes, workers):
    folder = CONTROL / (batch + "-32c29d0") / "artifacts" / arm

    def read(name):
        return json.loads((folder / (name + ".json")).read_bytes())

    rep, w, opened = map(read, ("report", "request-work", "stock-at-drain"))
    start = rep["windowStartMs"]
    stop = start + 1000 * rep["durationSeconds"]
    rows = [v for v in w["requests"] if v["route"] == "search" and start <= v["at"] < stop]
    summaries = w["summaries"]
    by = {"first": [], "second": [], "free": [], "other": [], "refusal": []}
    for v in rows:
        sql = [summaries[int(i)] for i in v["sql"]]
        signatures = {s.split()[-1] for s in sql}
        if v["status"] != 200:
            bucket = "refusal"
        elif any(PIT[0] in s for s in sql) and FIRST & signatures:
            bucket = "first"
        elif SECOND in signatures:
            bucket = "second"
        elif not v["permits"]:
            bucket = "free"
        else:
            bucket = "other"
        by[bucket].append(v)
    first = rep["bookJourney"]["searchSteps"]["first"]["valid"]["passes"]
    next_page = rep["bookJourney"]["searchSteps"]["second"]["valid"]["passes"]
    stored = sum(o["retainedOpens"] for o in opened)
    seats = sum(o["membersBeforeOpen"] * o["retainedOpens"] for o in opened)
    name = batch + "/" + arm
    shapes.append(dict(arm=name, listener=len(rows), **{k:len(v) for k,v in by.items()},
                       stored=stored, seats=seats, actual_first=first, actual_next=next_page,
                       linked=rep["operations"]["search"]["successful"],
                       timely=rep["operations"]["search"]["successfulInWindow"],
                       within_first=rep["bookJourney"]["firstPageHttpArrivalBudget"]["withinBudget"]))
    for route, sample in by.items():
        if not sample:
            continue
        metrics = Counter()
        for v in sample:
            for k, (count, elapsed, *_) in v["sql"].items():
                label = summaries[int(k)]
                signature = label.split()[-1]
                group = ("pit" if any(p in label for p in PIT) else
                         "hydrate" if signature in HYDRATE else
                         "tx" if label.startswith(("SET ", "BEGIN ", "COMMIT ", "ROLLBACK ")) else
                         "other")
                metrics[group + "_sql"] += count
                metrics[group + "_ms"] += elapsed
                metrics["calls"] += count
        for k, getter in [("normal", normal), ("lease", lambda v: v["leaseMs"]),
                          ("sql", lambda v: v["queryMs"]), ("elapsed", lambda v: v["elapsed"])]:
            xs = [getter(v) for v in sample]
            metrics[k + "_ms"] = sum(xs)
            metrics[k + "_p50"] = quantile(xs, .5) * len(xs)
            metrics[k + "_p95"] = quantile(xs, .95) * len(xs)
        prices.append(dict(arm=name, path=route, n=len(sample),
                           **{k:round(metrics[k]/len(sample), 3) for k in
                              ("calls normal_ms normal_p50 normal_p95 lease_ms lease_p50 lease_p95 "
                               "sql_ms sql_p50 sql_p95 elapsed_ms elapsed_p50 elapsed_p95 "
                               "pit_sql pit_ms hydrate_sql hydrate_ms tx_sql tx_ms other_sql other_ms").split()}))
    if batch != "role":
        return
    # Intervals are wall time, not scheduler grant occupancy or worker CPU time.
    intervals = read("birth-intervals")["rows"]
    for row in intervals:
        if not start <= row.get("ready", 0) < stop:
            continue
        attempt = row.get("batchStart" if "fresh" in row or "batchStart" in row
                          and "batchEnd" not in row else "intentStart")
        submitted = row.get("ownSQL", row.get("groupSQL"))
        if (attempt is None or submitted is None or not all(k in row for k in
            ("ordinary", "oneCopy", "retained", "settled")) or row["size"] != 1):
            continue
        workers.append((submitted - row["retained"], row["settled"] - attempt))


def summarize_worker(samples):
    rows = []
    for label, durations in zip(("inner", "outer"), zip(*samples)):
        for rate in (6, 100, 105):
            count = rate * mean(durations) / 1000
            rows.append(dict(side=label, births_s=rate, n=len(samples), mean_ms=round(mean(durations), 4),
                             p50_ms=quantile(durations,.5), p95_ms=quantile(durations,.95),
                             mean_in_flight=round(count, 4), poisson_clear=round(exp(-count),7),
                             poisson_clear_25ms=round(exp(-count - rate * .025), 7)))
    return rows


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("control", type=Path, help="Directory of native 32c29d0 control archives")
    CONTROL = parser.parse_args().control
    prices, shapes, workers = [], [], []
    for pair in ARMS:
        reduce_arm(*pair, prices, shapes, workers)
    save("samples", shapes)
    save("price", prices)
    save("publication", summarize_worker(workers))
