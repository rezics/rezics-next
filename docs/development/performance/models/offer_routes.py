"""Account for original Book visits, all listener work and the publisher's starting state."""
from __future__ import annotations

import argparse
import csv
import sys
from collections import Counter
from pathlib import Path

from public_visits import public_visits
from single_a_demand import read_file


def limits(control, trace):
    if control["listenerCount"] != 1 or len(trace["requests"]) >= 53000 or len(trace["serving"]) >= 140000:
        raise ValueError("Incomplete listener inventory")
    if any(control["config"][mode] != "on" for mode in ("fsync", "synchronous_commit", "full_page_writes")):
        raise ValueError("Database durability changed")
    caps = control["caps"]
    if (caps["connections"], caps["permits"], caps["bearer"]) != (40, 32, 4):
        raise ValueError("Unexpected service limits")


def interval(arm):
    if (arm / "public-control.json").exists():
        control = read_file(arm, "public-control")
        return control, control["readWindow"], control["finish"]
    report = read_file(arm, "report")
    return read_file(arm, "summary"), report["windowStartMs"], report["windowStartMs"] + 1000 * report["durationSeconds"]


def public_statement_window(arm, trace):
    """Attribute only SQL and listener time if the factory failed after k6.

    The two inventories bracket the whole issuer. A one-to-one count for every
    HTTP surface, including redirects and failed calls, excludes additional
    work. This fallback never supplies durability, resources or a valid exit.
    """
    if (arm / "public-control.json").exists():
        control, start, end = interval(arm)
        limits(control, trace)
        exit_code = control.get("nativeExit", 0)
        return start, end, "control" if exit_code == 0 else "failed_close"
    if "Search observation close returned" not in (arm / "http.stderr").read_text(errors="replace"):
        raise ValueError("Missing control without evidence of a failed observation close")
    start = read_file(arm, "inventory-start")["at"]
    end = read_file(arm, "inventory-end")["at"]
    expected = {r["journey"]: r["http"] for r in public_visits(arm, 120)}
    received = Counter(r["surface"] for r in trace["requests"] if start <= r["at"] < end)
    if received != expected or len(trace["requests"]) >= 53000 or len(trace["serving"]) >= 140000:
        raise ValueError("Cannot reconcile the failed listener with the issuer")
    return start, end, "inventory_failed_close"


def resources(arm):
    return resource_summary(arm, read_file(arm, "request-work"))


def resource_summary(arm, trace):
    control, start, end = interval(arm)
    limits(control, trace)
    # Use only samples inside the offer and charge the whole process over that measured span.
    samples = [p for p in trace["cpus"] if start <= p["at"] <= end]
    if len(samples) < 2 or any(t["at"] <= s["at"] for s, t in zip(samples, samples[1:])):
        raise ValueError("Incomplete CPU samples")
    span = samples[-1]["at"] - samples[0]["at"]
    cost = sum(samples[-1]["cpu"][key] - samples[0]["cpu"][key] for key in ("user", "system"))
    wal = None
    if (arm / "report.json").exists():
        def position(key):
            return int(read_file(arm, "footprint-" + key)["stats"][0]["global_wal_position"])
        wal = position("drained") - position("before")
        if wal < 0:
            raise ValueError("WAL position moved backwards")
    return dict(
        arm=arm.name, interval_ms=end - start, sampled_ms=span,
        max_gap_ms=max(b["at"] - a["at"] for a, b in zip(samples, samples[1:])),
        cpu_s=round(cost / 1e6, 3), cores=round(cost / span / 1000, 3),
        peak_mib=round(max(p["rss"] for p in samples) / 2**20, 2),
        cluster_wal_mib=round(wal / 2**20, 2) if wal is not None else None,
    )


def routes(arm):
    control, start, end = interval(arm)
    trace = read_file(arm, "request-work")
    limits(control, trace)
    offered, public_http = {}, {}
    if (arm / "report.json").exists():
        report = read_file(arm, "report")
        if report["dispatched"] != report["planned"] or report["maskedSlots"] or report["unfinished"]:
            raise ValueError("Unissued or unresolved ordinals must be reconciled separately")
        for lane, surface in (("subject", "detail"), ("search", "discovery"), ("create", "create")):
            item = report["operations"][lane]
            success = item["successfulLatencyMs"]
            offered[surface] = dict(
                offered=item["arrivalBudget"]["offered"], on_time=item["successfulInWindow"],
                late=item["successfulAfterWindow"], failed=item["failed"],
                budget_ms=item["arrivalBudget"]["budgetMs"], within=item["arrivalBudget"]["withinBudget"],
                **{"ok_p" + suffix: round(success[key], 3) if success and success[key] is not None else None
                   for key, suffix in (("med", "50"), ("p(95)", "95"), ("p(99)", "99"))},
            )
    else:
        for item in public_visits(arm, 120):
            public_http[item["journey"]] = item["http"]
            # The public ledger reports elapsed budgets. It does not prove a Book cutoff.
            offered[item["journey"]] = dict(
                offered=item["offered"], on_time=None, late=None, failed=item["failed"],
                budget_ms=200 if item["journey"] == "pagination" else 100, within=item["valid"] - item["valid_late"],
                **{"ok_p" + k: item["valid_p" + k] for k in ("50", "95", "99")},
            )
    requests = [r for r in trace["requests"] if start <= r["at"] < end]
    if not {r["surface"] for r in requests} <= offered.keys():
        raise ValueError("Unclassified in-window HTTP work")
    for surface, visits in offered.items():
        if visits["on_time"] is not None and visits["offered"] != visits["on_time"] + visits["late"] + visits["failed"]:
            raise ValueError("Unbalanced issuer counts")
        group = [r for r in requests if r["surface"] == surface]
        if surface in public_http and len(group) != public_http[surface]:
            raise ValueError("Public listener and issuer disagree")
        codes = Counter((r[3], r[4], r[7]) for r in trace["serving"] if start <= r[0] < end and r[1] == surface)
        yield dict(
            arm=arm.name, route=surface, **visits,
            http=len(group), http_errors=sum(r["status"] >= 400 for r in group),
            sql=sum(value[0] for r in group for value in r["sql"].values()),
            sql_s=round(sum(r["queryMs"] for r in group) / 1000, 3),
            lease_s=round(sum(r["leaseMs"] for r in group) / 1000, 3),
            normal_s=round(sum(p[4] for r in group for p in r["permits"] if p[0] == "normal") / 1000, 3),
            preparing=sum(n for (s, v, _), n in codes.items() if s == "capture" and v == "preparing"),
            repairing=codes["capture", "preparing", "population-repair"],
            published=codes["capture", "captured", "published-coverage"],
            lost=codes["capture", "observation_lost", "published-coverage"],
            pending=codes["final", "source_pending", None], rank_failed=codes["final", "book_rank_window_unproved", None],
            finished=codes["final", "finished", None],
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("arms", nargs="+", type=Path)
    parser.add_argument("--resources", action="store_true")
    args = parser.parse_args()
    rows = [resources(a) for a in args.arms] if args.resources else [row for a in args.arms for row in routes(a)]
    writer = csv.DictWriter(sys.stdout, fieldnames=list(rows[0]), lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
