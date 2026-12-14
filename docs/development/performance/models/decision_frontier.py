"""Compare placement, shared selection and bounded repair. No service or network traffic."""
import csv
from dataclasses import replace
import json
from math import ceil
from pathlib import Path

from book_schedule import replay
from offer_screen import read
from product_demand import CLIENTS, HEADROOM, MIX, reprice
from unified_capacity import LIMITS, LANES, TARGET, Scenario, frontier, inverse, mix, sample_table

HERE = Path(__file__).parent
SKEW = 1.1
OFFER = 1050


def original_work():
    """Price an all-success target at the earlier low-offer holds per successful leader."""
    with (HERE / "offer_pressure.csv").open() as stream:
        arms = read(csv.DictReader(stream))
    calls = dict(zip(LANES, mix(TARGET), strict=True))
    budget = LIMITS["normal"] * HEADROOM
    loads = {lane: calls[lane] * float(arms["low"][lane]["hold_ms"]) / 1000 for lane in LANES}
    return {
        "normal_budget": budget,
        "normal_loads": loads,
        "free_detail_and_search": loads["create"],
        "free_detail_and_create": loads["search"],
        "free_search": loads["detail"] + loads["create"],
        "max_read_fraction_at_same_create": (budget - loads["create"]) / (loads["detail"] + loads["search"]),
        "max_create_ms_at_9_18_reads": (budget * 1000 - calls["detail"] * 9 - calls["search"] * 18) / calls["create"],
    }


def placement(cell, rate):
    """Independent listener CPU and shared issuer occupancy. Neither prices Normal permits."""
    price = reprice(cell)
    if "unpriced" in price or cell["rate"] != 20:
        raise ValueError("Expected an intact 20/s crossing")
    cpu = cell["sched"]["cpuMs"]
    originals = sum(MIX.values())
    budget = HEADROOM * 1000 * originals / rate
    # Best case on this fixture: one cold first interval, then one cold fill per Wiki context.
    # No other changes, replica fills, misses or repair. Only the shared source is eligible.
    forum_hits = MIX["forum"] - 1
    wiki_hits = MIX["wiki"] - 3
    gap = max(0, cpu - budget)
    slots = (cell["slotMs"] + cell["tailMs"]) * rate / (originals * 1000)
    return {
        "debit_ms_per_block": cpu, "one_listener_gap_ms": gap,
        "required_ms_per_ideal_shared_hit": gap / (forum_hits + wiki_hits),
        "required_ms_per_ideal_forum_hit": gap / forum_hits,
        "busiest_core_by_listener_count": {
            n: cpu * rate * min(n, SKEW) / (n * originals * 1000) for n in (1, 2, 3, 4)
        },
        "four_listener_extra_ms_per_original": (4 * budget / SKEW - cpu) / originals,
        "client_slots": slots, "client_slot_headroom": HEADROOM * CLIENTS - slots,
        "clients_at_reserve": ceil(slots / HEADROOM),
        "observed_milestones": {k: [cell[k]["timely"], ceil(MIX[k] * .95)] for k in ("forum", "wiki")},
    }


def repair_limits(table):
    """Inverse worst-case screen when all active routes pay a fraction of the stock surcharge."""
    result = {}
    for n in (1, 2, 4):
        s = Scenario(listeners=n, visits=tuple(rate * OFFER / sum(TARGET) for rate in TARGET),
                     imbalance=SKEW, fallback=1)
        result[n] = {
            "max_residual_at_reserve": frontier(table, s, "residual", 1),
            "max_residual_at_capacity": frontier(table, replace(s, budget=1), "residual", 1),
        }
    return result


def bursts(table, seed):
    """Hold the modeled mean bill fixed. Concentrate changed dependencies by route."""
    for frequency in (.005, .05, .25, .50, 1):
        residual = .005 / frequency
        scenario = Scenario(visits=tuple(rate * OFFER / sum(TARGET) for rate in TARGET),
                            imbalance=SKEW, fallback=frequency, residual=residual)
        mean = inverse(table, scenario)
        # A sustained affected interval would pay this price, before admission losses.
        busy = inverse(table, replace(scenario, fallback=1))
        outcome = replay(table, rate=OFFER, seed=seed, pattern="clustered", fallback=frequency, residual=residual,
                         imbalance=scenario.imbalance, listeners=scenario.listeners)
        lanes = outcome["lanes"]
        if sum(row["offered"] for row in lanes.values()) != OFFER * outcome["seconds"]:
            raise ValueError("Lost originals")
        yield {
            "seed": seed, "frequency": frequency, "residual": residual,
            "mean_normal": mean["resources"]["normal"]["load"],
            "affected_normal": busy["resources"]["normal"]["load"],
            "affected_load_at_reserve": busy["inside"],
            "peak_clients": outcome["peak_vus"],
            "dropped": sum(row["dropped"] for row in lanes.values()),
            "timely": [lanes[k]["timely"] for k in LANES],
            "first_search_within_200_ms": outcome["first_search_within_200_ms"],
            "original_searches": lanes["search"]["offered"],
        }


def publication(arrivals, paused, deadline, starting):
    """Per family. Count new births during restart and drain. Seconds start at unpause."""
    if not (arrivals > 0 and paused >= 0 and 0 <= starting < deadline):
        raise ValueError("No recovery service interval")
    return (paused + deadline) * arrivals / (deadline - starting)


if __name__ == "__main__":
    table = sample_table()
    cells = json.loads((HERE / "product_demand.json").read_text())
    selected = {c["name"]: c for c in cells if c["name"] in ("dispatchC1", "closeC3")}
    if len(selected) != 2:
        raise ValueError("Missing paired observations")
    births = OFFER * TARGET[2] / sum(TARGET)
    print(json.dumps({
        "historical_a": original_work(),
        "frozen_c": {k: {rate: placement(v, rate) for rate in (60, 120)} for k, v in selected.items()},
        "design_a": {"limits": repair_limits(table),
                     "bursts": [result for seed in (27, 28, 29) for result in bursts(table, seed)]},
        "settlements_per_second_per_family": {
            start: publication(births, 30, 60, start) for start in (0, 10)
        },
    }, indent=2, allow_nan=False))
