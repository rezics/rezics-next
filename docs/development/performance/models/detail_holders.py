"""Reconcile original D arrivals against paid Detail work and independent visibility probes.

Default units are counts, elapsed ms and summed seconds (_s). --charges splits in-window
HTTP starts by status, acquired Normal and compact trace bits. The bits describe a request
context, potentially shared by a cohort. They do not count individual property resolutions.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import re
import sys
from collections import Counter
from pathlib import Path

import offer_routes
from a_pressure import by_route, ratio
from journey_stages import distribution
from single_a_demand import read_file

ARMS = ("compact", "control", "controlr", "compactr")
STAGES = {0: "unmarked", 1: "attempt_only", 3: "hit"}
# Bun's summary includes the leading space for a statement without a leading word.
OLD = {
    "heads": " semantic.fact,semantic.adoption 6463748571510563476",
    "history": "SELECT semantic.fact,semantic.revision 4186670913189379772",
    "conceal": "WITH semantic.hidden_candidate,semantic.record_lifecycle,semantic.retraction,semantic.statement_disclosure 5622344315682197636",
    "preview": " semantic.hidden_candidate,semantic.record_lifecycle,semantic.retraction,semantic.statement_disclosure,semantic.outbound_link,semantic.fact 11520320690020173635",
}


def identity(arm):
    s, r = read_file(arm, "summary"), read_file(arm, "report")
    j = r["bookJourney"]
    reference = hashlib.sha256((arm / "frozen-book-case.json").read_bytes()).hexdigest()
    details = read_file(arm, "frozen-book-case")["details"]
    if (s["armName"] != arm.name or s["serverExit"] or s["status"] not in (0, 99) or s["durable"]
            or not r["detailBodyChecked"] or r["clientFailureRetries"] or j["fixtureSha256"] != reference
            or j["detailAcceptLanguage"] != "zh-Hant,en" or j["standaloneDetailSubjects"] != 24
            or len(details) != 24 or len({d["id"] for d in details}) != 24
            or r["mixPer20Arrivals"] != {"subject": 15, "search": 3, "create": 2}):
        raise ValueError(f"{arm.name}: incomplete or changed D fixture")
    return (s["seedSha256"], s["actorSha256"], r["actorAndSubjectSha256"], reference,
            j["standaloneDetailReferenceSha256"], r["accounts"], r["durationSeconds"], r["offeredRps"],
            r["preAllocatedVUs"], r["successfulP95BudgetMs"], s["config"], s["caps"])


def probes(arms):
    # en, after the offer. Never compare against the issuer's zh-Hant,en digest.
    bodies = {}
    for arm in arms:
        rows = read_file(arm, "holder-digests")
        bodies[arm.name] = [h if status == 200 and re.fullmatch("[0-9a-f]{64}", h or "") else None
                            for status, h, _ in rows]
    base = bodies["control"]
    shared = sum(None not in group and len(set(group)) == 1 for group in zip(*bodies.values()))
    exact = shared == 24 and all(len(values) == 24 for values in bodies.values())
    return {name: dict(en_probes=len(values), en_valid=sum(bool(v) for v in values),
                       en_match_control=sum(a is not None and a == b for a, b in zip(base, values)),
                       en_match_four=shared, en_all_24_equal=exact) for name, values in bodies.items()}


def ordinal_times(arm, r, offered):
    # Only an intact iteration ledger identifies the nominal wall-clock slots. Use the
    # full mixed rate even when other positions were masked. No correction to k6 scores.
    marker, seen, delays, valid, timely = "Mixed Scheduled Outcome ", set(), [], [], []
    log = arm / "k6.stderr"
    eligible = log.is_file() and not r["droppedByK6"] and r["dispatched"] == offered and not r["unfinished"]
    if eligible:
        with log.open() as events:
            for line in events:
                if marker not in line:
                    continue
                event = json.loads(json.loads(line)["msg"].split(marker, 1)[1])
                slot = event["ordinal"]
                if (slot in seen or not 0 <= slot < r["planned"] or slot % 20 in (3, 6, 9, 14, 16)
                        or event["name"] != "subject" or event["windowStartMs"] != r["windowStartMs"]):
                    raise ValueError(f"{arm.name}: duplicate or foreign Detail ordinal")
                seen.add(slot)
                nominal = slot * 1000 / r["offeredRps"]
                delays.append(event["steps"][0]["startedAtMs"] - event["windowStartMs"] - nominal)
                if event["correct"]:
                    valid.append(event["scoredAtMs"] - event["windowStartMs"] - nominal)
                    if event["scoredAtMs"] < event["windowStartMs"] + r["durationSeconds"] * 1000:
                        timely.append(valid[-1])
    complete = eligible and len(seen) == offered and len(valid) == r["successful"]
    if complete and len(timely) != r["successfulInWindow"]:
        raise ValueError("Issuer slots and final successful count differ")
    timely.sort()
    original = {}
    for q in (50, 95, 99):
        rank = math.ceil(offered * q / 100)
        original[f"nominal_offered_p{q}"] = timely[rank - 1] if complete and rank <= len(timely) else None
    return dict(nominal_complete=complete, **distribution("dispatch_lag", delays if complete else []),
                **distribution("nominal_exact", valid if complete else []), **original,
                nominal_within=sum(ms < r["successfulP95BudgetMs"] for ms in timely) if complete else None)


def issuer(arm, s, r):
    op = r["operations"]["subject"]
    b = op["arrivalBudget"]
    planned, masked, issued, drop = (r[k] for k in ("planned", "maskedSlots", "dispatched", "droppedByK6"))
    offered, ok, failed = b["offered"], op["successful"], op["failed"]
    if (planned != r["durationSeconds"] * r["offeredRps"] or r["profile"] != "book-journey"
            or sum(o["arrivalBudget"]["offered"] for o in r["operations"].values()) != planned
            or (s["offered"], s["issued"], s["dropped"], s["reportWindow"]) != (planned, issued, drop, r["windowStartMs"])
            or (r["successful"], r["failed"]) != (ok, failed) or issued != ok + failed + r["unfinished"]
            or ok != op["successfulInWindow"] + op["successfulAfterWindow"]
            or not 0 <= masked <= planned - offered or not 0 <= issued <= offered
            or not 0 <= b["withinBudget"] <= op["successfulInWindow"] or b["budgetMs"] != r["successfulP95BudgetMs"]):
        raise ValueError(f"{arm.name}: inconsistent arrival ledger")
    # K6 Trends time dispatch through response validation. Report every missing original separately.
    trends = {}
    for tag, key in (("issued", "latencyMs"), ("exact", "successfulLatencyMs")):
        for label, q in (("med", 50), ("p(95)", 95), ("p(99)", 99)):
            value = (op[key] or {}).get(label)
            trends[f"{tag}_p{q}"] = round(value, 3) if value is not None else None
    return dict(k6_status=s["status"], planned=planned, mask_plan=planned - offered, masked=masked,
                dropped_k6=drop, plan_residual=planned - masked - issued - drop, issued=issued,
                unissued=offered - issued, unfinished=r["unfinished"], exact=ok,
                useful_rps=ratio(op["successfulInWindow"], r["durationSeconds"]), budget_ms=b["budgetMs"],
                within=b["withinBudget"], missed=offered - b["withinBudget"], **trends, **ordinal_times(arm, r, offered))


def charges(rows, summaries, chain=False):
    permits = [p for r in rows for p in r["permits"] if p[0] == "normal"]
    calls, elapsed = Counter(), Counter()
    for r in rows:
        for token, (n, ms) in r["sql"].items():
            signature = summaries[int(token)] if int(token) >= 0 else None
            calls[signature] += n
            elapsed[signature] += ms
    result = dict(http=len(rows), normal_s=round(sum(p[4] for p in permits) / 1000, 3),
                  sql=sum(calls.values()), sql_s=round(sum(elapsed.values()) / 1000, 3),
                  lease_s=round(sum(r["leaseMs"] for r in rows) / 1000, 3), unknown_sql=calls[None])
    for name, signature in OLD.items():
        result[name + "_calls"] = calls[signature] if signature in summaries else None
        result[name + "_s"] = round(elapsed[signature] / 1000, 3) if signature in summaries else None
    result["commits"] = calls["COMMIT  9666599963978174428"]
    result["commit_ms"] = ratio(elapsed["COMMIT  9666599963978174428"], result["commits"])
    if chain:
        # Private observer normalizes only the timeout in the chained setup.
        keys = [k for k in summaries if k.startswith("COMMIT_CHAIN  ")]
        if len(keys) > 1:
            raise ValueError("Ambiguous chained setup selector")
        result["chains"] = calls[keys[0]] if keys else 0
        result["chain_ms"] = ratio(elapsed[keys[0]], result["chains"]) if keys else None
    return result


def legacy(rows, summaries, enabled):
    # The old width proxy only applies to paid successful controls with a balanced preview census.
    keys = {k: str(summaries.index(v)) for k, v in OLD.items() if summaries.count(v) == 1}
    widths, exposure = Counter(), 0
    if not enabled and len(keys) == len(OLD) and rows and not any("-1" in r["sql"] for r in rows):
        for r in rows:
            n, previews = r["sql"].get(keys["preview"], (0, 0))
            widths[n] += 1
            exposure += previews + n * sum(r["sql"].get(keys[k], (0, 0))[1] for k in ("heads", "history", "conceal"))
    valid = bool(widths) and max(widths) <= 4 and sum(w * n for w, n in widths.items()) == len(rows)
    return dict(old_exposure_s=round(exposure / 1000, 3) if valid else None,
                **{f"old_preview_{n}": widths[n] if valid else None for n in range(5)})


def cohorts(arm, start, end):
    ledger = read_file(arm, "primary-batches")
    rows = [b for b in ledger["observations"] if start <= b["at"] < end]
    widths = Counter(b["size"] for b in rows)
    if ledger["traceOverflow"] or set(widths) - {1, 2, 3, 4}:
        raise ValueError(f"{arm.name}: incomplete or changed primary batch trace")
    return dict(**{f"dispatch_{n}": widths[n] for n in range(1, 5)},
                members=sum(b["size"] for b in rows), ready=sum(b["ready"] for b in rows),
                committed=sum(b["committed"] for b in rows),
                committed_holders=sum(b["holders"] for b in rows if b["committed"]),
                aborted_multi=sum(b["ready"] >= 2 and not b["committed"] for b in rows),
                **distribution("batch", (b["elapsedMs"] for b in rows if b["committed"])))


def visibility(arm):
    case = read_file(arm, "chain-visibility")
    before = case.get("before") or {}
    answer = case.get("after") or {}
    fresh = case.get("next") or {}
    priced = before == {"status": 200, "tag": True, "fact": True, "same": True}
    crossed = bool(case.get("entered") and case.get("prior") and case.get("committed") == 1)
    def current(body):
        return body == {"status": 200, "tag": False, "fact": True, "same": True}
    return dict(start_visible=priced, withdrawal_in_flight=crossed,
                during_status=answer.get("status"), during_tag=answer.get("tag"), next_status=fresh.get("status"),
                next_tag=fresh.get("tag"), visibility_ok=bool(priced and crossed and current(answer) and current(fresh)))


def reduce_arm(arm, probes, split, chain=False):
    summary, start, end = offer_routes.interval(arm)
    report = read_file(arm, "report")
    original = issuer(arm, summary, report)
    trace = read_file(arm, "request-work")
    # D's older probe has no Search serving stream. Supply the empty stream only to the resource
    # helper's inventory guard. It still enforces recording caps, durability and CPU coverage.
    resource = offer_routes.resource_summary(arm, {"serving": [], **trace})
    all_starts = [r for r in trace["requests"] if start <= r["at"] < end]
    if any(r["route"] not in ("detail", "create", "search") for r in all_starts):
        raise ValueError(f"{arm.name}: unknown request surface")
    # Masking the scored schedule preserves the independent index visibility jobs.
    probes_seen = [r for r in all_starts if r["route"] != "detail"]
    background = charges(probes_seen, trace["summaries"])
    rows = [r for r in all_starts if r["route"] == "detail"]
    enabled = chain or arm.name.startswith("compact")
    groups = {}
    for r in rows:
        bits = r.get("compact", 0)
        # Control batches ask the empty WeakMap. Only a positive result implies the new holder.
        if r["route"] != "detail" or bits not in STAGES or (bits == 3 and not enabled):
            raise ValueError(f"{arm.name}: unexpected route or compact state")
        key = r["status"] == 200, any(p[0] == "normal" for p in r["permits"]), STAGES[bits]
        groups.setdefault(key, []).append(r)
    summaries = trace["summaries"]
    if split:
        for (ok, paid, stage), selected in sorted(groups.items()):
            yield dict(arm=arm.name, ok=ok, paid=paid, stage=stage, **charges(selected, summaries, chain))
        return
    # by_route clips occupancy at both window edges. Its hold and SQL averages follow
    # successful paid starts through drain. No-Normal successes are a follower proxy.
    pressure = next(x for x in by_route(arm) if x["lane"] == "detail")
    leaders = [r for (ok, paid, _), group in groups.items() if ok and paid for r in group]
    paid = charges(leaders, summaries, chain)
    errors = charges([r for r in rows if r["status"] != 200], summaries)
    total = charges(all_starts, summaries)
    share = ratio(len(leaders), pressure["http_ok"])
    budget = ratio((end - start) * summary["caps"]["permits"] * pressure["http_ok"],
                   pressure["offered"] * len(leaders))
    out = {**resource, **original, **probes, **cohorts(arm, start, end), **legacy(leaders, summaries, enabled)}
    for k in ("seconds", "offered", "timely", "late", "failed", "overloaded", "http_ok", "http_bad", "leaders",
              "bad_paid", "good_slots", "error_slots", "hold_ms", "hold_p50", "hold_p95", "hold_p99",
              "normal_wait_p50", "normal_wait_p95", "normal_wait_p99", "probe_p50", "probe_p95", "probe_p99"):
        out[k] = pressure[k]
    with_probes = budget * (1 - background["normal_s"] / (pressure["seconds"] * summary["caps"]["permits"]))
    out.update(hold_with_probes_ms=round(with_probes, 4),
               hold_at_reserve_ms=round(with_probes - 0.2 * budget, 4))
    out.update(visibility_http=background["http"], visibility_sql=background["sql"],
               visibility_normal_s=background["normal_s"], visibility_failures=sum(
                   r["status"] != (201 if r["route"] == "create" else 200) for r in probes_seen),
               visibility_observed=report["indexVisibility"]["observed"],
               visibility_missed=report["indexVisibility"]["failed"],
               visibility_create_failures=report["indexVisibility"]["createFailures"])
    out.update(follower_proxy=pressure["http_ok"] - len(leaders), paid_share=share, full_offer_hold_budget_ms=budget,
               sql_per_leader=pressure["sql"], all_http=total["http"], all_sql=total["sql"],
               all_sql_s=total["sql_s"], all_normal_s=total["normal_s"], unknown_sql=total["unknown_sql"],
               error_sql=errors["sql"], error_sql_s=errors["sql_s"], error_normal_s=errors["normal_s"])
    out.update({"leader_" + k: v for k, v in paid.items() if k not in ("http", "unknown_sql")})
    for stage in STAGES.values():
        for ok, label in ((True, "leader"), (False, "paid_error")):
            out[f"{label}_{stage}"] = len(groups.get((ok, True, stage), ()))
    if chain:
        expected = arm.name.startswith("compact")
        if not expected and any(k.startswith("COMMIT_CHAIN  ") for k in summaries):
            raise ValueError("Control unexpectedly ran a chained read")
        out.update(chaining=expected, **visibility(arm))
    yield out


def waves(arm):
    """Count co-ready anonymous roots. Every request keeps its own final observation and deadline."""
    _, start, end = offer_routes.interval(arm)
    requests = [r for r in read_file(arm, "request-work")["requests"]
                if start <= r["at"] < end and r["route"] == "detail"]
    signals = [s for r in requests for s in r.get("summaryReady", [])]
    if not signals:
        raise ValueError("No Summary readiness samples")
    ready = sorted(s for s in signals if s[1] > 0 and s[3])
    excluded = len(signals)-len(ready)
    # Only the first row uses the observed microtask boundary. Other rows let
    # two independent deadlines overlap at a hypothetical, delayed dispatch.
    for window in (0, .125, .25, .5, 1):
        groups = []
        for item in ready:
            at, _, wave, _ = item
            if groups:
                head = groups[-1][0]
                inside = wave == head[2] if window == 0 else at <= head[0] + window
                if inside and len(groups[-1]) < 4:
                    groups[-1].append(item)
                    continue
            groups.append([item])
        widths = Counter(map(len, groups))
        waits = []
        expired = 0
        for group in groups:
            dispatch = group[-1][0] if window == 0 or len(group) == 4 else group[0][0] + window
            waits.extend(dispatch-at for at, *_ in group)
            expired += sum(at+remaining <= dispatch for at, remaining, *_ in group)
        saved = len(ready)-len(groups)
        yield dict(arm=arm.name, window_ms=window, detail_starts=len(requests),
                   paid=sum(any(p[0] == "normal" for p in r["permits"]) for r in requests),
                   signals=len(signals), excluded=excluded, eligible=len(ready),
                   groups=len(groups), **{f"width_{n}": widths[n] for n in range(1, 5)},
                   delay_ms=round(sum(waits), 3), deadline_risk=expired,
                   max_tx_saved=saved, max_root_calls_saved=3*saved,
                   reopen_break_even=ratio(saved, len(ready)-widths[1]))
    

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("artifacts", type=Path, help="directory containing compact, control, controlr, compactr")
    parser.add_argument("--chain", action="store_true", help="both arms use compact, first and last chain")
    parser.add_argument("--waves", action="store_true", help="price co-ready anonymous Summary observations")
    parser.add_argument("--charges", action="store_true", help="nonempty status, payment and branch groups")
    args = parser.parse_args()
    arms = [args.artifacts / name for name in ARMS]
    ids = [identity(arm) for arm in arms]
    if any(i != ids[0] for i in ids):
        raise ValueError("Seed, actors, reference, schedule or service settings differ")
    windows = [offer_routes.interval(arm)[1:] for arm in arms]
    if any(a[1] > b[0] for a, b in zip(windows, windows[1:])):
        raise ValueError("The four offers do not follow the expected ABBA order")
    digests = probes(arms)
    rows = [row for arm in arms for row in (
        waves(arm) if args.waves else reduce_arm(arm, digests[arm.name], args.charges, args.chain)
    )]
    writer = csv.DictWriter(sys.stdout, fieldnames=list(rows[0]), lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)


if __name__ == "__main__":
    main()
