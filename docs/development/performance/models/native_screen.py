"""Sensitivity to real source paths and out-of-sample A prices, with no network calls."""
from __future__ import annotations

import json
import math
from dataclasses import replace
from statistics import median

from unified_capacity import (
    HERE, LANES, TARGET, Design, Scenario, dot, frontier, inverse, prices, sample_table,
)


def changed_home_exposure(writes: int, p: float = 1 / 4096) -> float:
    """Average risk before each independent write, starting fresh, with no intervening repair."""
    if type(writes) is not int or writes < 0 or not 0 <= p <= 1:
        raise ValueError("Expected an integer count and a probability")
    if not writes or not p:
        return 0.0
    if p == 1:
        return (writes - 1) / writes
    # For i earlier writes the probability of an unchanged home is (1 - p)^i.
    return max(0.0, 1 + math.expm1(writes * math.log1p(-p)) / (writes * p))


def hot_writer(rate, share, submissions, reserve=0.8, other_ms=0.0):
    """Necessary mean submission price for a serialized writer at one home."""
    if not 0 < reserve <= 1 or not 0 <= share <= 1 or type(submissions) is not int or submissions < 1:
        raise ValueError("Invalid lock assumptions")
    if any(v < 0 or not math.isfinite(v) for v in (other_ms, rate)):
        raise ValueError("Invalid rate or non-wire cost")
    if not rate or not share:
        return None
    room_ms = reserve * 1000 / (rate * share) - other_ms
    return max(0.0, room_ms / submissions)


def trials(table, case):
    """Keep every price except the exchange count fixed. No speedup credited to a redesign."""
    options = {
        "first_budget": Design().exchanges,
        "detail_split": (4, 6, 8),
        "compact_writer": (4, 6, 20),
        "longer_writer": (4, 6, 28),
        "successful_leader_sql_as_exchanges": prices(table["candidate"], "sql", True),
    }
    for name, exchanges in options.items():
        plan = replace(Design(), exchanges=exchanges)
        demand = inverse(table, case, plan)
        yield name, {
            "exchanges": exchanges,
            "exchanges_per_second": demand["exchanges_per_s"],
            "bound": demand["limiting_resource"],
            "originals_per_second": demand["ceiling_rps"],
            "max_ms": frontier(table, case, "round_trip_ms", 100, plan),
        }


def forecast(stock, observed):
    """Use successful HTTP counts as given. Estimate their holds only, never original throughput."""
    train = [prices(stock[name]) for name in ("candidate", "control", "control2")]
    fixed = [median(column) for column in zip(*train, strict=True)]
    for name, arm in observed.items():
        http = [arm[lane]["http_ok"] for lane in LANES]
        actual = sum(arm[lane]["normal_ms"] for lane in LANES)
        predicted = dot(http, fixed)
        if actual <= 0:
            raise ValueError("No paid work in comparison")
        yield name, {
            "price_ms": fixed,
            "predicted_ms": predicted,
            "observed_ms": actual,
            "relative_error": (predicted - actual) / actual,
            "paid_error_ms": sum(arm[lane]["error_normal_ms"] for lane in LANES),
            "timely_per_second": [arm[lane]["timely"] / arm[lane]["seconds"] for lane in LANES],
        }


def summary():
    table = sample_table()
    case = Scenario(visits=tuple(n * 1.05 for n in TARGET))
    design = inverse(table, case)
    held_out = sample_table(HERE / "process_demand.csv")
    exposures = {}
    for writes in (32, 2000, 6300):
        risk = changed_home_exposure(writes)
        exposures[writes] = {
            "uniform": risk,
            "hot": changed_home_exposure(writes, 0.4),
            "other": changed_home_exposure(writes, 0.6 / 4095),
            "uniform_extra_slots_at_one_exchange": (
                risk * design["calls"][0] * case.imbalance * case.round_trip_ms / 1000
            ),
        }
    return {
        "price_scenarios": dict(trials(table, case)),
        "writer_max_ms_for_22": {
            share: hot_writer(case.visits[2], share, 22) for share in (1 / 4096, 0.1, 0.4, 1.0)
        },
        "home_exposure": exposures,
        "held_out": dict(forecast(table, held_out)),
    }


if __name__ == "__main__":
    print(json.dumps(summary(), indent=2, allow_nan=False))
