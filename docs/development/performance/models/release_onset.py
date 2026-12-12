"""Reduce four M1 release ledgers and their community worker pulses. Python standard library."""
import argparse
import csv
import json
import math
import sys
from collections import Counter, defaultdict
from hashlib import sha256
from pathlib import Path

LANES = {"forum": ("following", "posts"), "wiki": ("entry", "links"),
         "reading": ("chapter", "resume"), "vote": ("vote", "vote")}
LEAD = (*LANES, "concentrated votes", "unrelated votes", "shared", "independent")
RELEASE = ("shared release", "independent release")
WRITERS = ("publish", "reply", "correction")
CALLS = {"correction": 5, "publish": 3, "reply": 2, "chapter": 2, "vote": 2}
PHASES = ("before_command", "command_overhead", "time_mint", "access_prepare", "gate_wait",
          "transaction_pool_wait", "transaction_body", "commit", "writable_wait",
          "contention_pause", "retry_admission", "request_completion")
TABLES = ("arms", "actions", "costs", "bursts", "writers", "bins", "gaps", "worker", "confirmations", "receipts")


def slots(phase, variant):
    lanes = [phase] if phase in LANES else ("forum", "vote") if phase.endswith(" votes") else LANES
    plan = [(LANES[lane][i % 2], 250 * i, 250) for i in range(12) for lane in lanes]
    if phase in RELEASE:
        plan += [(w, 1500 if w == "correction" and variant == "offset" else 750, 1000) for w in WRITERS]
    return plan


def load(path):
    raw = path.read_bytes() if path.is_file() else b""
    data = [json.loads(line) for line in raw.splitlines()]
    return data, sha256(raw).hexdigest() if raw else None


def quantiles(key, values, offered):
    # Unknown, failed and incomplete slots occupy the slow end of the offered denominator.
    items = sorted(values)
    return {f"{key}p{p}_ms": items[i-1] if 0 < i <= len(items) else None
            for p in (50, 95, 99) for i in [math.ceil(offered*p/100)]}


def original(a):
    return 750 if a["name"] in WRITERS else a["dueMs"]


def score(actions):
    issued = [a for a in actions if a["dispatchedMs"] is not None]
    completed = [a for a in issued if a["completedMs"] is not None]
    good = [a for a in completed if not a["failed"]]
    unknown = sum(a.get("missing", False) for a in actions)
    out = dict(offered=len(actions), unknown=unknown, unissued=len(actions)-len(issued)-unknown,
               unfinished=len(issued)-len(completed), failed=len(completed)-len(good), correct=len(good))
    for prefix, due in (("", original), ("shifted_", lambda a: a["dueMs"])):
        times = [a["completedMs"]-due(a) for a in good]
        late = sum(t > a["budgetMs"] for a, t in zip(good, times))
        out.update({prefix+"timely": len(good)-late, prefix+"late": late,
                    prefix+"max_dispatch_ms": max((a["dispatchedMs"]-due(a) for a in issued), default=None),
                    **quantiles(prefix, times, len(actions))})
    return out


def calls(actions):
    return [h for a in actions for h in a["http"]]


def cost(hs):
    timed = [h["timing"] for h in hs if h["timing"]]
    errors = Counter(e["code"] for h in hs for e in h["errors"])
    waits = [(key, w) for h in hs for key, w in h["waits"].items()]
    out = dict(http=len(hs), responses=sum(h["status"] is not None for h in hs),
               non_2xx=sum(h["status"] is not None and not 200 <= h["status"] < 300 for h in hs),
               timed=len(timed), retries=sum(t["contention_retries"] for t in timed),
               errors=sum(errors.values()), errors_40001=errors["40001"], errors_40P01=errors["40P01"],
               **{k: sum(h[k] for h in hs) for k in ("sql", "ended", "serializable", "rollback", "commit")},
               kernel_ms=sum(h["kernelMs"] or 0 for h in hs), sync_ms=sum(h["syncMs"] or 0 for h in hs),
               busy_ms=sum(h["busyMs"] for h in hs), sql_ms=sum(h["sumMs"] for h in hs),
               max_sql_ms=max((h["maxMs"] for h in hs), default=None))
    for lane in ("checkout", "admission"):
        group = [w for key, w in waits if (key == "checkout") == (lane == "checkout")]
        for k, label in (("n", "_n"), ("failed", "_failed"), ("sumMs", "_ms")):
            out[lane+label] = sum(w[k] for w in group)
        out[lane+"_max_ms"] = max((w["maxMs"] for w in group), default=0)
    for key in PHASES:
        out[key+"_ms"] = sum(t["phases_ms"][key] for t in timed)
    return out


def heartbeat(frame, lo, hi):
    ticks = [0, *frame["ticks"], frame["endMs"]]
    gaps = [max(0, min(b, hi)-max(lo, a+frame["interval"])) for a, b in zip(ticks, ticks[1:])]
    cpu = list(zip(frame["cpu"], frame["cpu"][1:]))
    return dict(loop_gap_ms=sum(gaps), max_loop_gap_ms=max(gaps),
                cpu_us_lo=sum(y-x for (a, x), (b, y) in cpu if a >= lo and b <= hi),
                cpu_us_hi=sum(y-x for (a, x), (b, y) in cpu if a < hi and b > lo))


def pulse_bounds(pulses, lo=None, hi=None):
    # Worker clocks are integer wall milliseconds. Never add adjacent upper bounds.
    covered = bool(pulses) and (lo is None or pulses[0]["from"] <= lo < hi <= pulses[-1]["until"])
    whole = overlap = pulses
    if lo is not None:
        overlap = [p for p in pulses if p["from"] < hi and p["until"] > lo]
        whole = [p for p in overlap if p["from"] >= lo and p["until"] <= hi]
    out = dict(covered=int(covered))
    for label, group in (("lo", whole), ("hi", overlap)):
        totals = {key: sum(p[key] for p in group) for key in ("issued", "ended", "cpuUs", "sqlMs",
                  "reactions", "reactionsCommitted", "kindSteps", "aggregateSql", "aggregateMs")}
        errors = sum((Counter(p["codes"]) for p in group), Counter())
        totals.update(errors=sum(errors.values()), errors_40001=errors["40001"], errors_23505=errors["23505"])
        out.update({k+"_"+label: v if covered else None for k, v in totals.items()})
    for k in ("waiting", "busy", "inFlight", "spanMs", "maxSqlMs"):
        out[k+"_peak"] = max((p[k] for p in overlap if p[k] is not None), default=None) if covered else None
    return out


def phase_actions(phase, plan):
    observed = {(a["name"], a["dueMs"], a["budgetMs"]): a for a in phase.get("attempts", [])}
    if len(observed) != len(phase.get("attempts", [])) or set(observed)-set(plan):
        raise ValueError("duplicate or off-schedule attempt")
    return [observed.get((k, due, budget), dict(name=k, dueMs=due, budgetMs=budget, missing=True,
            dispatchedMs=None, completedMs=None, failed=False, http=[])) for k, due, budget in plan]


def direct_overlap(frame, actions):
    """Sensitivity at fixed queues. Count only excess over a 10 ms tick on gaps with over 60 ms excess."""
    samples = [0, *frame["ticks"], frame["endMs"]]
    pairs = [(a + frame["interval"], min(b, frame["visitMs"])) for a, b in zip(samples, samples[1:])]
    gaps = [(a, b) for a, b in pairs if b-a > 60]
    late = 0
    recovered = 0
    for action in actions:
        finish = action["completedMs"]
        if action["failed"] or finish is None or action["dispatchedMs"] is None:
            continue
        due = original(action)
        overrun = finish - due - action["budgetMs"]
        if overrun > 0:
            late += 1
            overlap = sum(max(0, min(finish, b)-max(due, a)) for a, b in gaps)
            recovered += overlap >= overrun
    return dict(offered=len(actions), late=late, gaps=len(gaps), excess_ms=sum(b-a for a, b in gaps),
                recoverable=recovered, remaining=late-recovered)


def windows(tables, source, phase, actions, pulses):
    ordinary = [a for a in actions if a["name"] not in WRITERS]
    writes = [a for a in actions if a["name"] in WRITERS]
    frame = phase.get("frame")
    hs = calls(actions)
    if frame:
        for group, arrivals in (("ordinary", ordinary), ("writers", writes)):
            tables["gaps"].append(dict(source, group=group, **direct_overlap(frame, arrivals)))
    for a in writes:
        h = a["http"][0] if a["http"] else {}
        key = "publication" if a["name"] == "publish" else a["name"]
        lag = phase.get("lag", {})
        start, first = h.get("startMs"), h.get("firstSqlMs")
        tables["writers"].append(dict(source, writer=a["name"], due_ms=750, shifted_due_ms=a["dueMs"],
            dispatch_ms=a["dispatchedMs"], completion_ms=a["completedMs"], ack_ms=lag.get(key+"Ack"),
            readback_ms=lag.get(key+"Readback"), chain_http=len(a["http"]), chain_sql=sum(c["sql"] for c in a["http"]),
            **score([a]), h1_start_ms=start, h1_first_sql_ms=first,
            h1_to_first_sql_ms=first-start if first is not None else None,
            h1_pre_sql_gap_ms=heartbeat(frame, start, first)["loop_gap_ms"] if frame and first is not None else None,
            h1_end_sql_ms=h.get("lastSqlMs"), h1_max_sql_start_ms=h.get("maxAtMs"),
            **{"h1_"+k: v for k, v in cost(a["http"][:1]).items()}))
    for lo in range(0, 3000, 750):
        batch = [a for a in ordinary if lo <= a["dueMs"] < lo+750]
        tables["bursts"].append(dict(source, from_ms=lo, until_ms=lo+750, **score(batch),
                                     http=len(calls(batch)), sql=sum(h["sql"] for h in calls(batch))))
    if not frame:
        return
    for i in range(math.ceil(frame["visitMs"]/250)):
        lo, hi = i*250, min((i+1)*250, frame["visitMs"])
        step = next((s for s in phase["voteSteps"] if s["index"] == i), {})
        due = [a for a in ordinary if a["dueMs"] == lo]
        worker = pulse_bounds(pulses, frame["wall"]+lo, frame["wall"]+hi)
        def issues(items):
            return sum(h["bins"][i] or 0 for h in items if i < len(h["bins"]))
        starts = {a["name"]+"_h1_sql": issues(a["http"][:1]) for a in writes}
        tables["bins"].append(dict(source, from_ms=lo, until_ms=hi, ordinary_due=len(due),
            ordinary_late=score(due)["late"], vote_queue_ms=step.get("queuedMs"), vote_ack_ms=step.get("ackMs"),
            vote_readback_ms=step.get("readbackMs"), issued_sql=issues(hs), **starts,
            active_writers=sum(a["dispatchedMs"] is not None and a["dispatchedMs"] < hi and
                               (a["completedMs"] is None or a["completedMs"] > lo) for a in writes),
            sql_failures=sum(lo <= e["at"] < hi for h in hs for e in h["errors"]),
            **heartbeat(frame, lo, hi), **{"worker_"+k: worker[k] for k in
                ("issued_lo", "issued_hi", "cpuUs_lo", "cpuUs_hi", "waiting_peak")}))


def aggregate(root, prepared):
    prefix, left, right = ("compile", "lazy", "prepared") if prepared else ("onset", "together", "offset")
    tables, slots_by_arm, begin_times = defaultdict(list), {}, []
    for index, (variant, order) in enumerate(((left, "forward"), (right, "forward"),
                                             (right, "reverse"), (left, "reverse")), 1):
        tag = f"m1-{prefix}-{index}-{variant}-{order}"
        rows, digest = load(root / (tag+".jsonl"))
        pulses, worker_digest = load(root / (tag+"-worker.jsonl"))
        info = dict(arm=index, variant=variant, direction=order)
        begin = next((r for r in rows if r["event"] == "begin"), {})
        begin_times.append(begin.get("started", 0))
        expected = [*LEAD, *(RELEASE if order == "forward" else RELEASE[::-1])]
        expected_vote = expected[3:]
        plans = [r for r in rows if r["event"] == "plan"]
        phases = [r for r in rows if r["event"] in ("phase", "drainFailed")]
        conv = [r for r in rows if r["event"] == "convergence"]
        if len({p["name"] for p in phases}) != len(phases) or any(p["name"] not in expected for p in phases):
            raise ValueError("unexpected or repeated phase")
        valid = (begin.get("variant") == variant and begin.get("order") == order and
                 begin.get("offered") == 294 and begin.get("votes") == 84 and
                 all(sum(e["event"] == k for e in rows) == 1 for k in ("begin", "passed")) and
                 [p["name"] for p in phases] == [p["name"] for p in plans] == expected and
                 [p["name"] for p in conv] == expected_vote and
                 all(Counter(map(tuple, p["plan"])) == Counter(slots(p["name"], variant)) for p in plans))
        gaps = sum(a["until"] != b["from"] for a, b in zip(pulses, pulses[1:]))
        skew = max((abs(p["until"]-p["from"]-p["spanMs"]) for p in pulses), default=None)
        life = pulse_bounds(pulses)
        tables["worker"].append(dict(info, phase="all", exposure=0, window="lifetime", **life))
        valid &= (bool(pulses) and not gaps and skew < 5 and life["issued_lo"] == life["ended_lo"] > 0 and
                  life["reactionsCommitted_lo"] == 84 and life["kindSteps_lo"] == 112 and life["aggregateSql_lo"] == 84)
        slots_by_arm[index] = []
        for number, name in enumerate(expected):
            exposure = max(0, number-7)
            source = dict(info, phase=name, exposure=exposure)
            ph = next((p for p in phases if p["name"] == name), {})
            actions = phase_actions(ph, slots(name, variant))
            slots_by_arm[index] += [(exposure, a) for a in actions]
            metrics, results = cost(calls(actions)), score(actions)
            frame = ph.get("frame")
            maintenance = ph.get("maintenancePending", [None, None])
            residual = ph["statementsDuringVisits"]-metrics["sql"] if ph else None
            offset = frame["endWall"]-frame["wall"]-frame["endMs"] if frame else None
            valid &= bool(frame and abs(offset) < 5 and ph["event"] == "phase" and residual == 0 and
                          results["correct"] == len(actions) and
                          all(len(a["http"]) == CALLS.get(a["name"], 1) for a in actions) and
                          metrics["responses"] == metrics["timed"] == metrics["http"] and not metrics["non_2xx"] and
                          metrics["ended"] == metrics["sql"] and
                          all(sum(v or 0 for v in h["bins"]) == h["sql"] for h in calls(actions)))
            tables["costs"].append(dict(source, **results, **metrics, residual_sql=residual,
                visit_ms=ph.get("elapsedMs"), drain_ms=ph.get("drainMs"), wall_skew_ms=offset,
                visit_cpu_ms=sum(ph["processCpuUs"].values())/1000 if ph else None,
                maintenance_before=maintenance[0], maintenance_after=maintenance[1],
                partition_advance=ph.get("partitionAdvance"), workflow_rows_delta=ph.get("workflowRowsDelta")))
            if frame:
                for window, lo, hi in (("visits", 0, frame["visitMs"]), ("drain", frame["visitMs"], frame["endMs"])):
                    bounds = pulse_bounds(pulses, frame["wall"]+lo, frame["wall"]+hi)
                    valid &= bool(bounds["covered"])
                    tables["worker"].append(dict(source, window=window, **bounds))
            if exposure:
                windows(tables, source, ph, actions, pulses)
            if name in expected_vote:
                c = next((r for r in conv if r["name"] == name), {})
                steps = ph.get("voteSteps", [])
                ok = c.get("current") and c["checks"] == 3 and c["rejected"] == c["unknown"] == 0
                valid &= bool(ok and sorted(s["index"] for s in steps) == list(range(12)))
                tables["confirmations"].append(dict(source, groups_confirmed=int(bool(ok)),
                    checks=c.get("checks"), rejected=c.get("rejected"), unknown=c.get("unknown"),
                    check_ms=c.get("elapsedMs"), check_sql=c.get("statements"), vote_steps=len(steps),
                    queued_ms=sum(s["queuedMs"] for s in steps), ack_ms=sum(s["ackMs"] for s in steps),
                    readback_ms=sum(s["readbackMs"] for s in steps)))
        tables["receipts"].append(dict(info, complete=int(valid), ledger_sha256=digest,
            worker_sha256=worker_digest, phases=len(phases), plans=len(plans), pulses=len(pulses),
            pulse_gaps=gaps, max_worker_skew_ms=skew))
    ordered = all(begin_times) and all(a < b for a, b in zip(begin_times, begin_times[1:]))
    for row in tables["receipts"]:
        row["in_order"] = int(ordered)
    for arm, variant, indices in [(i, r["variant"], (i,)) for i, r in enumerate(tables["receipts"], 1)] + [
            ("both", left, (1, 4)), ("both", right, (2, 3)), ("total", "all", (1, 2, 3, 4))]:
        batch = [item for i in indices for item in slots_by_arm[i]]
        actions = [a for _, a in batch]
        def sub(table):
            return [r for r in tables[table] if r["arm"] in indices]
        confirmations, phases = sub("confirmations"), sub("costs")
        tables["arms"].append(dict(arm=arm, variant=variant, files=len(indices),
            complete=int(ordered and all(r["complete"] for r in sub("receipts"))),
            **score(actions), **cost(calls(actions)), planned_http=422*len(indices),
            visit_cpu_ms=sum(p["visit_cpu_ms"] or 0 for p in phases),
            drain_ms=sum(p["drain_ms"] or 0 for p in phases),
            confirmations=sum(c["groups_confirmed"] for c in confirmations),
            checks=sum(c["checks"] or 0 for c in confirmations), check_sql=sum(c["check_sql"] or 0 for c in confirmations)))
        if arm != "both":
            continue
        groups = defaultdict(list)
        for i in indices:
            for exposure, action in slots_by_arm[i]:
                if exposure:
                    groups[RELEASE[exposure-1 if i < 3 else 2-exposure]].append(action)
        for exposure, a in batch:
            key = ("lead", "first", "second")[exposure]
            for label in (key, a["name"], "all"):
                groups[label].append(a)
            if exposure:
                groups["release"].append(a)
                if a["name"] not in WRITERS:
                    groups[key+"_ordinary"].append(a)
                    if 750 <= a["dueMs"] < 1500:
                        groups[key+"_ordinary_750_1499"].append(a)
                else:
                    groups["writers"].append(a)
        for name, group in groups.items():
            hs = calls(group)
            tables["actions"].append(dict(variant=variant, group=name, **score(group), http=len(hs),
                                           sql=sum(h["sql"] for h in hs)))
    return tables


def export(rows, stream):
    writer = csv.DictWriter(stream, fieldnames=list(rows[0]), lineterminator="\n")
    writer.writeheader()
    for row in rows:
        writer.writerow({k: round(v, 3) if isinstance(v, float) else v for k, v in row.items()})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path, help="directory containing the four M1 ledger pairs")
    parser.add_argument("table", choices=TABLES, nargs="?", default="arms")
    parser.add_argument("--prepared", action="store_true", help="lazy/prepared ABBA arms, all writes due at 750 ms")
    parser.add_argument("--out", type=Path, help="write all tables to this directory instead of stdout")
    args = parser.parse_args()
    tables = aggregate(args.root, args.prepared)
    if not args.out:
        if tables[args.table]:
            export(tables[args.table], sys.stdout)
        return
    args.out.mkdir(parents=True, exist_ok=True)
    for key in TABLES:
        with (args.out / (("compile_" if args.prepared else "onset_")+key+".csv")).open("w", newline="") as stream:
            if tables[key]:
                export(tables[key], stream)


if __name__ == "__main__":
    main()
