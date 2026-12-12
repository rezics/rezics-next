"""Reconcile issuer actions with published cohorts. Export aggregate counts and delays only."""
from __future__ import annotations

import argparse
import csv
import json
import sys
from collections import Counter
from pathlib import Path

from a_pressure import quantiles
from single_a_demand import read_file


def family(rows, name):
    selected = [item for item in rows if name in item["consumer"].lower()]
    if len(selected) != 1:
        raise ValueError("Cannot identify the publisher")
    return selected[0]


def distribution(key, sample):
    return dict(zip((f"{key}_p{n}" for n in (50, 95, 99)), quantiles(sample), strict=True))


def schedule(arm):
    manifest = read_file(arm, "report")
    summary = read_file(arm, "summary")
    ranks = read_file(arm, "owner-queue-during-offer")
    ledger = read_file(arm, "native-create-births")
    count = manifest["planned"]
    begin = manifest["windowStartMs"]
    deadline = begin + manifest["durationSeconds"] * 1000
    if manifest["droppedByK6"] or manifest["unfinished"] or manifest["maskedSlots"]:
        raise ValueError("Unresolved arrival slots need an explicit ordinal map")
    if summary["reportWindow"] != begin or len(ledger["births"]) != summary["durable"]:
        raise ValueError("Mismatched cohort")
    reasons = {}
    timeouts = []
    if (arm / "http.stderr").exists():
        with (arm / "http.stderr").open() as log:
            for line in log:
                if not line.startswith("{"):
                    continue
                try:
                    event = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if event.get("event") == "book_search_restart":
                    reasons[event["request_id"]] = event["origin"]
                elif event.get("event") == "deadline_exceeded" and "contention_retries" in event:
                    timeouts.append(event["contention_retries"])
    visits = {}
    marker = "Mixed Scheduled Outcome "
    with (arm / "k6.stderr").open() as events:
        for line in events:
            if marker not in line:
                continue
            visit = json.loads(json.loads(line)["msg"].split(marker, 1)[1])
            slot = visit["ordinal"]
            if slot in visits or not 0 <= slot < count or visit["windowStartMs"] != begin:
                raise ValueError("Duplicate or foreign arrival")
            steps = visit["steps"]
            order = ["first", "second", "detail"] if visit["name"] == "search" else [visit["name"]]
            if (
                not steps or [s["step"] for s in steps] != order[:len(steps)]
                or not all(s["correct"] for s in steps[:-1])
                or visit["correct"] != (len(steps) == len(order) and steps[-1]["correct"])
                or steps[-1]["correct"] != visit["correct"]
            ):
                raise ValueError("Incomplete or inconsistent journey steps")
            visits[slot] = visit
    if len(visits) != count:
        raise ValueError("Lost issuer observations")
    out = dict(arm=arm.name, rate=manifest["offeredRps"], planned=count)
    for route in ("subject", "search", "create"):
        group = [v for v in visits.values() if v["name"] == route]
        good = [v for v in group if v["correct"]]
        in_time = sum(v["scoredAtMs"] < deadline for v in good)
        prices = [v["scoredAtMs"] - v["steps"][0]["startedAtMs"] for v in good]
        op = manifest["operations"][route]
        if (len(group), len(good), in_time) != (
            op["arrivalBudget"]["offered"], op["successful"], op["successfulInWindow"]
        ):
            raise ValueError("Issuer and original counts differ")
        out.update(distribution(route, prices))
    for name in ("first", "second", "detail", "create"):
        group = [s for v in visits.values() for s in v["steps"] if s["step"] == name]
        valid = [s for s in group if s["correct"]]
        errors = Counter(s.get("code") for s in group if not s["correct"])
        out[name + "_valid"] = len(valid)
        keys = ("deadline_exceeded", "transaction_retry_exhausted") if name == "create" else (
            "index_not_ready", "search_restart_required",
        )
        for key in (*keys, "overloaded"):
            out[name + "_" + key] = errors.pop(key, 0)
        out[name + "_other"] = sum(errors.values())
        if name != "create":
            out.update(distribution(name, [s["finishedAtMs"] - s["startedAtMs"] for s in valid]))
            expected = manifest["bookJourney"]["searchSteps"][name]["valid"]
            if len(valid) != expected["passes"] or len(group) - len(valid) != expected["fails"]:
                raise ValueError("Step outcomes disagree")
    out.update(
        first_in_budget=manifest["bookJourney"]["firstPageHttpArrivalBudget"]["withinBudget"],
        timely_durable=ledger["durableAckCount"], durable=summary["durable"],
        replay=summary["replay"]["exact"], samples=len(ranks["samples"]), gaps=len(ranks["failures"]),
    )
    for index, name in enumerate(("subject", "discovery")):
        samples = [family(s["owners"], name) for s in ranks["samples"]]
        ages = [s["oldestPendingMs"] for s in samples if s["oldestPendingMs"] is not None]
        out.update({
            name + "_peak": max((int(s["pendingPositions"]) for s in samples), default=None),
            name + "_oldest_ms": max(ages, default=None),
            name + "_missing_age": sum(int(s["missingOldestHomes"]) for s in samples),
            name + "_at_drain": family(summary["ownerQueueAtDrain"], name)["pendingPositions"],
            name + "_final": family(summary["ownerQueueAfterObservation"], name)["pendingPositions"],
            name + "_missing": family(summary["checkpoints"], name)["missing"],
            name + "_physical": summary["documents"][index],
        })
    second_restarts = [
        v for v in visits.values()
        if v["steps"][-1]["step"] == "second" and v["steps"][-1].get("code") == "search_restart_required"
    ]
    out["stock_final_unproved"] = sum(
        reasons.get(v["steps"][-1].get("requestId")) == "rank_stock_final_unproved" for v in second_restarts
    ) if (arm / "http.stderr").exists() else None
    # An impossible zero-cost repair still cannot regain a missed cutoff or undo the first page.
    first_ms = [v["steps"][0]["finishedAtMs"] - v["steps"][0]["startedAtMs"] for v in second_restarts]
    out["restart_first_min_ms"] = min(first_ms, default=None)
    out["restart_before_cutoff"] = sum(v["scoredAtMs"] < deadline for v in second_restarts)
    out["restart_first_under_100"] = sum(ms < 100 for ms in first_ms)
    out["deadline_events"] = len(timeouts) if (arm / "http.stderr").exists() else None
    out["max_retries_at_deadline"] = max(timeouts, default=None)
    out["final_sample_after_window_ms"] = round(
        max(row["observedAtMs"] for row in summary["ownerQueueAfterObservation"]) - deadline, 2
    )
    observed = manifest["indexVisibility"]
    out["probe_observed"] = observed["observed"]
    out["probe_failed"] = observed["failed"]
    out["probe_create_failures"] = observed["createFailures"]
    out["probe_searches"] = observed["searches"]
    for name in ("subject", "discovery"):
        side = observed["families"].get(name, {})
        for key in ("med", "p(95)", "p(99)", "max"):
            out[f"probe_{name}_{key}"] = (side.get("observedLatencyMs") or {}).get(key)
    return out


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("arms", nargs="+", type=Path)
    results = [schedule(arm) for arm in parser.parse_args().arms]
    writer = csv.DictWriter(sys.stdout, fieldnames=list(results[0]), lineterminator="\n")
    writer.writeheader()
    writer.writerows(results)
