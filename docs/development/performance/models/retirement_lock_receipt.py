"""Offline retirement ledger. Keep missing arms and failures. Never export input strings or identifiers."""
import argparse
import hashlib
import json
import math
from collections import Counter
from pathlib import Path

from retirement_lock import ARMS, SHAPES, BUSY, LANES, LATE, LOSS, claim, declarations, work, write

PINS = {
    "5a5b7f3aa5f7a7dabcd6be62961abe2adc839c79b36437cc3221943472113925": "late-configured",
    "2182bd48126a2caa022567c6f29a34c3edc56e714cc5725295a10a12a1e70eb3": "late-diagnosis",
    "60a3960904defbbfd9f04a310429033f12e63dd8a54542f70249bf7f60fd4417": "prepared",
    "59b848f4585eeeabe4c4e849428b820ba7a3ba09390b27b495806c9131532548": "mounted",
}
FAILURES = ("allocation", "seed", "before", "turn", "accounting", "replay", "after", "conservation", "blocker", "cleanup")
PHASES = ("setup", "beforeAudit", "replayAudit", "afterAudit", "teardown")
TOTALS = ("ms", "cpuMs", "sql", "sqlMs", "sqlFailures", "checkouts", "checkoutMs", "gets", "found",
          "missing", "puts", "deletes", "acknowledged", "engineFailures", "engineMs", "getMs", "deleteMs",
          "locks", "unlocks", "heldMs", "pages", "mixed", "empty", "selected", "removed", "single", "runs",
          "runRows", "pageSqlMs", "singleSqlMs", "runSqlMs", "rowBudgetMs", "access", "accessMs",
          "attemptedRows", "deferred", "positive", "registered", "lateRows", "resolved", "registrationSqlMs",
          "resolutionSqlMs", "injected", "caught", "violation", "finalUpdates", "finalCommits")
PEER = ("sql", "sqlMs", "failures", "lockAttempts", "acquired", "released", "contacted", "emergency", "suppressed",
        "heldKey", "freeWriter", "waits", "waited", "targetSize", "resultSize", "holderUpperMs", "forcedMs",
        "contactToReleaseMs", "beforeContactMs", "sqlUpperMs", "witnessMs", "observedLocked", "observedOther",
        "lowerKeyMs", "upperKeyMs", "returnedWhileHeld", "resolvedBeforeDelete")
MAXIMA = ("longestHoldMs", "upperHoldMs", "longestRunMs", "longestSingleMs", "largestRun", "largest")
DIFF = ("workerMs", "mixedMs", "mixedDeleteMs", "elapsed", "idle", "watchMs", "totalMs", "cpuMs",
        "mixedCpuMs", "sql", "checkouts", "turns", "pages", "gets", "heldMs", "longestHoldMs",
        "upperHoldMs", "rowBudgetMs", "longestDmlMs", "access", "accessMs", "pageSqlMs", "walBytes",
        "armMs", "extraPeerMs", "peerSql", "peerSqlMs", "forcedMs", "holderUpperMs", "witnessMs",
        "observedLocked", "upperKeyMs", "lowerKeyMs", "attemptedRows", "deferred", "positive",
        "registrationSqlMs", "resolutionSqlMs", "longestMixedTurnMs")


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


def cut(snapshot, name, deleted, previous=None):
    n, accounts = SHAPES[name]
    final = deleted == n
    need(snapshot["state"] == ("retired" if final else "retiring"))
    need(all(snapshot[k] is True for k in ("registered", "expected", "siblingPresent", "durable")))
    need(snapshot["present"] is (deleted == 0))
    need(snapshot["old"] == snapshot["remainingExact"] == n - deleted)
    need(snapshot["live"] == snapshot["matching"] == snapshot["sibling"] == n)
    need(snapshot["checkpoints"] == snapshot["population"] == int(not final))
    need(snapshot["revisions"] == n + deleted + int(final))
    need(len(snapshot["cuts"]) == len(snapshot["siblingCuts"]) == 4)
    if previous:
        need(snapshot["siblingCuts"] == previous["siblingCuts"])
    homes = Counter((i // 16) % 4 for i in range(n))
    gone, last = Counter(), Counter()
    for i in range(deleted):
        k = (i // 16) % 4
        gone[k] += 1
        if i not in accounts:
            last[k] = homes[k] + gone[k]
    need(snapshot["floor"] == sum(last.values()))
    for k in range(4):
        lane, rev, tip, floor = snapshot["cuts"][k]
        need(lane == k and rev == homes[k] + gone[k] + int(final and k == 0))
        need(floor == last[k] and (tip == floor if last[k] else 0 <= tip <= rev))
        lane, rev, tip, floor = snapshot["siblingCuts"][k]
        need(lane == k and rev == homes[k] and 0 <= tip <= rev and floor == 0)
    if name in LATE:
        need(snapshot["late"] == dict(erased=True, fenced=deleted > 0, items=int(deleted > 0), done=int(final)))
    else:
        need(not snapshot.get("late"))


def peer_proof(name, arm, p, width):
    need(all(number(p[k]) is not None and p[k] >= 0 for k in PEER))
    need(p["failures"] == p["emergency"] == p["suppressed"] == 0)
    need(p["resolvedBeforeDelete"] == int(name in LATE))
    exposure = name in BUSY or name in LANES
    for field in ("lockAttempts", "acquired", "released", "contacted", "freeWriter"):
        need(p[field] == int(exposure))
    if not exposure:
        need(p["sql"] == int(name in LATE))
        return
    need(p["heldKey"] == int(name in BUSY))
    need(78 <= p["forcedMs"] == p["contactToReleaseMs"] <= 160)
    need(p["forcedMs"] <= p["holderUpperMs"] <= 1800 and p["targetSize"] == width)
    need(abs(p["sqlUpperMs"]*width - p["upperKeyMs"]) < .01)
    blocking = name in LANES or arm == "scalar"
    need(p["waited"] == int(blocking) and p["returnedWhileHeld"] == int(not blocking))
    if blocking:
        need(1 <= p["waits"] <= 16 and p["resultSize"] == width and p["witnessMs"] > 0)
    else:
        need(p["resultSize"] == p["waits"] == 0)
    if name in LANES:
        need(p["observedLocked"] == width and p["observedOther"] == 0)
        need(0 < p["lowerKeyMs"] <= p["upperKeyMs"])
        need(abs(p["lowerKeyMs"] - p["witnessMs"]*width) < .01)
    else:
        need(p["lowerKeyMs"] == p["observedLocked"] == 0)


def validate(name, arm, r):
    n = SHAPES[name][0]
    plan = work(name, arm)
    retry = plan["before_retry"]
    need(r["closed"] is True and r["settled"] is True and r["failure"] is None and r["rows"] == r["removed"] == n)
    need(all(number(r[k]) is not None and r[k] >= 0 for k in ("walBytes", "idle", "elapsed", "armMs", "extraPeerMs")))
    need(all(stage_ok(r[k]) for k in PHASES))
    need(r["beforeAudit"]["gets"] == r["afterAudit"]["gets"] == 2)
    need(r["replayAudit"]["gets"] == int(bool(retry)) * 2)
    cut(r["before"], name, 0)
    need(bool(r.get("replay")) == bool(retry))
    if retry:
        cut(r["replay"], name, retry, r["before"])
    cut(r["after"], name, n, r["before"])
    peer_proof(name, arm, r["peer"], plan["contested_width"])
    turns = r["turns"]
    need(1 < len(turns) <= n // 100 + 1 + int(bool(retry)))
    pos, recovered = 0, False
    for index, t in enumerate(turns):
        need(stage_ok(t))
        count = t["pages"]
        need(type(count) is int and 1 <= count <= 24)
        need(t["locks"] == t["unlocks"] == t["missing"] == count)
        need(t["gets"] == count + (index == 0))
        need(t["deletes"] == t["acknowledged"] == t["found"] == int(index == 0) and t["puts"] == 0)
        need(t["upperHoldMs"] >= t["longestHoldMs"] and t["largestRun"] <= (16 if arm == "short" else 99))
        expected = Counter()
        widths = []
        for j in range(count):
            step = claim(name, arm, pos, extra=j > 0, recovered=recovered)
            if step.read < 100 or step.mixed:
                need(j + 1 == count)
            expected["selected"] += step.read
            expected["largest"] = max(expected["largest"], step.read)
            expected["removed"] += step.removed
            expected["empty"] += int(not step.read)
            expected["mixed"] += int(step.mixed)
            expected["access"] += step.access
            expected["positive"] += step.access * int(name in LATE)
            expected["single"] += step.single
            expected["injected"] += int(step.lost)
            expected["deferred"] += int(bool(step.deferred))
            expected["runRows"] += sum(step.widths)-step.deferred
            expected["lateRows"] += int(step.access and name in LATE and not recovered)
            widths.extend(step.widths)
            pos += step.removed
            if step.lost or step.deferred:
                need(not recovered and pos == retry)
                recovered = True
        expected.update(runs=len(widths), attemptedRows=sum(widths), largestRun=max(widths, default=0))
        need(all(t[k] == v for k, v in expected.items()))
        need(t["caught"] == expected["injected"] and t["remaining"] == n - pos)
        need(t["registered"] == t["resolved"] == expected["positive"])
        final = (index == len(turns) - 1)
        need(t["finalUpdates"] == t["finalCommits"] == int(final))
        need((count == 1 and t["empty"] == 1 and pos == n) if final else t["removed"] > 0 or t["deferred"] == 1)
    need(sum_cost(turns, "access") == plan["access"] and sum_cost(turns, "caught") == int(name in LOSS))
    need(recovered == bool(retry))
    need(sum_cost(turns, "single") + sum_cost(turns, "runs") == plan["dml"])
    need(sum_cost(turns, "runRows") == plan["committed"])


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
    summary["longestMixedTurnMs"] = max((number(t.get("ms")) or 0 for t in mixed), default=0)
    summary["armMs"] = number(r.get("armMs"))
    summary["extraPeerMs"] = number(r.get("extraPeerMs"))
    summary["lateBefore"] = number((before.get("late") or {}).get("items"))
    summary["latePending"] = number((replay.get("late") or {}).get("items"))
    summary["lateResolved"] = number((after.get("late") or {}).get("done"))
    for k in PEER:
        field = ("peer" + k[0].upper() + k[1:]) if k in ("sql", "sqlMs", "failures") else k
        summary[field] = number((r.get("peer") or {}).get(k))
    return summary


def reduce(path, out, provenance):
    # The two follow-up experiments include only the failed Account scenarios.
    # Select by source pin, never from the number of returned trials.
    shapes = [name for name in SHAPES if not provenance.startswith("late-") or name in LATE]
    expected = [(name, slot, arm) for name in shapes for slot, arm in enumerate(ARMS)]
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
    declared = plan == dict(tag="plan", version=4, sequence=list(ARMS), shapes=[s for s in declarations() if s["name"] in shapes],
                            waitMs=100, holdMs=80, armLimitMs=1800, cap=16,
                            service="native-pg-opensearch", control="cdb3143d4867f",
                            candidate="occupancy", clean="range", trigger="statement")
    order = [(r.get("tag"), r.get("shape"), r.get("slot"), r.get("arm")) for r in records[1:-1]]
    ordered = order == [(tag, *key) for key in expected for tag in ("start", "trial")]
    last = records[-1] if records and records[-1].get("tag") == "complete" else {}
    costs = {k: number(last.get(k)) for k in ("elapsed", "cloneMs", "releaseMs", "peerSetupMs", "peerSetupSql")}
    closed = bool(last.get("complete") is True and last.get("failures") == 0 and costs["peerSetupSql"] == 2
                  and all(v is not None and v >= 0 for v in costs.values()))
    rows, detail = [], []
    for key in expected:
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
    accepted = bool(declared and ordered and closed and not damaged and ok == len(expected))
    pairs = []
    for i, name in enumerate(shapes):
        for ref, treatment in ((0, 1), (5, 4), (0, 2), (5, 3), (1, 2), (4, 3)):
            a, b = rows[6*i + ref], rows[6*i + treatment]
            matched = a["status"] == b["status"] == "ok"
            pairs.append(dict(shape=name, reference=ARMS[ref], treatment=ARMS[treatment], refSlot=ref,
                              treatmentSlot=treatment, matched=matched, full=accepted,
                              **{k: b[k] - a[k] if matched else None for k in DIFF}))
    out.mkdir(exist_ok=False)
    write(out / "manifest.csv", [dict(provenance=provenance, declared=declared, ordered=ordered, closed=closed,
                                     damaged=damaged, planned=len(expected), proved=ok, full=accepted, **costs)])
    write(out / "trials.csv", rows)
    write(out / "charges.csv", detail)
    write(out / "pairs.csv", pairs)
    keys = ("shape", "slot", "arm", "status", "observedLocked", "observedOther", "targetSize", "resultSize",
            "waited", "heldKey", "suppressed", "emergency", "freeWriter", "returnedWhileHeld", "holderUpperMs",
            "forcedMs", "witnessMs", "lowerKeyMs", "upperKeyMs", "rowBudgetMs", "longestDmlMs", "deferred",
            "replayOld", "removed", "afterLive", "afterExact", "elapsed", "peerSql", "peerSqlMs")
    write(out / "occupancy.csv", ({k: row[k] for k in keys} for row in rows
                                  if row["shape"] in BUSY or row["shape"] in LANES))
    return accepted


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("receipt", type=Path)
    parser.add_argument("out", type=Path)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--overlay", type=Path)
    source.add_argument("--sha256", choices=list(PINS))
    args = parser.parse_args()
    pin = hashlib.sha256(args.overlay.read_bytes()).hexdigest() if args.overlay else args.sha256
    if pin and pin not in PINS:
        raise SystemExit("Unrecognized diagnostic source")
    if not reduce(args.receipt, args.out, PINS[pin]):
        raise SystemExit("Incomplete ledger. Inspect the aggregates and retain the enclosing disposition.")
