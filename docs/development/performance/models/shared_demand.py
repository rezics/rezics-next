"""Test an additive work model on the two measured M1 orders. SQL is a work count, not time."""
from __future__ import annotations

import csv
import json
from pathlib import Path
from statistics import mean

HERE = Path(__file__).resolve().parent
BASE = "364faf842524a"
CURRENT = "54f427599a6ee"
SOLO = ("forum", "wiki", "reading", "vote")
MIXES = {
    "concentrated votes": ("forum", "vote"),
    "unrelated votes": ("forum", "vote"),
    "shared": SOLO,
    "independent": SOLO,
}
RELEASES = ("shared release", "independent release")


def load(path=HERE / "shared_demand.csv"):
    table = {}
    with path.open() as stream:
        for row in csv.DictReader(stream):
            rev, case, order = (row.pop(key) for key in ("revision", "case", "direction"))
            row.pop("run")
            values = {key: float(value) for key, value in row.items()}
            expected = 51 if case in RELEASES else 12 * len(MIXES.get(case, (case,)))
            cell = table.setdefault(rev, {}).setdefault(order, {})
            if (case in cell or case not in (*SOLO, *MIXES, *RELEASES)
                    or values["offered"] != expected or values["ok"] != expected
                    or not 0 <= values["late"] <= expected):
                raise ValueError(f"Need complete, distinct M1 observations for {rev} {case} {order}")
            cell[case] = values
    for rev, rows in table.items():
        if set(rows) != {"forward", "reverse"} or any(len(arm) != 10 for arm in rows.values()):
            raise ValueError(f"Missing M1 observations for {rev}")
    return table


def error(truth, model):
    return 100 * abs(truth - model) / truth


def check(series, quantity):
    """Derive each price only from solo visits. Hold out both mixed identity layouts."""
    samples = []
    for order, cell in series.items():
        for case, lanes in MIXES.items():
            observed = cell[case][quantity]
            fit = sum(cell[name][quantity] for name in lanes)
            samples.append((order, case, observed, fit, error(observed, fit)))
    return {"max_error_percent": max(row[-1] for row in samples), "samples": samples}


def summary(table):
    reports = {}
    for rev, series in table.items():
        totals = [case for arm in series.values() for case in arm.values()]
        reports[rev] = {
            "offered": sum(a["offered"] for a in totals),
            "late": sum(a["late"] for a in totals),
            "sql_per_visit": {lane: mean(order[lane]["statements"] / order[lane]["offered"]
                                         for order in series.values()) for lane in SOLO},
            "statements": check(series, "statements"),
            "process_cpu_ms": check(series, "process_cpu_ms"),
        }
    # Charge the old release overhead before looking at the subsequent combined observations.
    baseline = table[BASE]
    tax = mean(cell[case]["statements"] - cell[case.removesuffix(" release")]["statements"]
               for cell in baseline.values() for case in RELEASES)
    steady = sum(reports[CURRENT]["sql_per_visit"].values()) * 12
    prediction = steady + tax
    comparison = [order[name]["statements"] for order in table[CURRENT].values() for name in RELEASES]
    return {
        "profiles": reports, "release_bundle_sql": tax, "forecast_per_release_phase": prediction,
        "observed_per_release_phase": comparison,
        "release_max_error_percent": max(error(v, prediction) for v in comparison),
    }


if __name__ == "__main__":
    print(json.dumps(summary(load()), indent=2, allow_nan=False))
