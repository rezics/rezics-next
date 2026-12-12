"""Summarize anonymous S1 Book birth and Search timing for expanded single-listener arms.

One CSV row per input, in order. Issuer visits, listener requests and publication
attempts have different denominators. Attempt distributions use in-window ready
times. Unions include carry-in and clip to the offer. Timing matches assume the
same host clock. They cannot prove fresh writes, distinct visits or causal gains.

"movable" requires one exclusive, padded window and no predicted barrier miss.
"inside" and "possible" are the remaining inner and outer overlaps. A zero
clock_ok blanks these matches. The optimistic union ignores projected misses.
Unknown settlement blocks until drain. Recovered claims count saved waits only.
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import sys
from collections import Counter, defaultdict
from pathlib import Path


class Invalid(Exception):
    """Only fixed messages reach stderr."""


def require(ok, reason="Incomplete or inconsistent evidence"):
    if not ok:
        raise Invalid(reason)


def number(x):
    return type(x) in (int, float) and math.isfinite(x) and x >= 0


def read(arm, name):
    return json.loads((arm / (name + ".json")).read_text(encoding="utf-8"))


def quantile(values, p):
    return sorted(values)[math.ceil(len(values) * p) - 1] if values else None


def union_ms(intervals, start, stop):
    cursor, total = start, 0
    for left, right in sorted(intervals):
        total += max(0, min(stop, right) - max(cursor, left))
        cursor = max(cursor, right)
    return total


def overlap_ms(intervals, start, stop, pause):
    """Measure both instants inside the recorded union for a uniform first instant."""
    end = stop - pause
    require(start < end)
    earlier = [(a - pause, b - pause) for a, b in intervals]
    return (union_ms(intervals, start, end) + union_ms(earlier, start, end)
            - union_ms(intervals + earlier, start, end))


def births(rows, start, stop, opts):
    """Bound durable exposure between SQL submission and positive reply."""
    counts, samples = Counter(), defaultdict(list)
    inner, outer, shifted, movable = [], [], [], []

    for row in rows:
        relay, refresh = row.get("relay", {}), row.get("refresh", {})
        ready = row["ready"]
        selected = start <= ready < stop
        counts["attempts"] += selected
        for label in ("group", "fresh", "covered", "retained", "fallback", "settled", "returned"):
            counts[label] += selected and label in row

        def duration(name, left, right):
            if left is not None and right is not None:
                require(number(left) and number(right) and left <= right, "Worker clock or stage order invalid")
                if selected and name:
                    samples[name].append(right - left)

        duration("relay", relay.get("run"), relay.get("end"))
        duration("prepare", row["prepare"], ready)
        duration("publish", ready, row.get("end"))
        # A refused grouped try can fall back to individual SQL. A lost
        # grouped reply with no later retain remains a possible blocker.
        if "covered" in row and "retained" not in row:
            continue
        grouped = "fresh" in row or ("batchStart" in row and "batchEnd" not in row)
        i0 = row.get("batchStart" if grouped else "intentStart")
        if i0 is None:
            require("retained" not in row)
            continue
        duration(None, ready, i0)
        i1, j0, j1 = row.get("retained"), row.get("ownSQL", row.get("groupSQL")), row.get("settled")
        if i1 is None or j0 is None or j1 is None:
            outer.append((i0, math.inf))
            shifted.append((i0, math.inf))
            counts["uncertain"] += i0 < stop
            continue

        duration("intent", i0, i1)
        duration("inner", i1, j0)
        duration("settle_sql", j0, j1)
        duration("outer", i0, j1)
        c, e, f = row.get("ordinary"), row.get("enqueued"), refresh.get("sent")
        duration("bulk", row.get("bulkStart"), row.get("bulkEnd"))
        duration("release", row.get("bulkEnd"), row.get("released"))
        duration("queue", e, f)
        duration("refresh", f, refresh.get("ack"))
        duration("readback", row.get("readStart"), row.get("readEnd"))
        duration("resume", row.get("readEnd"), row.get("resumed"))
        # A peer can start shared settlement while this home is still parked.
        duration("post_refresh", refresh.get("ack"), j0)
        inner.append((i1, j0))
        eligible = (
            row["size"] == 1 and row["nominated"] and row.get("idle") and "group" not in row
            and "oneCopy" in row and "returned" in row and "fallback" not in row
            and all(value is not None for value in (c, e, f, refresh.get("ack"), row.get("readEnd")))
        )
        delay = 0
        if eligible:
            duration(None, c, i0)
            duration("lead", c, e)
            require(number(row["remaining"]) and row["remaining"] <= 100)
            counts["eligible"] += selected
            delay = min(opts.cap_ms, max(0, row["remaining"] - opts.lead_ms))
            if delay > 0:
                counts["paced"] += selected
                miss = e + delay + opts.jitter_ms > min(c + row["remaining"], f)
                counts["miss"] += selected and miss
                if not miss:
                    movable.append((len(outer), i1, min(i0 + delay, j0)))
        outer.append((i0, j1))
        shifted.append((min(i0 + delay, j1), j1))

    result = {k: counts[k] for k in (
        "attempts", "group", "fresh", "covered", "retained", "settled", "returned", "fallback",
        "uncertain", "eligible", "paced", "miss",
    )}
    for name in ("relay", "prepare", "lead", "intent", "bulk", "release", "queue", "refresh",
                 "readback", "resume", "post_refresh", "settle_sql", "inner", "outer", "publish"):
        values = samples[name]
        result.update({name + "_n": len(values), name + "_p50_ms": quantile(values, .5),
                       name + "_p95_ms": quantile(values, .95)})
    for name, intervals in (("inner", inner), ("outer", outer), ("shifted", shifted)):
        result[name + "_union_ms"] = union_ms(intervals, start, stop)
        result[name + "_both_60_ms"] = overlap_ms(intervals, start, stop, 60)
        if name != "shifted":
            # Durations use the same ready cohort as the quantiles. An unresolved
            # open can enlarge the measured union but has no known duration.
            result[name + "_sum_ms"] = sum(samples[name])
            result[name + "_min60_ms"] = sum(min(ms, 60) for ms in samples[name])
    result["optimistic_release_ms"] = result["outer_union_ms"] - result["shifted_union_ms"]

    def match(window):
        # Window timestamps are relative to the request's epoch start.
        left, right = window
        lo, hi = left - opts.pad_ms, right + opts.pad_ms
        if lo < start or hi >= stop:
            return "boundary"
        for index, begin, end in movable:
            if begin <= lo and hi < end and not any(
                i != index and a <= hi and b > lo for i, (a, b) in enumerate(outer)
            ):
                return "movable"
        if any(a <= lo and hi < b for a, b in inner):
            return "inside"
        return "possible" if any(a <= hi and b > lo for a, b in outer) else "clear"

    return result, match


REASONS = (
    "lost_pending_once", "lost_pending_twice", "lost_granted", "lost_empty", "lost_error",
    "lost_retain_empty", "lost_retain_error", "lost_retain_row", "lost_retain_history",
    "lost_page", "lost_other", "pending_changed", "pending_final_refused", "pending_scoped_no_cut",
    "pending_global_no_cut", "pending_overflow", "pending_unproven", "pending_other",
)


def reason(capture, final, windows, steps):
    """Use the last relevant decision. A successful retry is never a lost claim."""
    claims = [w for w in windows if w[0] == "claim"]
    retains = [w for w in windows if w[0] == "retain"]
    deltas = [w for w in windows if w[0] in ("scoped", "global")]
    last = steps[-1][0] if steps else None
    if capture == "observation_lost":
        if any(w[0] == "page" for w in windows):
            return "lost_page", None
        if retains:
            return "lost_retain_" + retains[-1][3], retains[-1] if retains[-1][3] == "empty" else None
        if claims:
            if claims[-1][3] == "pending":
                return ("lost_pending_twice" if len(claims) > 1 else "lost_pending_once"), claims[-1]
            return "lost_" + claims[-1][3], None
        return "lost_other", None
    if final == "source_pending":
        if last in ("rank-changed", "final-refused"):
            return ("pending_changed" if last == "rank-changed" else "pending_final_refused"), None
        if last == "rank-unproven":
            if deltas and deltas[-1][3] == "no-cut":
                return "pending_" + deltas[-1][0] + "_no_cut", deltas[-1]
            return ("pending_overflow" if deltas and deltas[-1][3] == "overflow" else "pending_unproven"), None
        return "pending_other", None
    return None, None


def listener(trace, start, stop, match, opts):
    ledger, counts = defaultdict(dict), Counter()
    requests = [r for r in trace["requests"] if r["surface"] == "discovery" and start <= r["at"] < stop]
    stamps = Counter(r["at"] for r in requests)
    for at, surface, _, stage, state, *_ in trace["serving"]:
        if surface == "discovery" and start <= at < stop and stage in ("capture", "final"):
            ledger[at].setdefault(stage, []).append(state)
    offsets = [r["at"] - r["start"] for r in requests]
    require(offsets, "No in-window discovery requests")
    spread = max(offsets) - min(offsets)
    clock_ok = spread <= opts.pad_ms
    for r in requests:
        at = r["at"]
        stages = ledger[at]
        if stamps[at] != 1 or any(len(seq) > 1 for seq in stages.values()):
            counts["ambiguous"] += 1
            continue
        if "capture" not in stages:
            continue
        counts["captures"] += 1
        windows, steps = r.get("rankWindows", []), r.get("rankSteps", [])
        for _, begin, end, _ in windows:
            require(number(begin) and number(end) and begin <= end, "Listener SQL clock invalid")
        claims = [w for w in windows if w[0] == "claim"]
        counts["claims"] += len(claims)
        counts["retried"] += len(claims) > 1
        if len(claims) == 2 and claims[0][3] == "pending" and claims[1][3] == "granted":
            counts["recovered"] += 1
            counts["recovered_movable"] += match((at + claims[0][1], at + claims[0][2])) == "movable"
        label, window = reason(stages["capture"][0], stages.get("final", [None])[0], windows, steps)
        if label is None:
            continue
        require(label in REASONS, "Unknown rank outcome")
        counts[label] += 1
        counts["exposed_sql"] += sum(pair[0] for pair in r["sql"].values())
        counts["exposed_lease_ms"] += r["leaseMs"]
        counts["exposed_normal_ms"] += sum(p[4] for p in r["permits"] if p[0] == "normal")
        if window is not None:
            bucket = {"claim": "claim", "retain": "retain"}.get(window[0], "delta")
            counts[bucket + "_" + match((at + window[1], at + window[2]))] += 1
    require(counts["claims"], "No instrumented rank claims")
    keys = ["ambiguous", "captures", "claims", "retried", "recovered",
            "exposed_sql", "exposed_lease_ms", "exposed_normal_ms", *REASONS]
    # Empty retentions and no-cut deltas are weaker associations than pending claims.
    timing = ["recovered_movable"] + [k + "_" + v for k in ("claim", "retain", "delta")
                                     for v in ("movable", "inside", "possible", "clear", "boundary")]
    return dict(discovery_http=len(requests), epoch_spread_ms=spread, clock_ok=int(clock_ok),
                **{k: counts[k] for k in keys}, **{k: counts[k] if clock_ok else None for k in timing})


def issuer(arm, report):
    op = report["operations"]["search"]
    budget = op["arrivalBudget"]
    require(op["successful"] + op["failed"] == budget["offered"])
    result = dict(offered=budget["offered"], completed=op["successful"], on_time=op["successfulInWindow"],
                  budget_ms=budget["budgetMs"], within_budget=budget["withinBudget"],
                  create_ok=report["operations"]["create"]["successful"])
    # Optional issuer step ledger. Never try to assign probes to visit ordinals.
    path = arm / "k6.stderr"
    counts, seen = Counter(), set()
    marker = "Mixed Scheduled Outcome "
    if path.is_file():
        with path.open(encoding="utf-8") as lines:
            for line in lines:
                if marker not in line:
                    continue
                visit = json.loads(json.loads(line)["msg"].split(marker, 1)[1])
                if visit["name"] != "search":
                    continue
                slot = visit["ordinal"]
                require(slot not in seen and visit["windowStartMs"] == report["windowStartMs"])
                seen.add(slot)
                for step in visit["steps"]:
                    counts[step["step"], "ok" if step["correct"] else step.get("code")] += 1
        require(len(seen) == budget["offered"], "Incomplete issuer step ledger")
    for page, offered in (("first", len(seen)), ("second", counts["first", "ok"])):
        require(sum(n for (step, _), n in counts.items() if step == page) == offered,
                "Issuer steps do not balance")
        for status in ("ok", "index_not_ready", "search_restart_required"):
            result[page + "_" + status] = counts[page, status] if seen else None
            offered -= counts[page, status]
        result[page + "_other"] = offered if seen else None
    return result


def reduce_arm(arm, position, opts):
    report, summary, trace, book = (read(arm, name) for name in (
        "report", "summary", "request-work", "birth-intervals",
    ))
    require(summary["listenerCount"] == 1 and report["planned"] == report["dispatched"]
            and not any(report[k] for k in ("droppedByK6", "unfinished", "maskedSlots")),
            "A complete single-listener offer is required")
    require(len(trace["requests"]) < 53000 and len(trace["serving"]) < 140000
            and len(trace["summaries"]) < 1024 and not any(r.get("rankOverflow") for r in trace["requests"])
            and not book["dropped"] and book["rows"], "Missing or truncated observer ledger")
    start = report["windowStartMs"]
    stop = start + report["durationSeconds"] * 1000
    require(number(start) and number(stop) and start < stop)
    stamps = [r["ready"] for r in book["rows"]]
    require(stamps == sorted(stamps), "Worker wall clock moved backwards")
    costs, match = births(book["rows"], start, stop, opts)
    require(costs["attempts"] or costs["outer_union_ms"], "No worker attempt intersects the offer")
    traffic = listener(trace, start, stop, match, opts)
    result = dict(arm=position, seconds=report["durationSeconds"], lead_ms=opts.lead_ms,
                  cap_ms=opts.cap_ms, jitter_ms=opts.jitter_ms, pad_ms=opts.pad_ms,
                  **issuer(arm, report), **costs, **traffic)
    require(all(v is None or number(v) for v in result.values()), "Invalid numeric aggregate")
    return {k: round(v, 3) if isinstance(v, float) else v for k, v in result.items()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("arms", nargs="+", type=Path, help="Expanded directories, numbered from 1 in input order")
    parser.add_argument("--lead-ms", type=float, default=20, help="Fixed illustrative lead. Set from a prior arm.")
    parser.add_argument("--cap-ms", type=float, default=40, help="Maximum modeled delay, 0 to 40 ms")
    parser.add_argument("--jitter-ms", type=float, default=2, help="Additional enqueue uncertainty")
    parser.add_argument("--pad-ms", type=float, default=2, help="SQL timing allowance on each side, at least 2 ms")
    opts = parser.parse_args()
    if (not all(number(x) for x in (opts.lead_ms, opts.cap_ms, opts.jitter_ms, opts.pad_ms))
            or opts.cap_ms > 40 or opts.pad_ms < 2):
        parser.error("Invalid modeling parameters")
    rows = []
    for position, arm in enumerate(opts.arms, 1):
        try:
            rows.append(reduce_arm(arm, position, opts))
        except Invalid as exc:
            parser.error(f"Input {position}. {exc}")
        except (OSError, ValueError, TypeError, LookupError, AttributeError, OverflowError):
            parser.error(f"Input {position} has missing or malformed evidence")
    writer = csv.DictWriter(sys.stdout, fieldnames=list(rows[0]), lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)


if __name__ == "__main__":
    main()
