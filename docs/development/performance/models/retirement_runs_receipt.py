"""Offline retirement ledger. Keep missing arms and failures. Never export input strings or identifiers."""
import argparse
import hashlib
import json
import math
from collections import Counter
from pathlib import Path

from retirement_runs import ARMS, SHAPES, claim, prediction, write

PINS = {
    "22d3e85dc0f2f94924b11c2edff82e8f10295a7e12829d941996f628fef352e5": "prepared",
    "491794b56a917fdc730a44958f5a32c13495f56df05097e5f6f83c5b6c15f523": "mounted",
}
EXPECTED = [(name, slot, arm) for name in SHAPES for slot, arm in enumerate(ARMS)]
FAILURES = ("allocation", "seed", "before", "turn", "accounting", "replay", "after", "conservation", "cleanup")
PHASES = ("setup", "beforeAudit", "replayAudit", "afterAudit", "teardown")
TOTALS = ("ms", "cpuMs", "sql", "sqlMs", "sqlFailures", "checkouts", "checkoutMs", "gets", "found",
          "missing", "puts", "deletes", "acknowledged", "engineFailures", "engineMs", "getMs", "deleteMs",
          "locks", "unlocks", "heldMs", "pages", "mixed", "empty", "selected", "removed", "single", "runs",
          "runRows", "pageSqlMs", "singleSqlMs", "runSqlMs", "rowBudgetMs", "access", "accessMs",
          "injected", "caught", "violation", "finalUpdates", "finalCommits")
MAXIMA = ("longestHoldMs", "upperHoldMs", "longestRunMs", "longestSingleMs", "largestRun", "largest")
DIFF = ("workerMs", "mixedMs", "mixedDeleteMs", "elapsed", "idle", "watchMs", "totalMs", "cpuMs",
        "mixedCpuMs", "sql", "checkouts", "turns", "pages", "gets", "heldMs", "longestHoldMs",
        "upperHoldMs", "rowBudgetMs", "longestDmlMs", "access", "accessMs", "pageSqlMs", "walBytes")


def need(ok):
    if not ok:
        raise ValueError("Unproved retirement")


def number(value):
    return value if type(value) in (int, float) and math.isfinite(value) else None


def trusted_cost(row):
    return {k: number(row.get(k)) for k in (*TOTALS, *MAXIMA)}


def sum_cost(rows, key):
    return sum(number(t.get(key)) or 0 for t in rows)


def stage_ok(t):
    return (all(v is not None and v >= 0 for v in trusted_cost(t).values())
            and all(t[k] == 0 for k in ("violation", "engineFailures", "sqlFailures")))


def cut(snapshot, n, deleted, previous=None):
    final = deleted == n
    need(snapshot["state"] == ("retired" if final else "retiring"))
    need(all(snapshot[k] is True for k in ("registered", "expected", "siblingPresent", "durable")))
    need(snapshot["present"] is (deleted == 0))
    need(snapshot["old"] == snapshot["remainingExact"] == n - deleted)
    need(snapshot["live"] == snapshot["matching"] == snapshot["sibling"] == n)
    need(snapshot["checkpoints"] == snapshot["population"] == int(not final))
    need(snapshot["revisions"] == n + deleted + int(final))
    need(snapshot["floor"] == (n + deleted if deleted else 0))
    need(len(snapshot["cuts"]) == len(snapshot["siblingCuts"]) == 4)
    if previous:
        need(snapshot["siblingCuts"] == previous["siblingCuts"])
    homes = Counter((i // 16) % 4 for i in range(n))
    gone = Counter((i // 16) % 4 for i in range(deleted))
    for k in range(4):
        lane, rev, tip, floor = snapshot["cuts"][k]
        need(lane == k and rev == homes[k] + gone[k] + int(final and k == 0))
        need((floor == tip == homes[k] + gone[k]) if deleted else (floor == 0 and 0 <= tip <= rev))
        lane, rev, tip, floor = snapshot["siblingCuts"][k]
        need(lane == k and rev == homes[k] and 0 <= tip <= rev and floor == 0)


def validate(name, arm, r):
    n, accounts = SHAPES[name]
    lost = name == "replay"
    need(r["closed"] is True and r["failure"] is None and r["rows"] == r["removed"] == n)
    need(all(number(r[k]) is not None and r[k] >= 0 for k in ("walBytes", "idle", "elapsed")))
    need(all(stage_ok(r[k]) for k in PHASES))
    need(r["beforeAudit"]["gets"] == r["afterAudit"]["gets"] == 2)
    need(r["replayAudit"]["gets"] == int(lost) * 2)
    cut(r["before"], n, 0)
    need(bool(r.get("replay")) == lost)
    if lost:
        cut(r["replay"], n, 149, r["before"])
    cut(r["after"], n, n, r["before"])

    turns = r["turns"]
    need(1 < len(turns) <= n // 100 + 1 + int(lost))
    pos = 0
    for index, t in enumerate(turns):
        need(stage_ok(t))
        count = t["pages"]
        need(type(count) is int and 1 <= count <= 24)
        need(t["locks"] == t["unlocks"] == t["missing"] == count)
        need(t["gets"] == count + (index == 0))
        need(t["deletes"] == t["acknowledged"] == t["found"] == int(index == 0) and t["puts"] == 0)
        need(t["upperHoldMs"] >= t["longestHoldMs"] and t["largestRun"] <= 99)
        expected = Counter()
        widths = []
        for j in range(count):
            window = claim(name, arm, pos, extra=(j > 0))
            if window.read < 100 or window.mixed:
                need(j + 1 == count)
            expected["selected"] += window.read
            expected["largest"] = max(expected["largest"], window.read)
            expected["removed"] += window.removed
            expected["empty"] += int(not window.read)
            expected["mixed"] += int(window.mixed)
            expected["access"] += window.access
            expected["single"] += window.single
            expected["injected"] += int(window.loss)
            widths.extend(window.widths)
            pos += window.removed
        expected.update(runs=len(widths), runRows=sum(widths), largestRun=max(widths, default=0))
        need(all(t[k] == v for k, v in expected.items()))
        need(t["caught"] == expected["injected"] and t["remaining"] == n - pos)
        final = (index == len(turns) - 1)
        need(t["finalUpdates"] == t["finalCommits"] == int(final))
        need((count == 1 and t["empty"] == 1 and pos == n) if final else t["removed"] > 0)
    need(sum_cost(turns, "access") == len(accounts) and sum_cost(turns, "caught") == int(lost))
    estimate = prediction(name)
    target = estimate["scalar_deletes" if arm == "scalar" else "candidate_deletes"]
    need(sum_cost(turns, "single") + sum_cost(turns, "runs") == target)


def aggregate(key, r, status):
    name, slot, arm = key
    turns = r.get("turns", [])
    mixed = [t for t in turns if t.get("pages") == t.get("mixed") == 1]
    stages = [r.get(k, {}) for k in PHASES]
    before, after, replay = [r.get(k) or {} for k in ("before", "after", "replay")]
    wall = number(r.get("elapsed"))
    summary = dict(shape=name, slot=slot, arm=arm, status=status, closed=r.get("closed") is True,
                   planned=SHAPES[name][0], observed=len(turns) > 0, workerMs=sum_cost(turns, "ms"),
                   mixedMs=sum_cost(mixed, "ms"), mixedCpuMs=sum_cost(mixed, "cpuMs"),
                   mixedDeleteMs=sum_cost(mixed, "singleSqlMs") + sum_cost(mixed, "runSqlMs"),
                   mixedTurns=len(mixed), turns=len(turns), elapsed=wall, idle=number(r.get("idle")),
                   watchMs=sum_cost(stages, "ms"), watchSql=sum_cost(stages, "sql"),
                   watchGets=sum_cost(stages, "gets"), watchCpuMs=sum_cost(stages, "cpuMs"),
                   totalMs=(wall + sum_cost([stages[k] for k in (0, 1, 3, 4)], "ms") if wall is not None else None),
                   walBytes=number(r.get("walBytes")), beforeOld=number(before.get("old")),
                   replayOld=number(replay.get("old")), afterOld=number(after.get("old")),
                   afterLive=number(after.get("live")), afterExact=number(after.get("matching")),
                   afterCuts=number(after.get("revisions")), afterFloor=number(after.get("floor")))
    summary.update({k: sum_cost(turns, k) for k in TOTALS if k != "ms"})
    summary.update({k: max((number(t.get(k)) or 0 for t in turns), default=0) for k in MAXIMA})
    summary["longestDmlMs"] = max(summary["longestSingleMs"], summary["longestRunMs"])
    return summary


def reduce(path, out, provenance):
    records, damaged = [], 0
    for line in path.open(errors="replace"):
        try:
            row = json.loads(line)
            if not isinstance(row, dict):
                raise ValueError()
            records.append(row)
        except ValueError:
            damaged += 1
    plan = records[0] if records else {}
    shapes = [dict(name=k, rows=n, accounts=list(positions), **({"replay": True} if k == "replay" else {}))
              for k, (n, positions) in SHAPES.items()]
    declared = plan == dict(tag="plan", version=3, sequence=list(ARMS), shapes=shapes, waitMs=100,
                            service="native-pg-opensearch", control="cdb3143d4867f",
                            candidate="mixed-runs", clean="range", trigger="statement")
    order = [(r.get("tag"), r.get("shape"), r.get("slot"), r.get("arm")) for r in records[1:-1]]
    ordered = order == [(tag, *key) for key in EXPECTED for tag in ("start", "trial")]
    closed = bool(records) and records[-1] == {"tag": "complete", "complete": True, "failures": 0}
    rows, detail = [], []
    for key in EXPECTED:
        name, slot, arm = key
        events = [r for r in records if (r.get("shape"), r.get("slot"), r.get("arm")) == key]
        trials = [r for r in events if r.get("tag") == "trial"]
        r = trials[0] if len(trials) == 1 else {}
        if len(trials) != 1:
            status = "duplicate" if trials else "missing"
        elif [s.get("tag") for s in events] != ["start", "trial"] or events[0].get("rows") != SHAPES[name][0]:
            status = "sequence"
        elif r.get("failure") in FAILURES:
            status = r["failure"]
        else:
            try:
                validate(name, arm, r)
                status = "ok"
            except (TypeError, KeyError, AttributeError, ValueError, IndexError, OverflowError):
                status = "unproved"
        try:
            rows.append(aggregate(key, r, status))
            for label in PHASES:
                if label in r:
                    detail.append(dict(shape=name, slot=slot, arm=arm, phase=label, turn=None, remaining=None,
                                       **trusted_cost(r[label])))
            for i, t in enumerate(r.get("turns", [])):
                detail.append(dict(shape=name, slot=slot, arm=arm, phase="worker", turn=i,
                                   remaining=number(t.get("remaining")), **trusted_cost(t)))
        except (TypeError, KeyError, AttributeError, ValueError, IndexError, OverflowError):
            damaged += 1
            if rows and (rows[-1]["shape"], rows[-1]["slot"]) == (name, slot):
                rows.pop()
            rows.append(aggregate(key, {}, "unproved"))
    ok = sum(r["status"] == "ok" for r in rows)
    accepted = bool(declared and ordered and closed and not damaged and ok == len(EXPECTED))
    pairs = []
    for i, name in enumerate(SHAPES):
        for control, treatment in ((0, 1), (3, 2)):
            a, b = rows[4 * i + control], rows[4 * i + treatment]
            matched = a["status"] == b["status"] == "ok"
            pairs.append(dict(shape=name, scalar=control, runs=treatment, matched=matched, full=accepted,
                              **{k: b[k] - a[k] if matched else None for k in DIFF}))
    out.mkdir(exist_ok=False)
    write(out / "manifest.csv", [dict(provenance=provenance, declared=declared, ordered=ordered, closed=closed,
                                     damaged=damaged, planned=len(EXPECTED), proved=ok, full=accepted)])
    write(out / "trials.csv", rows)
    write(out / "charges.csv", detail)
    write(out / "pairs.csv", pairs)
    return accepted


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("receipt", type=Path)
    parser.add_argument("out", type=Path)
    source = parser.add_mutually_exclusive_group()
    source.add_argument("--overlay", type=Path)
    source.add_argument("--sha256", choices=list(PINS))
    args = parser.parse_args()
    pin = hashlib.sha256(args.overlay.read_bytes()).hexdigest() if args.overlay else args.sha256
    if pin and pin not in PINS:
        raise SystemExit("Unrecognized diagnostic source")
    if not reduce(args.receipt, args.out, PINS.get(pin, "unspecified")):
        raise SystemExit("Incomplete ledger. Inspect the aggregates and retain the enclosing disposition.")
