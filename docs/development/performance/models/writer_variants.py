"""Read one completed command run. All values are aggregate counts, time or resource use."""
import argparse
from collections import Counter
import csv
from hashlib import sha256
from pathlib import Path
import sys

from journey_stages import schedule
from offer_routes import resources, routes
from single_a_demand import read_file
from writer_cost import cohorts


BASE = '32c29d0557f3ac75f17fdf0da5ec75ece42cec57'
HISTORY = '933b554cb466a0ebd453e2cc30bf204a75b3161f'
CLOSURE = 'fbd4ba80199e651cf2cade5f50d530b8cf3503dc'
ARMS = ['writerA', 'writerB', 'writerC', 'writerCr', 'writerBr', 'writerAr']
BODIES = {
    'ordinary': [
        'b8d67f26a24e605441ab4110f42f5a6132247227e4a4d44e9908896316fb1e4b',
        '3d3094cbadcce381f037fb90512b2659a87f8bac537e5d0e96a9a7f7b0eca187',
    ],
    'candidate': [
        '87dd554b2c622970c2fa2213cdc1ce6240b2a6e4ab4676af906e9e28a12ccc2b',
        'c73a3ed61627345f37fed820b3193d2dcdff3e8214cd514294daa90021000162',
    ],
}
LAYOUT = ['writerA', 'writerB', 'writerBr', 'writerAr']


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def require(condition, what):
    if not condition:
        raise ValueError(what)


def reduce_arm(arm, setup, controls):
    summary = read_file(arm, "summary")
    report = read_file(arm, "report")
    decision = read_file(arm, "command-predicates")
    layout = setup['arms'] == LAYOUT
    exact = not layout and arm.name not in ("writerA", "writerAr")
    side = "candidate" if arm.name in ("writerC", "writerCr") else "ordinary"
    require(decision == dict(armName=arm.name, history="exact" if exact else "native", closure="1",
                             projection=side, bodies=setup["bodies"][side]), "wrong predicate selection")
    require(summary["armName"] == arm.name and summary["serverExit"] == 0, "incomplete service")
    require(summary["caps"] == dict(connections=40, health=4, permits=32, bearer=4, queue=32, returning=2),
            "changed listener caps")
    controls.add((summary["seedSha256"], summary["actorSha256"], report["actorAndSubjectSha256"]))
    expected = dict(durationSeconds=20, offeredRps=60, planned=1200, scheduled=1200, dispatched=1200,
                    preAllocatedVUs=400, maskedSlots=0, droppedByK6=0, unfinished=0, missedArrivals=0,
                    mixPer20Arrivals=dict(subject=15, search=3, create=2), successfulP95BudgetMs=100)
    require(all(report[k] == v for k, v in expected.items()), "changed offer or missing originals")
    stages = schedule(arm)
    lanes = {row["route"]: row for row in routes(arm)}
    cpu = resources(arm)
    whole, opening, later = cohorts(arm)
    require(whole["serial"] == whole["classified"] == opening["serial"] + later["serial"],
            "incomplete SQLSTATE instrumentation")
    require(whole["http"] == whole["timed"] == lanes["create"]["http"] and
            lanes["create"]["sql"] == whole["sql_calls"] and whole["combined"] > 0, "missing writer work")
    require(not read_file(arm, "birth-intervals")["dropped"], "truncated publisher ledger")
    trace = read_file(arm, "request-work")
    t = report["windowStartMs"]
    calls, elapsed = Counter(), Counter()
    for row in trace["requests"]:
        if row["route"] != "create" or not t <= row["at"] < t + 20000:
            continue
        for i, (n, ms) in row["sql"].items():
            label = trace["summaries"][int(i)].rsplit(" ", 1)[0].strip()
            calls[label] += n
            elapsed[label] += ms
    ordinary = calls["WITH core.history_seal"]
    direct = calls["INSERT core.history_seal"]
    fallback = calls["SELECT core.history_seal"]
    require((direct > 0 and ordinary == fallback == 0) if exact else (ordinary > 0 and direct == 0),
            "observed History shape does not match selection")
    result = dict(arm=arm.name, history=decision['history'], slots=side)
    result['first_budget_ms'] = report["bookJourney"]["firstPageHttpArrivalBudget"]["budgetMs"]
    require(result['first_budget_ms'] == 200, "changed first-page budget")
    for i, owner in enumerate(("subject", "discovery")):
        result[owner + "_missing_at_drain"] = summary["atDrain"][i]["missing"]
    if layout:
        layout_data = read_file(arm, "partition-layout")
        index = layout_data["currentIndex"]
        density = 10 if arm.name in ("writerB", "writerBr") else 90
        require(layout_data["density"] == density and index["valid"] is True and index["homes"] == 4096 and
                f"fillfactor={density}" in index["options"], "wrong home layout")
        result.update(density=density, pk_bytes=index["main"], block=index["block"], pk_pages=index["pages"])
        for kind in ("point", "change"):
            result[kind + "_pk"] = sum(name == "partition_pkey" for _, name in layout_data[kind])
    for name, symbol, n in (("detail", "d", 900), ("discovery", "s", 180), ("create", "c", 120)):
        require(lanes[name]["offered"] == n, "changed mix")
        for field in ("on_time", "late", "failed", "within", "ok_p95"):
            result[f"{symbol}_{field}"] = lanes[name][field]
    require(stages["timely_durable"] == result["c_on_time"] and
            stages["durable"] == result["c_on_time"] + result["c_late"], "unreconciled births")
    result.update({key: stages[key] for key in (
        "timely_durable", "durable", "replay", "create_deadline_exceeded", "create_transaction_retry_exhausted",
        "subject_final", "subject_missing", "subject_physical", "discovery_final", "discovery_missing",
        "discovery_physical", "gaps", "probe_failed", "probe_create_failures",
    )})
    result.update({key: whole[key] for key in (
        "http", "serial", "retries", "rollbacks", "deadlocks", "other_errors", "during_write", "during_read",
        "during_commit", "fact_calls", "combined", "at_history", "at_fact", "at_grants", "at_identity", "at_fence",
        "at_record", "at_settings_or_drain", "at_commit", "at_other", "sql_calls", "sql_s", "held_s", "failed_s",
        "wait_s", "transaction_body_s", "contention_pause_s",
    )})
    result.update(first6_serial=opening["serial"], later_serial=later["serial"],
                  history_calls=ordinary + direct, history_fallback=fallback,
                  history_ms=round(sum(ms for label, ms in elapsed.items() if "core.history_seal" in label), 1),
                  fact_ms=round(elapsed["INSERT semantic.fact"], 1), create_lease_s=lanes["create"]["lease_s"],
                  all_sql=sum(l["sql"] for l in lanes.values()), cpu_s=cpu["cpu_s"],
                  sampled_ms=cpu["sampled_ms"], peak_mib=cpu["peak_mib"], cluster_wal_mib=cpu["cluster_wal_mib"])
    return result


def reduce_matrix(run):
    setup = read_file(run, "command-setup")
    require([setup[k] for k in ("base", "history", "closure", "bodies")] == [BASE, HISTORY, CLOSURE, BODIES],
            "wrong experiment")
    require(setup["arms"] in (ARMS, LAYOUT), "wrong matrix")
    for key, path in (("fixture", "fixture.ts"), ("overlay", "overlay.diff"), ("manifest", "inputs.json")):
        require(digest(run / path) == setup[key], "source archive mismatch")
    variants = read_file(run, "inputs")
    require(list(variants) == setup["arms"] and all(v == variants["writerA"] for v in variants.values()),
            "unmatched arm sources")
    require(variants["writerA"]["revision"] == BASE, "wrong source")
    controls = set()
    rows = [reduce_arm(run / "artifacts" / arm, setup, controls) for arm in setup["arms"]]
    require(len(controls) == 1, "seed or actor schedule changed")
    return setup, rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run", type=Path, help="frozen run directory containing artifacts/ and command-setup.json")
    run = parser.parse_args().run
    _, rows = reduce_matrix(run)
    out = csv.DictWriter(sys.stdout, fieldnames=list(rows[0]), lineterminator="\n")
    out.writeheader()
    out.writerows(rows)


if __name__ == "__main__":
    main()

