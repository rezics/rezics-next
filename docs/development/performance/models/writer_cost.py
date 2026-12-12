"""Reconcile serializable work with a complete Book offer. No account IDs or query text are exported."""
from __future__ import annotations

import argparse
import csv
import sys
from collections import Counter
from pathlib import Path

from journey_stages import distribution
from single_a_demand import read_file


def operation(summary):
    """The observable failure site does not identify the dependency that caused an abort."""
    label = summary.rsplit(" ", 1)[0].strip()
    if label.startswith("INSERT semantic.fact"):
        return "fact"
    if label.startswith("WITH access.resource_initialization"):
        return "grants"
    if "initialize_identity_birth" in label:
        return "identity"
    if "core.history_seal" in label:
        return "history"
    if "core.partition,core.outbox,editorial.write_basis" in label:
        return "fence"
    if "core.record_history_source_set" in label:
        return "record"
    if label.startswith("SET"):
        return "settings_or_drain"
    if label.startswith("COMMIT"):
        return "commit"
    return "other"


def prices(rows, summaries):
    errors, sites, calls = Counter(), Counter(), Counter()
    cause, routine = Counter(), Counter()
    holds, sql, waits, successes, timed = [], [], [], [], []
    for row in rows:
        records = row.get("errors", [])
        if len(records) >= 256:
            raise ValueError("Error ledger reached its cap")
        for key, state, _, *detail in records:
            if not 0 <= int(key) < len(summaries):
                raise ValueError("Unknown SQL submission")
            errors[state] += 1
            if state == "40001":
                sites[operation(summaries[int(key)])] += 1
                if len(detail) == 2:
                    cause[detail[0]] += 1
                    routine[detail[1]] += 1
        for key, (count, elapsed) in row["sql"].items():
            if not 0 <= int(key) < len(summaries) or count < 1 or elapsed < 0:
                raise ValueError("Invalid SQL work")
            label = summaries[int(key)]
            calls[label.split(" ", 1)[0]] += count
            if operation(label) in {"fact", "identity"}:
                calls[operation(label)] += count
        holds.append(sum(ms for kind, _, _, _, ms in row["permits"] if kind == "normal"))
        sql.append(row["queryMs"])
        waits.append(sum(a - q for k, _, q, a, _ in row["permits"] if k == "normal"))
        if row.get("timing"):
            timed.append(row["timing"])
        if row["status"] == 201:
            successes.append(row["elapsed"])
    billed = sum(holds)
    billed_failed = sum(ms for ms, row in zip(holds, rows, strict=True) if row["status"] != 201)
    return dict(
        http=len(rows), ok=len(successes), failed=len(rows) - len(successes),
        serial=errors["40001"], deadlocks=errors["40P01"], other_errors=errors.total() - errors["40001"] - errors["40P01"],
        rollbacks=calls["ROLLBACK"], sql_calls=calls.total() - calls["fact"] - calls["identity"],
        fact_calls=calls["fact"], identity_calls=calls["identity"],
        combined=sum(r.get("combinedBirth", 0) for r in rows),
        classified=cause.total(), during_write=cause["during write"], during_read=cause["during read"],
        during_commit=cause["during commit"], in_routine=routine["CheckForSerializableConflictIn"],
        out_routine=routine["CheckForSerializableConflictOut"],
        **{"at_" + k: sites[k] for k in (
            "grants", "identity", "fact", "history", "fence", "record", "settings_or_drain", "commit", "other",
        )},
        sql_s=round(sum(sql) / 1000, 3), held_s=round(billed / 1000, 3), failed_s=round(billed_failed / 1000, 3),
        wait_s=round(sum(waits) / 1000, 3), timed=len(timed), retries=sum(t["contention_retries"] for t in timed),
        **{p + "_s": round(sum(t["phases_ms"][p] for t in timed) / 1000, 3)
           for p in ("gate_wait", "transaction_body", "contention_pause", "commit")},
        **distribution("ok", successes), **distribution("hold", holds),
    )


def cohorts(arm, split=6):
    report = read_file(arm, "report")
    observed = read_file(arm, "request-work")
    start = report["windowStartMs"]
    end = start + report["durationSeconds"] * 1000
    change = start + split * 1000
    if (
        not start < change < end or report["droppedByK6"] or report["unfinished"] or report["maskedSlots"]
        or read_file(arm, "summary")["listenerCount"] != 1 or len(observed["requests"]) >= 53000
    ):
        raise ValueError("A complete single-listener issuer and trace are required")
    # The listener includes publication probes and replay. Its cohorts never replace issuer counters.
    writers = [row for row in observed["requests"] if row["route"] == "create" and start <= row["at"] < end]
    for segment, begin, stop in (("whole", start, end), ("opening", start, change), ("later", change, end)):
        rows = [row for row in writers if begin <= row["at"] < stop]
        yield dict(arm=arm.name, segment=segment, seconds=(stop - begin) / 1000, **prices(rows, observed["summaries"]))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("arms", nargs="+", type=Path)
    rows = [r for arm in parser.parse_args().arms for r in cohorts(arm)]
    writer = csv.DictWriter(sys.stdout, fieldnames=list(rows[0]), lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
