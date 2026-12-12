"""Inverse capacity tests for the mounted three-step Search journey. No network traffic."""
from __future__ import annotations

import argparse
import csv
import json
import math
from dataclasses import dataclass, replace
from pathlib import Path


HERE = Path(__file__).resolve().parent
ORDER = "DDDSDDCDDSDDDDSDCDDD"
LANES = ("detail", "search", "create")
KINDS = "DSC"
TARGET = (750, 150, 100)
LIMITS = dict(normal=32, sessions=40, bearer=4, listener=1, cpu=11, device=1,
              publishers=9, subject_grants=3, discovery_grants=2, worker_sessions=10,
              hot_writer=1, hot_publisher=1, pits=300)


def mix(visits):
    """One Search means two exact ordered pages and one independently graded Detail."""
    detail, search, create = visits
    return detail + search, 2 * search, create


def dot(left, right):
    return sum(a * b for a, b in zip(left, right, strict=True))


def sample_table(path=HERE / "single_a_demand.csv"):
    table = {}
    runs = {}
    with path.open() as stream:
        for row in csv.DictReader(stream):
            run = row.pop("run")
            arm = row.pop("arm")
            route = row.pop("route")
            record = {key: float(x) for key, x in row.items()}
            record["missing"] = record["offered"] - record["successful"] - record["failed"] - record["dropped"]
            record["late"] = record["successful"] - record["timely"]
            if runs.setdefault(arm, run) != run:
                raise ValueError("Arm identifier reused across runs")
            group = table.setdefault(arm, {})
            if (route not in LANES or route in group or any(n < 0 or not math.isfinite(n) for n in record.values())
                    or record["leaders"] > record["http_ok"] or record["http_ok"] > record["http_starts"]
                    or any(record[k] == 0 for k in ("seconds", "leaders", "http_ok"))):
                raise ValueError(f"Inconsistent calibration for {run} {arm} {route}")
            group[route] = record
    for arm, series in table.items():
        if len({r["seconds"] for r in series.values()}) != 1:
            raise ValueError(f"Mixed windows in {arm}")
    return table


def prices(arm, field="normal_ms", distinct=False):
    numerator, divisor = ({"normal_ms": "normal_leader_ms", "lease_ms": "lease_leader_ms",
                           "sql": "sql_leader"}[field], "leaders") if distinct else (field, "http_ok")
    return tuple(arm[lane][numerator] / arm[lane][divisor] for lane in LANES)


def current(arm, visits=TARGET):
    calls = mix(visits)
    normal = prices(arm)
    parts = [count * price / 1000 for count, price in zip(calls, normal)]
    return {
        "successful_http_normal_ms": normal,
        "journey_normal_ms": [normal[0], normal[0] + 2 * normal[1], normal[2]],
        "normal": sum(parts),
        "components": parts,
        "normal_distinct": dot(calls, prices(arm, distinct=True)) / 1000,
        "sessions": dot(calls, prices(arm, "lease_ms")) / 1000,
        "sql_per_second": dot(calls, prices(arm, "sql")),
        "sql_per_second_distinct": dot(calls, prices(arm, "sql", True)),
        "observed_slots": sum(r["occupied_ms"] / r["seconds"] / 1000 for r in arm.values()),
        "observed_correct_per_second": [arm[k]["timely"] / arm[k]["seconds"] for k in LANES],
        "missing": sum(r["missing"] for r in arm.values()),
    }


@dataclass(frozen=True)
class Design:
    """Prices are hypothetical ceilings for a replacement. They are never extracted as measured timings."""
    # Each vector below is per HTTP call: Detail, one Search page, one Create.
    exchanges: tuple = (3, 6, 8)
    fixed_hold_ms: tuple = (3, 6, 36)
    session_base_ms: tuple = (0, 1, 31)
    auth_ms: tuple = (0, 0.5, 2)
    http_cpu_ms: tuple = (0.65, 1.2, 2)
    total_cpu_ms: tuple = (2, 6.2, 8.8)
    read_pages: tuple = (1, 4, 8)
    write_pages: tuple = (0, 0, 20)
    wal_pages: tuple = (0, 0, 12)
    flushes: tuple = (0, 0, 1)
    # Both publishers pay these prices independently on EVERY creation.
    publication_ms: float = 14
    publication_db_ms: float = 12
    publication_cpu_ms: float = 4.15
    fixed_cpu_cores: float = 1.25
    fixed_device_ms_s: float = 60
    critical_ms: float = 10
    hot_fraction: float = 0.4
    # An exact fallback adds its entire cost, even after all fast-path work was spent.
    fallback_cpu_ms: tuple = (25, 138.53, 65)
    fallback_http_cpu_ms: tuple = (12, 50.28, 25)
    fallback_reads: tuple = (8, 32, 16)
    fallback_writes: tuple = (0, 0, 40)
    fallback_wal: tuple = (0, 0, 20)


@dataclass(frozen=True)
class Scenario:
    visits: tuple = TARGET
    listeners: int = 2
    imbalance: float = 1.1
    budget: float = 0.8
    round_trip_ms: float = 2.0
    fallback: float = 0.005
    # Fraction of the expensive path's work after an exact replacement, across resource types.
    residual: float = 1
    read_us: float = 35
    write_us: float = 79
    sync_us: float = 220
    extra_detail_reads: float = 0
    # A context is a shard-level open reader on the limiting node.
    retained_per_journey: float = 0.003
    retention_seconds: float = 300
    active_context_seconds: float = 0.1
    other_pits: float = 0


def validate(s):
    if (len(s.visits) != 3 or type(s.listeners) is not int or s.listeners not in (1, 2, 4)
            or not 0 < s.budget <= 1 or not 0 <= s.fallback <= 1 or not 0 <= s.residual <= 1
            or not 1 <= s.imbalance or not sum(s.visits)
            or any(x < 0 or not math.isfinite(x) for x in (*s.visits, s.round_trip_ms, s.retention_seconds,
                    s.retained_per_journey, s.read_us, s.write_us, s.sync_us, s.extra_detail_reads,
                    s.other_pits, s.active_context_seconds, s.imbalance))):
        raise ValueError("Invalid rates, service prices or resource allocation")


def inverse(table, scenario=Scenario(), plan=Design()):
    """Affine resource demand. An infeasible price rejects a design at this point, not all implementations."""
    s = scenario
    validate(s)
    for field, spec in vars(plan).items():
        if isinstance(spec, tuple):
            if len(spec) != 3 or any(value < 0 or not math.isfinite(value) for value in spec):
                raise ValueError(f"Invalid route prices in {field}")
        elif spec < 0 or not math.isfinite(spec):
            raise ValueError(f"Invalid service price in {field}")
    if plan.hot_fraction > 1 or plan.publication_ms < plan.publication_db_ms:
        raise ValueError("Invalid hot fraction or publication lease")
    # Use the highest successful leader price per route across three frozen stock windows.
    stock = [table[key] for key in ("candidate", "control", "control2")]
    def stress(field):
        return tuple(max(prices(a, field, field != "bearer_ms")[i] for a in stock) for i in range(3))
    calls = mix(s.visits)
    births = s.visits[2]
    publications = births * 2
    skew = min(s.imbalance, s.listeners)
    normal = [fixed + n * s.round_trip_ms for n, fixed in zip(plan.exchanges, plan.fixed_hold_ms)]
    leases = [fixed + n * s.round_trip_ms for n, fixed in zip(plan.exchanges, plan.session_base_ms)]
    def ms(base, extra):
        return (dot(calls, base) + s.fallback * s.residual * dot(calls, extra)) / 1000
    def disk(read, write, wal, sync):
        return (read * s.read_us + (write + wal) * s.write_us + sync * s.sync_us) / 1000
    front_io = [disk(*row) for row in zip(plan.read_pages, plan.write_pages, plan.wal_pages, plan.flushes)]
    extra_io = [disk(*row) for row in zip(plan.fallback_reads, plan.fallback_writes,
                                         plan.fallback_wal, plan.flushes)]
    front_io[0] += s.extra_detail_reads * s.read_us / 1000
    # Report the busiest listener's load relative to its share of each split resource.
    # Grant slices test a 3/2/4 service allocation. The native scheduler does not reserve these slots.
    demand = {
        "normal": skew * ms(normal, stress("normal_ms")),
        "sessions": skew * ms(leases, stress("lease_ms")),
        "bearer": skew * ms(plan.auth_ms, stress("bearer_ms")),
        "listener": skew * ms(plan.http_cpu_ms, plan.fallback_http_cpu_ms) / s.listeners,
        "cpu": ms(plan.total_cpu_ms, plan.fallback_cpu_ms) + publications * plan.publication_cpu_ms / 1000,
        "device": ms(front_io, extra_io) + publications * disk(3, 7, 3, 1) / 1000,
        "publishers": publications * plan.publication_ms / 1000,
        "subject_grants": births * plan.publication_ms / 1000,
        "discovery_grants": births * plan.publication_ms / 1000,
        "hot_publisher": births * plan.hot_fraction * plan.publication_ms / 1000,
        "worker_sessions": publications * plan.publication_db_ms / 1000,
        "hot_writer": births * plan.hot_fraction * plan.critical_ms / 1000,
        "pits": s.visits[1] * (s.active_context_seconds + s.retained_per_journey * s.retention_seconds),
    }
    fixed = {"cpu": plan.fixed_cpu_cores, "device": plan.fixed_device_ms_s / 1000, "pits": s.other_pits}
    axes = {}
    for key, d in demand.items():
        limit = LIMITS[key]
        baseline = fixed.get(key, 0)
        free = limit * s.budget - baseline
        factor = 0 if free < 0 else free / d if d > 0 else None
        axes[key] = {"load": d + baseline, "capacity": limit, "fraction": (d + baseline) / limit,
                     "at_budget_rps": sum(s.visits) * factor if factor is not None else None}
    cap, key = min(
        ((v["at_budget_rps"], k) for k, v in axes.items() if v["at_budget_rps"] is not None),
        default=(None, None),
    )
    return {"limiting_resource": key, "ceiling_rps": cap, "inside": cap is None or cap >= sum(s.visits),
            "resources": axes, "calls": calls, "normal_hold_ms": normal, "session_ms": leases,
            "fallback_hold_ms": tuple(t * s.residual for t in stress("normal_ms")), "exchanges_per_s": dot(calls, plan.exchanges)}


def frontier(table, scenario, name, maximum, plan=Design()):
    """Largest feasible value of a nonnegative, monotone cost or fall-through probability."""
    def result(value):
        return inverse(table, replace(scenario, **{name: value}), plan)
    if not result(0)["inside"]:
        return None
    if result(maximum)["inside"]:
        return maximum
    lo, hi = 0.0, maximum
    for _ in range(48):
        mid = (hi + lo) / 2
        if result(mid)["inside"]:
            lo = mid
        else:
            hi = mid
    return lo


def context_pressure(opens_per_second, seconds, capacity=300, initial=0, budget=0.8):
    """Fixed lifetime, uniform opens, one physical context per open. No renewal or early close."""
    if min(opens_per_second, seconds, capacity, initial) < 0 or not 0 < budget <= 1 or not capacity:
        raise ValueError("Invalid retained context scenario")
    plateau = opens_per_second * seconds
    return {"steady": plateau, "fill_seconds": max(0, capacity - initial) / opens_per_second
            if opens_per_second and initial + plateau > capacity else None,
            "allowed_lifetime": max(0, capacity * budget - initial) / opens_per_second
            if opens_per_second else None}


def recovery(births, pause, grant_ms, grants=9, lanes=2):
    """Fluid lower bound on the catch-up interval once a complete publication pause ends."""
    if min(births, pause) < 0 or min(grant_ms, grants, lanes) <= 0:
        raise ValueError("Invalid publication scenario")
    rate = grants * 1000 / grant_ms
    arrivals = lanes * births
    return {"work_per_second": arrivals, "service_per_second": rate, "owed": arrivals * pause,
            "drain_seconds": arrivals * pause / (rate - arrivals) if rate > arrivals else None}


def route_thresholds(estimate, scenario):
    """Extra fallback probability if one route alone can miss and only permits matter."""
    skew = min(scenario.imbalance, scenario.listeners)
    calls = estimate["calls"]
    room = LIMITS["normal"] * scenario.budget * 1000 / skew - dot(calls, estimate["normal_hold_ms"])
    return {
        lane: max(0, min(1, room / (load * hold))) if load * hold else None
        for lane, load, hold in zip(LANES, calls, estimate["fallback_hold_ms"])
    }


def summary(table, s):
    first = inverse(table, s)
    return {
        "current": {k: current(table[k], s.visits) for k in table if len(table[k]) == 3},
        "design": first,
        "permit_only_fallback_by_route": route_thresholds(first, s),
        "thresholds": {k: frontier(table, s, k, hi) for k, hi in [
            ("round_trip_ms", 500), ("fallback", 1), ("read_us", 10000),
            ("extra_detail_reads", 10000), ("retained_per_journey", 10)]},
        "sensitivity": {label: {k: v for k, v in inverse(table, replace(s, **changes)).items()
                               if k in ("limiting_resource", "ceiling_rps", "inside")}
                        for label, changes in [
                            ("one", {"listeners": 1}), ("two", {"listeners": 2}), ("four", {"listeners": 4}),
                            ("warm", {"fallback": 0}), ("one_percent", {"fallback": 0.01}),
                            ("five_percent", {"fallback": 0.05}), ("cold", {"read_us": 250}),
                            ("bounded_five_percent", {"fallback": 0.05, "residual": 0.04}),
                            ("three_more_reads", {"extra_detail_reads": 3}),
                            ("one_context", {"retained_per_journey": 1}),
                        ]},
        "public_contexts": [context_pressure(6, seconds) for seconds in (60, 300)],
        "publication": {
            lane: recovery(s.visits[2], 30, Design().publication_ms, LIMITS[lane], 1)
            for lane in ("subject_grants", "discovery_grants")
        },
        "slow_publication": inverse(table, s, replace(Design(), publication_ms=28))["ceiling_rps"],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rate", type=float, default=1050)
    parser.add_argument("--listeners", type=int, choices=[1, 2, 4], default=2)
    parser.add_argument("--fallback", type=float, default=0.005)
    parser.add_argument("--residual", type=float, default=1)
    parser.add_argument("--read-us", type=float, default=35)
    parser.add_argument("--round-trip-ms", type=float, default=2)
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()
    s = Scenario(visits=tuple(n * args.rate / 1000 for n in TARGET), listeners=args.listeners,
                 fallback=args.fallback, residual=args.residual, read_us=args.read_us, round_trip_ms=args.round_trip_ms)
    table = sample_table()
    result = summary(table, s)
    if args.json:
        print(json.dumps(result, indent=2, allow_nan=False))
        return
    print("Conditional service budgets. No observed capacity, response time or publication guarantee.")
    for name, row in result["current"].items():
        print(f"{name:14} frozen normal slots {row['normal']:.2f}, distinct {row['normal_distinct']:.2f}")
    for name, row in result["sensitivity"].items():
        print(f"{name:20} {row['ceiling_rps']:7.2f} originals/s   {row['limiting_resource']}")
    print(f"Screen at {args.rate:g} originals/s and {s.budget:.0%} utilization")
    for name, v in result["design"]["resources"].items():
        print(f"{name:17} {v['load']:8.3f} / {v['capacity']:3}   {v['fraction']:6.1%}")
    for name, v in result["thresholds"].items():
        print(name, round(v, 6) if v is not None else "already outside budget at zero")
    print("Permit-only fallback by route, other routes always fast", result["permit_only_fallback_by_route"])
    print("28 ms publisher bound", result["slow_publication"])
    print("Publisher recovery lower bounds", result["publication"])


if __name__ == "__main__":
    main()
